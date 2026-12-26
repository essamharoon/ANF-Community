"""Local contract tests. No network, provider installation or credentials required."""
import contextlib
import hashlib
import json
import sqlite3
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace as NS
from unittest.mock import Mock, patch

import anf_booking as booking


class Query(dict):
    def getlist(self, key):
        return [self[key]]


class Tests(unittest.TestCase):
    def setUp(self):
        self.origin = "https://api.example.org"
        self.app = NS(client_id="dedicated", user_id=5, is_active=True, verified=True,
                      skip_authorization=False, registration_source="manual",
                      RegistrationSource=NS(MANUAL="manual"), client_type="public",
                      CLIENT_PUBLIC="public", authorization_grant_type="code",
                      GRANT_AUTHORIZATION_CODE="code", redirect_uris="https://app.example.org/oauth/revel/callback",
                      allowed_scopes=[booking.READ, booking.BOOK])
        original = NS(mode="verified", dashboards=["tickets"], callback=self.app.redirect_uris,
                      permits=lambda *args: True)
        self.policy = booking.BookingPolicy(original, self.app.client_id, self.origin)

    def test_scope_and_route_isolation(self):
        permits = self.policy.resource
        url = self.origin + booking.CONFIRM
        self.assertTrue(permits(self.app, self.app.allowed_scopes, "POST", url))
        self.assertFalse(permits(self.app, booking.READ, "POST", url))
        self.assertFalse(permits(self.app, self.app.allowed_scopes, "GET", url))
        self.assertFalse(permits(self.app, self.app.allowed_scopes, "POST", url + "/other"))
        self.app.registration_source = "dynamic"
        self.assertFalse(permits(self.app, self.app.allowed_scopes, "POST", url))
        self.app.client_id = "other"
        self.assertFalse(self.policy.permits(self.app, self.app.allowed_scopes))

    def test_reject_paid_or_assigned_seats(self):
        tier = NS(visibility="public", purchasable_by="public", can_purchase=lambda: True,
                  price_type="fixed", payment_method="free", price=0, seat_assignment_mode="none",
                  require_guest_names=False, currency="SAR", grants_membership_tier_id=None, total_available=4)
        models = Mock()
        models.TicketTier.objects.for_visible_event.return_value.get.return_value = tier
        with patch.dict(sys.modules, {"events.models": models, "events.service.event_manager": Mock()}):
            data = dict(event="Cup", tier="General", currency="SAR", quantity=2)
            self.assertIs(booking.resolve(1, data)[1], tier)
            for key, value in dict(price=1, seat_assignment_mode="assigned", require_guest_names=True,
                                   total_available=1, payment_method="online", price_type="pwyc").items():
                with patch.object(tier, key, value), self.assertRaises(ValueError):
                    booking.resolve(1, data)

    def test_review_owner_and_unique_receipt(self):
        sql = sqlite3.connect(":memory:")
        self.addCleanup(sql.close)
        sql.executescript(Path(__file__).with_name("receipts.sql").read_text().replace("timestamptz", "text"))
        cursor = NS(execute=lambda q, args: sql.execute(q.replace("%s", "?"), args))
        cache = {}
        access = NS(user_id=1, pk=10, application=self.app, scope="me:read tickets:book")
        oauth = NS(user=NS(pk=1, is_active=True, email_verified=True), access_token=access)
        request = NS(headers={"Authorization": "Bearer example"}, GET=Query(event="Cup", tier="GA",
                     quantity="2", currency="SAR"), method="GET", path_info=booking.QUOTE, COOKIES={},
                     get_host=lambda: "api.example.org", is_secure=lambda: True, content_type="application/json",
                     build_absolute_uri=lambda: self.origin + request.path_info)
        modules = {
            "django.conf": NS(settings=NS(ANF_POLICY=self.policy)),
            "django.core.cache": NS(cache=NS(add=lambda k,v,timeout: cache.setdefault(k,v), get=cache.get)),
            "django.db": NS(connection=NS(cursor=lambda: contextlib.nullcontext(cursor)), transaction=NS(atomic=lambda: sql)),
            "oauth2_provider.oauth2_backends": NS(get_oauthlib_core=lambda: NS(verify_request=lambda *a,**kw: (True, oauth))),
            "accounts.service.account_erasure": NS(lock_account_for_checkout=Mock())
        }
        event = NS(pk=2, start=NS(isoformat=lambda: "2027-01-01T12:00:00Z"))
        with patch.dict(sys.modules, modules), patch.object(booking, "resolve", return_value=(event, NS(pk=3))), \
                patch.object(booking, "issue") as issue:
            quote = booking.handle(request)["quote"]
            request.method, request.path_info, request.GET = "POST", booking.CONFIRM, {}
            request.body = json.dumps({"quote": quote}).encode()
            request.headers["Idempotency-Key"] = hashlib.sha256(quote.encode()).hexdigest()
            with patch.object(access, "pk", 11), self.assertRaises(ValueError):
                booking.handle(request)
            with patch.object(booking.time, "time", return_value=10**11), self.assertRaises(ValueError):
                booking.handle(request)
            issue.assert_not_called()
            self.assertEqual(booking.handle(request)["status"], "confirmed")
            with self.assertRaises(sqlite3.IntegrityError):
                booking.handle(request)
            issue.assert_called_once()
