# Connect your ANF console to ChatGPT privately

Use this guide for **your own imported API**. ANF serves Streamable HTTP at `/mcp` on the console domain. A private connection exposes only the tools shown at consent and still granted to that agent. These can include published GETs, shared read workflows and draft proposals. MCP cannot approve workflow writes, access demo tools or administer the console. A separate, disabled-by-default [free reservation adapter](CHAT-UI.md) supports confirmed reservations for one designated agent.

## Before you connect

1. Deploy the current console with [Coolify](COOLIFY.md). Use a single console instance with a publicly reachable HTTPS origin. Keep owner sign-in enabled. On an existing installation preserve the data volume and redeploy the updated source.
2. For public reads, complete [API importer](API-DISCOVERY.md) through owner approval and test in **Playground**. For authenticated APIs, follow the workflow instructions below.
3. In **AI agents**, use a dedicated agent with only the intended tools. If needed, click **Create agent**, select the tools and lifetime, and save the one-time key in a password manager. Replace a lost key by issuing a new one and revoking the old agent.
4. Expand **Connect to ChatGPT** in **AI agents** or step 7 of **Approvals**. Check the agent name and expiry. Click **Copy MCP URL**. For example, a console at `https://console.example.org` serves `https://console.example.org/mcp`.

## Authenticated APIs

1. Approve the exact upstream HTTPS origin in Security. In **API importer**, find the operation and choose **Add authenticated read**. This opens the matching workflow step. Existing drafts with a Workflows badge can be used. Reimport the OpenAPI document to detect newly supported methods in older drafts.
2. Select only necessary inputs and result fields. Enable **Allow scoped agents to run this read**, then review the destination, save and test in **Workflows**. Only the final step's selected fields go to the agent. Owner-only workflows stay private.
3. Under **API credential**, supply a minimally scoped upstream bearer token (raw value) or X-API-Key as declared by OpenAPI. This credential is encrypted by the console. It is distinct from the ANF agent key and console access key. A shared workflow uses this same upstream identity for every permitted caller. Restrict data access at the provider and never share unrestricted administrator credentials.
4. Grant the workflow to a dedicated agent under **AI agents**. Existing keys do not gain new permissions automatically. Choose **Test ChatGPT connection** next to the agent. This checks ANF's permission and discovery pipeline, without calling the provider or checking ChatGPT connectivity. If a tool is missing, check the destination allowlist, sharing choice, agent permissions, expiry and sync status. Restart OAuth after changing grants.

### Changes requiring approval

For supported authenticated POST, PUT and DELETE operations, choose **Configure** in the importer. Supported inputs include path and query scalars and optional flat JSON objects. For a 204 response use the synthetic result field `status`. Multipart uploads, nested payloads and unsupported security schemes remain unavailable.

Enable proposals explicitly when saving a write workflow, then grant only its **Propose** tool to the intended agent. MCP can validate form inputs and leave a five-minute draft under **Workflows → Agent proposals**. Drafts live only in memory. Limit five per agent and 64 per process. No upstream call takes place when proposing. Inspect the source, inputs and destination. Dismiss unwanted proposals. **Review submission** runs any prerequisite reads. Check the exact method, URL and body before using **Approve write** and confirming with fresh owner proof. Approval is single-use. The client does not receive credentials, write results or an approval token. A restart drops pending drafts.

## Make a private connection

1. On ChatGPT web, find the option to add a remote MCP app or plugin in settings. Enable developer mode if required. Names and availability vary by plan and workspace policy. If unavailable, check with your workspace administrator. Leave the server authenticated.
2. Paste the copied **URL only**. Choose OAuth with automatic registration and keep visibility private. ANF supports a public OAuth client, so there is no client secret to paste. No custom GPT or public directory submission is required.
3. Start authorization yourself. Check the browser address against your exact ANF console origin before entering anything. On **Connect ChatGPT**, enter the scoped `anf_` agent key and choose **Review access**. Never enter the console owner key or paste credentials into a conversation, URL, instructions or plugin manifest.
4. Review the agent name, expiry and every tool. Choose **Allow read access** or **Allow listed tools** only if all match. Close the window to cancel. Finish connecting in ChatGPT.
5. Select the connection in a private chat. Ask it to run the same read with the same values as Playground. For example, “Use my catalog connection to search for blue mugs. Show only the returned titles.” Inspect the tool call, compare the fields and check ANF audit history. API values are untrusted data.
6. To stop access immediately, revoke that agent in ANF and disconnect in ChatGPT. For rotation, create a replacement agent, reconnect, test and revoke the old agent. Reconnect after key expiry and, with default settings, after restarts or redeployments. Refresh never extends the agent's lifetime.

## Connect the Codex CLI

Use the same scoped agent and exact HTTPS console origin. Replace the example URL with your own. Skip the first command if the server is already configured.

```sh
codex mcp add anf2 --url https://console.example.org/mcp
codex mcp login anf2
```

Start the login yourself. Confirm the browser is on your ANF console and the return address points to the local Codex listener. Enter only the scoped agent key on that page. Check the reads and approve. Keep the CLI running until the browser returns to the listener. Use Codex's MCP status view to confirm access.

ANF accepts a single IPv4 loopback return address of the form `http://127.0.0.1:<port>/callback` with an optional single URL-safe Codex path segment. A fresh listener port is expected. No custom host, query, fragment or wildcard is needed. The loopback address does not prove client identity. Reject unsolicited prompts. Never share a login link or callback URL.

If registration returns `invalid_redirect_uri`, verify the updated console revision is deployed, then start a fresh login. Existing installations need a redeploy with the same volumes. Console restarts invalidate sessions by default.

## Claude, Gemini CLI and other MCP clients

Use the same private console URL ending in `/mcp` with Streamable HTTP, public client registration, resource indicators and S256 PKCE. Keep a separate scoped key for each client so you can revoke them independently.

- The Claude callback is `https://claude.ai/api/mcp/auth_callback`.
- Gemini CLI can return to `http://localhost:<port>/oauth/callback` or the same path on 127.0.0.1. This integration targets the CLI. Consumer app support depends on the host.
- For another client, set `ANF_MCP_REDIRECT_URIS` on the console to a comma-separated list of exact trusted HTTPS callback URLs. Use the canonical callback from that client. Wildcards, query parameters, fragments and non-HTTPS entries are rejected at startup. Leave the setting empty unless needed.

The client must send the same registered callback at authorization and exchange. The console pins the full URI and client ID. The consent screen shows the return URL and exact grants. Tests exercise OAuth with simulated clients. Check your actual client version and workspace settings before rollout.

For [Revel journeys](AI-CONNECT.md), hosts supporting MCP Apps can render cards with search, detail and ticket buttons when those tools are granted. Each lookup runs through the host and the authorized MCP tool. Other hosts receive structured data and readable links. The [embedded view](CHAT-UI.md) supports ticket selection and optional free reservations. Paid checkout and account changes remain outside the component.

[Individual Revel accounts](AI-CONNECT.md#link-individual-revel-accounts) use a second authorization code flow with S256 PKCE, a fixed issuer and API resource, single-use state and the original browser cookie. By default the Revel token stays in memory. ANF refresh preserves the same grant without extending its expiry. Personal access lasts up to one hour, ends on restart by default, and requires reconnecting after expiry or a provider denial. No offline access is requested. Raw REST keys, previews and synchronized gateways cannot use the fan grant.

## Deployment and troubleshooting

Basic MCP setup needs no extra adapter. [Personal Revel tools](REVEL-ACCESS.md) require provider-side enforcement, a reviewed client ID and matching access mode. [ANF_CONSOLE_ORIGIN](ENVIRONMENT.md) supplies the exact issuer, resource base and consent origin. Forward the following paths unchanged to the **console**, preserving Authorization, Origin and content negotiation headers. Avoid proxy sign-in redirects, body logging, query logging and caching on these routes.

| Path | Expected behavior |
| --- | --- |
| `/.well-known/oauth-protected-resource/mcp` | Public JSON describing the exact MCP URL and issuer |
| `/.well-known/oauth-authorization-server` | Public OAuth metadata including registration and S256 |
| `/oauth/register` | Public client registration restricted to the supported callback profiles and exact operator-approved addresses |
| `/oauth/authorize` | Browser review and explicit consent |
| `/oauth/token` | Form POST for code exchange and rotating refresh tokens |
| `/mcp` | Authenticated JSON-RPC POST. An unauthenticated request returns 401 with a Bearer challenge |

Check routing without sending a secret.

```sh
CONSOLE=https://console.example.org
curl -i "$CONSOLE/mcp"
curl -fsS "$CONSOLE/.well-known/oauth-protected-resource/mcp"
curl -fsS "$CONSOLE/.well-known/oauth-authorization-server"
```

- **404 or HTML instead of metadata** — check the deployed revision, hostname and reverse proxy. The synced REST gateway has a separate hostname. MCP runs on the console with its own runtime quotas and requires healthy sync when enabled.
- **Authorization fails** — restart from ChatGPT in one browser tab. Allow first-party cookies on ANF. Check HTTPS and the exact resource including `/mcp`. ANF uses [ChatGPT's stable callback](https://developers.openai.com/apps-sdk/build/auth/) with issuer identification. An unsupported callback, unsupported client authentication method or missing resource is rejected.
- **Missing tool** — verify agent expiry, grant, current publication and approved API origin. Refresh the connection's tools after changes. Selected inputs are required strings, including numeric values such as `"1"`.
- **401 after a restart** — authorize again using the active agent key. The console uses a single writer. Do not load balance these routes across console replicas. The autoscaled REST gateway remains independent.

## Security and verification

ANF uses authorization code with S256 PKCE, an approved redirect bound to the code, client-bound refresh tokens, issuer identification, a fixed MCP audience and `anf.read` by default. The optional ChatGPT reservation flow also requires `anf.book`. The public registration profile alone grants no access. Consent expires after five minutes and a code after one minute. Access tokens last up to 15 minutes. Refresh replaces the previous token pair. ANF checks the underlying agent on each request and invokes through its existing policy and audit runtime. The MCP endpoint rejects console cookies, browser origins and query strings. OAuth tokens cannot authenticate REST requests.

Run `node --test console/mcp.test.mjs` after installing dependencies. This uses the official MCP client with a local fixture and simulates the OAuth browser handoff. Run `python integration/importer.py` with Playwright and Chromium for the guided setup. A signed-in ChatGPT connection on your HTTPS deployment is the final acceptance test.

## Optional session continuity

Leave ANF_SESSION_KEY unset for process-only sessions. With a dedicated deployment secret (see [environment](ENVIRONMENT.md)), the managed console stores issued grant data encrypted in SQLite. This includes any associated provider bearer credential. Access and refresh tokens are indexed by digest. Enable this only where provider and privacy policies permit that storage. Existing grants created before enabling it need new consent.

Keep one writer. Reopening on the same deployment preserves unexpired grants and still checks current permissions. A client refresh consumes the old refresh token. Changing or removing the secret, changing the workspace binding, or restoring an offline snapshot invalidates saved grants. In-flight authorization, selected offers, ticket handles and confirmation proofs are temporary. Restart a booking review after a deployment and check existing records before another attempt.
