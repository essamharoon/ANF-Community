# Embedded ANF views and Revel reservations

ANF exposes one self-contained MCP Apps resource at `ui://anf/journeys-v2.html`. A supporting host can render it in the conversation. A text-only client gets structured results and a text summary. Connecting an MCP server alone does not guarantee that a client renders apps.

## What a fan can do

1. Ask the connected ANF app to find an event by name. Select **Event details** or **Compare tickets**. Refine ambiguous matches.
2. Pick a quantity from one to six for a purchasable fixed-price tier. Subtotals are estimates. Paid tiers offer no purchase action.
3. With separate authorization, select **Review free reservation**. Check the exact event, date, tier, quantity and zero total. Edit the selection or press **Confirm free reservation** once within two minutes.
4. Wait for a provider receipt. Check **My tickets** if the outcome is unknown. Never automatically repeat a submission after a timeout.

The component uses host tool calls. It never drives a browser or asks for a password or payment information. Initial sign-in and OAuth consent still use the host's authorization flow. Services and organizations can show explicit navigation links. Assigned seats, guest names, memberships, variable pricing, payments and cancellations are outside this adapter.

## Reuse the renderer

Published reads and shared read workflows attach the resource in MCP tool metadata. The renderer consumes `structuredContent.result.rows` and server-generated `_meta["anf/view"]` with version 2, title, type and fields. A collection displays projected scalar values as text. Projection must happen on the server. The view is a presentation layer, never a data filter. Proposals keep the existing owner approval path.

For another journey, implement a reviewed server-side projection and add its explicitly supported controls in `console/chat-ui.mjs`. Bind controls to visible tool names in `console/mcp.mjs` through `_meta["anf/actions"]`. Do not accept HTML, scripts, arbitrary actions or destinations from a provider. The resource requests no network or external asset origins. Add host-message tests and keep the text fallback usable.

## Optional provider setup for staging

Leave `ANF_REVEL_FREE_AGENT` empty for normal reads. The following extension targets Revel backend 3.24.0 with an existing v2 ANF policy. Stock Revel and an existing read grant cannot issue these reservations. Use a separate staging database, cache and dedicated client. The Community Revel integration pins its provider origins in the console. A separate staging domain requires reviewing those pins throughout the integration and rebuilding both sides.

1. Install `integration/revel-booking/anf_booking.py` on the provider Python path. Apply `receipts.sql` once on the same PostgreSQL database and transaction used for ticket issuance. Provide a shared, private Django cache with atomic add, synchronized clocks, trusted HTTPS forwarding, request size limits and edge rate limits. Suppress authorization headers, quote parameters and bodies in logs.
2. The existing provider must call the configured policy at authorization, code exchange and bearer validation, deny personal refresh grants, enforce PKCE, and serve the v2 decision at `GET /api/anf/access?client=…`. The policy must expose mode, callback, client, dashboards, accepts, permits, resource and response. Keep the existing validator and dashboard protections. Register the new scope by calling `anf_booking.register_scope()` from an installed AppConfig.ready hook before client validation in all workers and management commands. Check that the consent screen displays the new scope.
3. Create a manual, active, staff-verified public authorization-code client with an owner, compulsory consent, exactly one HTTPS callback ending in `/oauth/revel/callback` on the ANF console, and only `me:read` and `tickets:book`. Keep the original read client for rollback. Use verified or private policy mode with the tickets dashboard. Private mode must pin this new client. Only use an operator-controlled ANF installation.
4. In the provider settings after the original policy is constructed, wrap it and install the middleware after host, TLS and security checks and before application routing.

```python
import os
from anf_booking import BookingPolicy

ANF_POLICY = BookingPolicy(ANF_POLICY, os.environ["BOOKING_CLIENT_ID"], os.environ["REVEL_API_ORIGIN"])
MIDDLEWARE = [*MIDDLEWARE, "anf_booking.Reservations"]
```

5. Verify the decision for that client includes version 2, matching callback and mode, verified, allowed, freeBooking and only the tickets dashboard. Check that revoked, unverified and dynamic clients cannot obtain the book scope. The provider paths are GET `/api/anf/reservations/quote` and POST `/api/anf/reservations/confirm`. Neither should accept a cookie, a read grant or an anonymous request.
6. Enable owner MFA and ensure recovery is ready. Publish Revel search, details if desired, ticket options and My tickets. Grant these reads to a dedicated agent without other private dashboards. Set `ANF_REVEL_CLIENT_ID` to the new public client ID and `ANF_REVEL_FREE_AGENT` to the agent ID returned at creation, never the agent key. The console uses a single Revel client ID, so changing it can affect other private dashboard connections. Use an isolated installation.
7. Restart the staging console and connect ChatGPT. Configuring the dedicated agent enables keyless fan access on the ChatGPT callback. Anyone can browse its shared public Revel event search, details and tiers. Only the signed-in fan can share their own My tickets summaries. Other dashboards, custom workflows and owner permissions are excluded. Agent expiry or revocation stops access. Keep the dedicated agent active. Developer access still supports private keys.
8. Choose **Sign in with Revel**. If ChatGPT initially requests only `anf.read`, ask it to call `anf_booking_access` to request `anf.read anf.book`. Choose **Sign in with Revel and allow free reservations** and approve both Revel scopes. A narrower request or read-only consent keeps booking disabled. Confirm that both booking tools have app-only visibility and that the host isolates component metadata from the model before enabling real inventory.

## Trust and verification

A trusted host is required. OAuth callback and tool visibility do not prove a physical click. A compromised host with the grant and component metadata could call the tools directly. The server limits exposure to the configured agent, visible workflows, latest eligible offers and an authenticated fan. It binds a one-use review handle to the order, rechecks access and applies ANF approval, quota, audit and durable claims. Provider quotes bind the fan, token, client, event and tier. The provider rechecks eligibility and inventory under lock and writes a unique receipt in the ticket transaction. A fresh quote is a new order. The receipt reference is for reconciliation, not entry.

Run `node --test console/*.test.mjs console/test.mjs` and `python -m unittest discover -s integration/revel-booking`. These local tests simulate provider responses and UI messages. Before rollout, verify a real staging consent, revoked access, ambiguous names, changed inventory, concurrent confirmation, payment rejection, timeout recovery and My tickets using a zero-price test event. Validate the native checkout service, transaction rollback, email side effects and displayed receipt against the deployed Revel version. Keep booking disabled until these checks pass.

For rollback, revoke the booking client and grants, clear the agent setting, restore the read client and restart ANF. Remove the middleware and scope registration and restore the original policy. Retain receipts for reconciliation according to your retention policy.

### When ChatGPT connects with read access first

Use the designated agent key and continue without personal tools for the initial read-only session. Ask ChatGPT to check free reservation access or choose **Connect for free reservations** on an eligible free tier. The read-only `anf_booking_access` tool advertises both scopes and returns an MCP insufficient-scope challenge if the grant lacks booking access. It never calls the reservation provider. A supporting client can now start a new OAuth flow for `anf.read anf.book` in either order.

Check the renewed consent screen for **Also allow free reservations after review** and approve only the intended account in Revel. If the option is absent, check the agent permissions and the scopes requested by the client. No read-only grant can book. After consent, reload the tools and request ticket options again before reviewing. A quote is tied to that new session. Confirmation is a separate action.

### My Tickets in ChatGPT

Apply the additive `anf_ticket_receipts` table definition in `integration/revel-booking/receipts.sql` before upgrading the provider. The provider associates new tickets with their receipt in the issuance transaction. Only backfill historical rows from verified ticket ID and receipt pairs. Never infer a receipt from event, tier or date. Tickets without a linked ANF receipt show their provider ticket number.

View Ticket rechecks the current fan's active dashboard records. The private component receives the QR matrix and reference through app-only metadata. The QR encodes the Revel ticket UUID. Keep it private. Resale and transfer are local simulations. They do not send values to ANF or change ownership.
