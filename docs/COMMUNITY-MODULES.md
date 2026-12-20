# Ten modules in ANF Community

This Apache-2.0 alpha uses a single-owner console. All ten modules are included in Community. Use synthetic data. The optional Revel catalog is independent of the examples below.

Open **Modules** in your [local console](COMMUNITY.md) or the [authorized staging workspace](https://console.anf.eh4.me/#modules). Each administrative change requires an authenticated session, a review, the current owner key and a fresh second factor when enabled. Keep keys, payment details and identity tokens out of prompts, screenshots and logs. A shared rate limit covers login and sensitive changes. Wait until the next minute if you reach it.

| Module | Console route | What to verify |
| --- | --- | --- |
| Discovery | `#capabilities` | Publish selected reads. Compare them with the authenticated agent's effective catalog at `GET /v1/capabilities`. |
| Identity | `#identity` | Bind a trusted issuer to an active agent and revoke individual delegations. |
| Authorization | `#agents` | Issue a short-lived key for one reviewed read. Confirm other reads are denied and then revoke the key. |
| Security | `#security` | Inspect grouped denials and blocked content over the last 24 hours. |
| Negotiation | `#negotiation` | Specify a price range, quantity bounds, acceptable terms and expiry. Issue and review a quote. |
| Memory | `#memory` | Allowlist preferences, set retention, grant consent and forget a value. |
| Transactions | `#transactions` | Review submissions, record the verified outcome of an interrupted call and link an approved reversal. |
| Payments | `#payments` | Inspect sandbox receipts, capture or void a hold and refund a captured payment. |
| Audit | `#audit` | Follow **Signed evidence** to verify and export the full audit history. The visible-page export is unsigned. |
| Reputation | `#reputation` | Compare observed agent, application and provider outcomes. Scoring starts after five eligible requests. |

## Try a counteroffer without a payment account

1. In **Negotiation**, create a training session in SAR. Leave the floor at 7500 and list price at 10000. Enter `Standard, Express` under allowed terms. All inputs are integer minor units.
2. Bid 6000 for two units and request `Priority`. Review the proposed 7500 per unit and the fallback term `Standard`. The total should be SAR 150. Quantities outside the policy are adjusted to the nearest bound. Bids above list price are capped.
3. Select **Accept and hold**. The database transaction consumes the quote once, creates a local hold and records the receipt. An error rolls the local changes back together. Retiring the policy withdraws outstanding open offers.
4. Open **Payments**, capture the hold, then refund it. Alternatively, void an uncaptured hold. All changes here are simulated. These steps create no booking, inventory change or external charge.

The SDK exports `PaymentGateway`, `SandboxGateway` and `StripeTestGateway`. Use them only inside an authorized application handler after checking resource ownership, server-calculated amount, currency and approval. Supply a stable idempotency key per operation. The sandbox accepts an order reference on hold and a receipt on subsequent actions. The Stripe test adapter accepts a test payment method reference for a hold and a PaymentIntent reference for later actions. Keep the original intent ID when recording the refund ID. It rejects live credentials and live responses. Its tests use a transport fixture. The console uses the synchronous SQLite sandbox ledger to keep offer acceptance atomic. No external gateway is preconfigured. Reconcile ambiguous external outcomes with the provider before proceeding.

## Configure delegated reads and memory

The console provides a resource server and a limited token exchange for one issuer and agent. Your trusted backend handles sign-in, client authentication, user consent and authorization code flow with PKCE. Configure its exact HTTPS issuer, client ID, distinct API audience and public ES256 JWKS in **Identity**. Supply only public P-256 signing keys with unique key IDs. Review key rotation manually. Replacing trust invalidates grants.

1. From your backend, use the agent bearer key and JSON body `{}` with `POST /delegation/challenge`. Pass the resulting nonce in the OpenID Connect request. The challenge lasts five minutes and each exchange attempt consumes it.
2. Obtain a signed ID token for the client and an ES256 `at+jwt` access token for the API. Both must have matching issuer and subject, exact audiences, issued-at and expiration times. The ID token must include the nonce. The access token must include a fresh `jti`, `client_id`, `tenant_id` equal to `anf-staging`, space-delimited `scope` including `anf.delegate`, and an `anf_permissions` array of approved capability IDs. These application claims require issuer configuration.
3. Send `nonce`, `idToken` and `accessToken` in JSON to `POST /delegation/exchange` with the same agent bearer key. The returned `credential` is a short-lived bearer for `/v1`. Only the intersection of published reads, agent permissions and user authorization is granted. Lifetime is capped by the agent, both tokens and 15 minutes from token issuance. Successful exchanges consume the access token ID. Use a new login and fresh tokens to obtain new consent.
4. For preferences, define a field such as `language` with `ar, en` in **Memory**. Only with explicit user consent, have the issuer add scope `anf.memory` and the signed claim `"anf_preferences":{"language":"ar"}`. Call `POST /personal/v1/invoke` with the delegated bearer and `{"capability":"memory.recall","input":{"name":"language"}}`. The ordinary agent key alone cannot retrieve the value. Do not forward the credential to a model.
5. Revoke the grant in **Identity** to clear its values. Preferences are isolated per grant. Deleting a schema field clears its values across profiles. The owner profile has separate opt-in storage for up to 24 hours. Expired values are inaccessible and cleaned on access or maintenance. Encrypted snapshots may retain historical data until rotation. Recovery clears preferences and access grants.

The host must still enforce backend tenant and record ownership. Delegation narrows reads and does not automatically filter rows from shared service credentials. Keep sensitive or user-specific endpoints behind application-owned authorization. A provider logout does not notify this console. Revoke local grants explicitly.

## Reconcile writes and verify evidence

For an interrupted [workflow](WORKFLOWS.md), query the destination using the recorded idempotency reference. Confirm whether the request took effect and enter an external case reference. Never use the reference field for credentials or customer data. A confirmed original may be linked to a separately reviewed POST on another path of the same API. The operator must confirm that the reversal targets the correct resource and actually reverses the operation. ANF records the relationship and prevents a second outstanding or completed reversal. It cannot undo arbitrary external effects automatically.

Under **Security**, retain the signing key fingerprint independently. Export the signed JSON to secure storage. From the checkout, verify with Node 24 using the independently retained fingerprint.

```sh
node console/evidence.mjs anf-evidence.json "$TRUSTED_FINGERPRINT"
```

Verification recomputes the ordered audit chain and checks its signed head. Existing records are first sealed at migration. The local Ed25519 key resides alongside the database on the console data volume. Retain independent checkpoints to detect rollback and protect against joint compromise of the database and key. Offline recovery verifies the snapshot checkpoint, resets access and begins a new signing history. Confirm the new fingerprint independently.

## Interpret the results

Agent scores count success versus invalid and denied requests, excluding service failures. Application and provider scores measure successful executions relative to successes and failures. A provider groups observations by hostname. These statistics include console and monitoring traffic where applicable. They never grant access. Inspect underlying events before acting on a score.

The content filter flags common instruction overrides, secret requests, control markers and oversized values. It can miss attacks and flag benign text. Keep model tools read-only and continue to enforce scopes, schema checks, output projection, approval and application authorization independently.

Before production, validate the actual issuer, application authorization and provider lifecycles, independently protected evidence, off-host restoration, operational alerts, outbound restrictions, security review and realistic load. The preview does not certify any live identity, model or payment provider.
