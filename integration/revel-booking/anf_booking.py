"""Optional Revel 3.24 integration for reviewed, zero-cost general admission.

Mount alongside a v2 dashboard policy. No service credentials, JWT generation
or payment handling. A new manual client and explicit fan consent are required.
"""
import hashlib
import json
import re
import secrets
import time

READ = "me:read"
BOOK = "tickets:book"
PREFIX = "/api/anf/reservations/"
QUOTE = PREFIX + "quote"
CONFIRM = PREFIX + "confirm"


def require(value):
    if not value:
        raise ValueError("Reservation unavailable")


class BookingPolicy:
    """Wrap an operator's policy without extending existing read-only grants."""

    def __init__(self, original, client_id, api_origin):
        require(original.mode in ("verified", "private"))
        require(re.fullmatch(r"[A-Za-z0-9_.-]{1,200}", client_id))
        require(re.fullmatch(r"https://[a-z0-9.-]+", api_origin))
        self.original, self.client, self.origin = original, client_id, api_origin
        self.callback, self.mode = original.callback, original.mode
        require(self.mode != "private" or original.client == client_id)
        require("tickets" in original.dashboards)

    def booking_client(self, app):
        return bool(app and app.client_id == self.client and app.user_id and app.is_active
                    and app.verified and not app.skip_authorization
                    and app.registration_source == app.RegistrationSource.MANUAL
                    and app.client_type == app.CLIENT_PUBLIC
                    and app.authorization_grant_type == app.GRANT_AUTHORIZATION_CODE
                    and app.redirect_uris == self.callback
                    and len(app.allowed_scopes) == 2 and set(app.allowed_scopes) == {READ, BOOK})

    def accepts(self, app):
        return self.booking_client(app) or self.original.accepts(app)

    def permits(self, app, scopes):
        scopes = scopes.split() if isinstance(scopes, str) else scopes
        requested = set(scopes or [])
        if BOOK in requested or (app and app.client_id == self.client):
            return self.booking_client(app) and requested in ({READ}, {READ, BOOK})
        return self.original.permits(app, scopes)

    def resource(self, app, scopes, method, uri):
        scopes = scopes.split() if isinstance(scopes, str) else scopes
        if not self.permits(app, scopes):
            return False
        if not self.booking_client(app):
            return self.original.resource(app, scopes, method, uri)
        if method == "GET" and uri == self.origin + "/api/dashboard/tickets":
            return True
        if BOOK not in scopes:
            return False
        return ((method == "GET" and uri.partition("?")[0] == self.origin + QUOTE)
                or (method == "POST" and uri == self.origin + CONFIRM))

    def response(self, app):
        if not self.booking_client(app):
            return self.original.response(app)
        return dict(version=2, client=self.client, callback=self.callback, mode=self.mode,
                    verified=True, allowed=True, dashboards=["tickets"], freeBooking=True)


def selection(query):
    require(set(query) == {"event", "tier", "quantity", "currency"})
    require(all(len(query.getlist(k)) == 1 for k in query))
    require(re.fullmatch("[1-6]", query["quantity"]) and re.fullmatch("[A-Z]{3}", query["currency"]))
    require(all(0 < len(query[k]) <= 200 and query[k].isprintable() for k in ("event", "tier")))
    return dict(event=query["event"], tier=query["tier"], quantity=int(query["quantity"]), currency=query["currency"])


def holder_name(event, count):
    # Only this sandbox series explicitly requires fictional details.
    if not event.require_ticket_names:
        return None
    require(count == 1 and event.max_tickets_per_user == 1
            and event.organization.slug == "anf-asian-cup-2027"
            and re.fullmatch(r"afc-2027-m(0[1-9]|[1-4][0-9]|5[01])", event.slug)
            and (event.description or "").startswith("Booking demo only.")
            and "Use fictional details." in event.description)
    return "Demo Fan"


def resolve(user, data, lock=False):
    from events.models import Event, TicketTier
    from events.service.event_manager import EventManager

    event = Event.objects.for_user(user, include_past=False).get(
        name=data["event"], visibility="public", status="open", requires_ticket=True)
    if lock:
        event = Event.objects.select_for_update().get(pk=event.pk, name=data["event"],
            visibility="public", status="open", requires_ticket=True)
    tier = TicketTier.objects.for_visible_event(event, user).get(name=data["tier"])
    if lock:
        tier = TicketTier.objects.select_for_update().get(pk=tier.pk, event=event, name=data["tier"])
    require(tier.visibility == "public" and tier.purchasable_by == "public" and tier.can_purchase())
    require(tier.price_type == "fixed" and tier.payment_method == "free" and tier.price == 0)
    require(tier.seat_assignment_mode == "none" and not tier.require_guest_names)
    require(tier.currency == data["currency"] and not tier.grants_membership_tier_id)
    require(tier.total_available is None or tier.total_available >= data["quantity"])
    holder_name(event, data["quantity"])
    EventManager(user, event).check_eligibility(raise_on_false=True)
    return event, tier


def issue(user, event, tier, count):
    from events.schema.checkout import TicketPurchaseItem
    from events.service.batch_ticket_service import BatchTicketService, CartGroup

    name = holder_name(event, count)
    group = CartGroup(tier=tier, items=[TicketPurchaseItem(guest_name=name) for _ in range(count)])
    tickets = BatchTicketService(event, user=user, groups=[group]).create_batch()
    require(isinstance(tickets, list) and len(tickets) == count)
    require(all(t.status == "active" and t.user_id == user.pk and t.tier_id == tier.pk
                and t.event_id == event.pk for t in tickets))
    return tickets


def handle(request):
    from django.conf import settings
    from django.core.cache import cache
    from django.db import connection, transaction
    from oauth2_provider.oauth2_backends import get_oauthlib_core
    from accounts.service.account_erasure import lock_account_for_checkout

    policy = settings.ANF_POLICY
    require(isinstance(policy, BookingPolicy))
    require(request.is_secure() and "https://" + request.get_host() == policy.origin)
    require(not request.COOKIES and request.headers.get("Authorization", "").startswith("Bearer "))
    require((request.method, request.path_info) in (("GET", QUOTE), ("POST", CONFIRM)))
    require("access_token" not in request.GET)
    if request.method == "POST":
        require(request.content_type == "application/json" and not request.GET and len(request.body) < 512)
    valid, oauth = get_oauthlib_core().verify_request(request, scopes=[READ, BOOK])
    require(valid)
    access, user = oauth.access_token, oauth.user
    require(user and user.is_active and user.email_verified and access.user_id == user.pk)
    require(policy.booking_client(access.application) and set(access.scope.split()) == {READ, BOOK})
    require(policy.resource(access.application, access.scope, request.method, request.build_absolute_uri()))
    owner = (str(user.pk), str(access.pk), policy.client)
    # Operators must provide a shared atomic cache and rate limiting at the edge.
    if request.method == "GET":
        data = selection(request.GET)
        event, tier = resolve(user, data)
        quote = secrets.token_urlsafe(32)
        expires = int(time.time() * 1000) + 120000
        data.update(start=event.start.isoformat(), expires=expires, totalMinor=0, payment="free")
        require(cache.add("anf:review:" + quote, (owner, data, event.pk, tier.pk), timeout=120))
        return dict(data, quote=quote)

    payload = json.loads(request.body)
    require(isinstance(payload, dict) and set(payload) == {"quote"})
    quote = payload["quote"]
    require(isinstance(quote, str) and re.fullmatch(r"[\w-]{43}", quote))
    key = hashlib.sha256(quote.encode()).hexdigest()
    require(request.headers.get("Idempotency-Key") == key)
    with transaction.atomic():
        bound, data, event_id, tier_id = cache.get("anf:review:" + quote)
        require(bound == owner and data["expires"] > time.time() * 1000)
        lock_account_for_checkout(user)
        event, tier = resolve(user, data, lock=True)
        require((event.pk, tier.pk, event.start.isoformat()) == (event_id, tier_id, data["start"]))
        require(data["expires"] > time.time() * 1000)
        # Unique constraint and ticket issuance commit together. Never retry uncertain writes.
        receipt = secrets.token_hex(12)
        with connection.cursor() as cursor:
            cursor.execute("INSERT INTO anf_free_receipts (request_id, reference) VALUES (%s,%s)", [key, receipt])
        tickets = issue(user, event, tier, data["quantity"])
        with connection.cursor() as cursor:
            for ticket in tickets:
                cursor.execute("INSERT INTO anf_ticket_receipts (ticket_hash, reference) VALUES (%s,%s)",
                               [ticket_hash(ticket.pk), receipt])
    return dict(quote=quote, totalMinor=0, quantity=data["quantity"], reference=receipt, status="confirmed")


def ticket_hash(pk):
    return hashlib.sha256(str(pk).encode()).hexdigest()


def annotate_tickets(payload, cursor):
    # Only resolve IDs already in the authenticated dashboard response.
    rows = {ticket_hash(row["id"]): row for row in payload["results"] if row.get("status") == "active"}
    if rows:
        slots = ",".join(["%s"] * len(rows))
        cursor.execute("SELECT ticket_hash, reference FROM anf_ticket_receipts WHERE ticket_hash IN (" + slots + ")",
                       list(rows))
        for digest, reference in cursor.fetchall():
            rows[digest]["anf_reference"] = reference


def register_scope():
    from oauth.scopes import SCOPES, Scope
    scope = Scope(BOOK, "Reserve free general admission tickets after confirmation", "me")
    if BOOK in SCOPES and SCOPES[BOOK] != scope:
        raise RuntimeError("Review conflicting scope before enabling reservations")
    SCOPES[BOOK] = scope


class Reservations:
    def __init__(self, get_response):
        self.get_response = get_response
        register_scope()

    def __call__(self, request):
        if (request.path_info == "/api/dashboard/tickets" and request.method == "GET"
                and request.headers.get("X-ANF-Ticket-View") == "1"
                and request.headers.get("Authorization", "").startswith("Bearer ") and not request.COOKIES):
            response = self.get_response(request)
            if response.status_code == 200 and not response.streaming and not response.get("Content-Encoding"):
                from django.db import connection
                data = json.loads(response.content)
                with connection.cursor() as cursor:
                    annotate_tickets(data, cursor)
                response.content = json.dumps(data).encode()
                response["Content-Length"] = str(len(response.content))
                response["Cache-Control"] = "private, no-store"
                if "ETag" in response:
                    del response["ETag"]
            return response
        if request.path_info not in (QUOTE, CONFIRM):
            return self.get_response(request)
        from django.http import JsonResponse
        try:
            response = JsonResponse(handle(request))
        except Exception:
            response = JsonResponse({"error": "Reservation unavailable"}, status=400)
        response["Cache-Control"] = "private, no-store"
        return response
