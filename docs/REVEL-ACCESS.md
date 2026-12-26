# Account access in the Revel connector

Public events are anonymous upstream reads. Agent credentials and published capabilities are still required for MCP. Each fan links a separate account. No owner credential may back a shared Revel workflow. Disable any retired credentials, revoke obsolete grants, refresh the gateway revision and reconnect after updating.

| ANF_REVEL_MODE | Account linking |
| --- | --- |
| public | Disabled |
| verified (default) | Requires a reviewed manual client, exact HTTPS callback, provider approval and fan consent |
| private | Also requires explicit client ID approval by the provider |

Managed consoles require owner MFA for personal account access. Removing MFA suspends fan access. Set ANF_REVEL_CLIENT_ID to the public registration ID. Link only the dashboards that the provider has approved. A mismatched mode, absent registration or unavailable policy service keeps personal reads off. Use AI Connect → Explore services → Check Revel OAuth before linking. The check confirms the registration only. It does not validate individual consent.

## Provider contract

Stock Revel does not implement this extension. Install provider enforcement first. The connector requires GET /api/anf/access?client=CLIENT_ID at the approved Revel API origin. The request carries no bearer. Serve a non-cacheable JSON decision over HTTPS, for example

```json
{"version":2,"client":"reviewed-client","callback":"https://console.example.org/oauth/revel/callback","mode":"verified","verified":true,"allowed":true,"dashboards":["tickets"]}
```

The allowed dashboard keys are tickets, invitations, rsvps and invoices. Return only approved keys. A negative response can contain just version 2 and verified false. ANF rechecks the decision before redirect, code exchange and each personal read. It also checks the agent and the set selected at consent.

The provider must independently require an active staff-reviewed registration and the exact redirect URI, enforce PKCE S256 and consent, and restrict the token to approved dashboard GET requests at its own audience. Reject other account routes and offline grants. Stock me:read is broader than the selected tools. Never emulate approval with a static JSON response. Leave unrelated identity-only apps on the normal provider policy. Revoke grants when changing the registered owner, domain or access list.

The provider controls its own registrations. Community code alone cannot establish the integrity of another deployment or override an upstream grant. Keep deployment secrets and policy allowlists outside source control.

## Which connection are you configuring?

| Connection | What the user provides | Where the credential belongs |
| --- | --- | --- |
| ANF owner → console | Owner key and second factor | Console sign-in on the trusted ANF domain |
| ChatGPT or another MCP host → ANF | Scoped agent key during ANF consent | ANF consent page only |
| ANF → Revel | Public client ID and S256 PKCE | Set the ID on the ANF console. Each fan signs in directly on Revel |
| AI Connect → optional planning model | Provider credentials if a hosted model is selected | Model settings only. These credentials cannot authorize a fan |

The MCP host connects to `https://console.example.org/mcp`. The separate callback registered on Revel is `https://console.example.org/oauth/revel/callback`. Replace the example console origin with your exact public HTTPS origin. Never put an agent key, owner key, fan token or provider secret in either URL.

The bundled journeys use specific API and frontend origins. See [the supported Revel deployment](AI-CONNECT.md#explore-services-and-prepare-revel-journeys). An independent deployment needs a reviewed change to the connector's API, issuer, audience, frontend, callback checks and tests. Changing only the OpenAPI import cannot retarget personal access.

## Rollout order

### 1. Establish public discovery first

1. Open AI Connect and select the imported Revel OpenAPI source. Approve its API origin in Security. Keep personal linking off while preparing the provider.
2. Choose **Explore services → Review fan journeys**. Select public event search, details and ticket prices. Confirm the selection and grant only those tools to a dedicated private agent.
3. Search by a known public event title. Pick one result and compare its price with Revel. Public requests must not carry the owner's bearer token. A successful search proves neither a reservation nor a working account link.

### 2. Prepare the Revel provider

The following is an implementation checklist for a provider operator. Community ships the client. The extension and its deployment settings must be supplied by the Revel operator.

- Back up the stack configuration and persistent data. Inventory current applications using `me:read`, active grants and credentials used by old shared workflows. Switching policy can interrupt these clients.
- For Revel 3.24, configure `OIDC_SIGNING_KEY_PATH` and `OAUTH_ISSUER`. The issuer is the public API origin. Generate the RSA signing key once on a protected volume if missing. Reuse the key across redeployments, keep it readable only by the service and fail startup on invalid key material. Never copy it to ANF.
- Confirm `GET /api/version` reports `features.oauth_provider=true`. Check `/.well-known/openid-configuration` for the intended issuer, authorization endpoint, token endpoint and S256. Use the public frontend for consent. Preserve the public HTTPS scheme and host through your trusted proxy.
- Apply the [provider contract](#provider-contract) at authorization, code exchange and every bearer read. Reject stale registration approvals and prevent refresh from restoring retired personal grants. Ordinary identity-only apps on other callbacks should continue to follow their existing policy.
- For a Django adapter packaged with Compose, keep the policy modules on a read-only mount for web workers. A one-shot initialization service can prepare them before web startup. If used, require successful completion, set the Python import path and select the adapter settings module on the web service. A completed initialization job may show as stopped with exit code zero. Check that the web process actually loaded the validator and middleware.
- Forward the API, authorization, token, revocation, discovery and approval routes to the appropriate services. Disable caching of decisions. Avoid logging callback query strings, authorization headers, cookies, codes and tool responses.
- Validate the generated Compose configuration, save the change and redeploy Revel first. Confirm the web and proxy health checks. Saving alone does not change running processes.

**If sign-up emails are missing**, check the delivery backend, site-level live email flag, catch-all setting and public frontend URL. A successful SMTP test alone does not verify registration mail. For [Resend SMTP](https://resend.com/docs/send-with-smtp), one supported setup uses `smtp.resend.com`, port 587, STARTTLS, username `resend` and a secret API key as the SMTP password. Use a verified sender domain. Before enabling live mail, confirm that all site notifications may go to real recipients.

### 3. Register the console and review permissions

In Revel, sign in with a verified owner account and choose **Settings → Developer apps → New app**. Use a manual public authorization-code client with one exact HTTPS callback and only `me:read`. Leave consent enabled. A public client uses PKCE and needs no shared client secret.

A Revel staff reviewer should independently confirm registration ownership, control of the callback domain and the intended dashboards before granting verification. Do not approve solely by display name. In private mode also pin the specific client ID on the provider. The OAuth client type “public” is independent of the ANF access mode.

| Dashboard key | Permitted GET path | Fields shown in ANF |
| --- | --- | --- |
| `tickets` | `/api/dashboard/tickets` | Event, start, tier, status |
| `rsvps` | `/api/dashboard/rsvps` | Event, start, status |
| `invitations` | `/api/dashboard/invitations` | Event, start |
| `invoices` | `/api/dashboard/invoices` | Seller, status, gross total, currency |

Start with `tickets` only. A provider's route restriction limits which endpoints a token can reach. ANF separately limits the fields shown to the host. Review the original data returned by each route before expanding approval. Dashboard reads use Revel's default first page. An empty result can be valid.

### 4. Deploy the ANF console

1. In Coolify, select the ANF **console** resource and the intended environment. Set the runtime values `ANF_REVEL_MODE=verified` and `ANF_REVEL_CLIENT_ID` to the reviewed public ID. Use the same mode on the provider. Preserve the existing data, vault and snapshot volumes. See [environment variables](ENVIRONMENT.md).
2. Redeploy ANF after Revel is healthy. Enable owner MFA on managed consoles. Confirm the external console URL matches the registered callback origin.
3. In **AI Connect → Explore services → Check Revel OAuth**, verify that the provider confirms the installation. Import the required dashboard GET routes and select **My tickets** only for the first account test. A single unapproved dashboard in the requested set blocks personal linking.
4. Issue a dedicated scoped agent key. Existing keys do not automatically gain newly published tools. Use **Test ChatGPT connection** to check eligibility. Owner preview and this eligibility check do not exercise a fan's authorization.

### 5. Connect the MCP host

Follow [private MCP setup](MCP.md#make-a-private-connection). Choose OAuth for the console's MCP endpoint. Start a new connection, review the agent name and tools on ANF, then choose **Allow listed tools and sign in to Revel**. Confirm the expected site and account before approving the Revel consent screen. Finish the callback in the same browser. When both public and personal tools are offered, continuing without personal tools should preserve public access.

Ask the connected host to find an event by name, then ask “Show my tickets”. Compare the second answer with the signed-in Revel dashboard. Use separate sessions for two test fans. Do not share an authorized session. Fan grants are held in memory for at most one hour. Restarting ANF or losing a grant requires a fresh authorization. No offline fan access is requested.

## Acceptance checklist

Use synthetic staging accounts and a test registration. Never change an existing customer's grants to exercise these checks.

| Check | Expected result |
| --- | --- |
| Public search without a linked fan | Public event matches only |
| Unapproved registration or incorrect callback | Personal approval denied |
| Completed consent and S256 exchange | State and callback match. No offline token |
| Approved tickets-only registration | Ticket dashboard succeeds. Profile and invoice reads are denied |
| Two separate fans | Neither sees the other's records |
| Revoke approval or disconnect a fan | The next affected protected request fails |
| Unavailable decision service | No new personal link or protected read. Public discovery remains usable |
| Existing unrelated sign-in client | Normal identity flow remains available |

Test the provider in isolation first, then use the deployed proxy and actual MCP host. An internal Django test does not cover DNS, public redirects, cookies, TLS termination or host consent. For local Community regressions, use Node 24 and the repository lockfile.

```sh
npm ci --ignore-scripts
npm run check
node --test console/test.mjs console/*.test.mjs
npm run demo
npm run demo:protocols
```

## Troubleshooting and rollback

| Symptom | First check |
| --- | --- |
| OAuth disabled or provider returns 404 | Signing key, issuer, discovery and proxy routing |
| `invalid_redirect_uri` | Identify which server rejected the redirect. The host callback registered with ANF differs from the ANF callback registered with Revel. Compare the entire URI including trailing slash |
| Provider online but installation unconfirmed | Manual client, staff approval, version 2 decision, exact client ID, callback, mode and enabled dashboards |
| No eligible tools | Published reads, approved origin, active agent permissions and expiration |
| Only public tools appear | Mode, owner MFA, client ID, selected dashboards and whether the fan skipped linking |
| Dashboard returns 401 or 403 | Token lifetime, current approval and permitted routes. Reconnect only after resolving the cause |
| Previously visible tool fails | Refresh the host's tool list and inspect revocation and current permissions. Cached tool names do not confer access |

For an emergency stop, deactivate the affected application and revoke its grants on Revel. Revoke the affected ANF agent and suspend personal access on both sides. Retain provider enforcement while troubleshooting. Refresh synchronized gateway revisions and confirm old credentials have stopped working. Recheck anonymous event discovery separately. Restore backed-up application settings only after confirming the prior version will maintain the required access controls.

Review registration ownership again after changes to DNS, hosting, callbacks or dashboard permissions. Do not retire a working integration until its replacement passes the acceptance checklist.

Further reading includes the [Revel 3.24 OAuth guide](https://github.com/letsrevel/revel-backend/blob/v3.24.0/docs/developer-guide/oauth.md) and [OAuth security best current practice](https://www.rfc-editor.org/rfc/rfc9700.html).
