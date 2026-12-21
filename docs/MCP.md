# Connect your ANF console to ChatGPT privately

Use this guide for **your own imported API**. ANF serves Streamable HTTP at `/mcp` on the console domain. One private connection can use the published public GET operations granted to one agent. Workflows, writes, demo tools and console administration are excluded.

## Before you connect

1. Deploy the current console with [Coolify](COOLIFY.md). Use a single console instance with a publicly reachable HTTPS origin. Keep owner sign-in enabled. On an existing installation preserve the data volume and redeploy the updated source.
2. Complete [API importer](API-DISCOVERY.md) through owner approval. In **Playground**, run the read and note its exact inputs and expected output fields.
3. In **AI agents**, use a dedicated agent with only those reads. If needed, click **Create agent**, select the reads and lifetime, and save the one-time key in a password manager. Replace a lost key by issuing a new one and revoking the old agent.
4. Expand **Connect to ChatGPT** in **AI agents** or step 7 of **Approvals**. Check the agent name and expiry. Click **Copy MCP URL**. For example, a console at `https://console.example.org` serves `https://console.example.org/mcp`.

## Make a private connection

1. On ChatGPT web, find the option to add a remote MCP app or plugin in settings. Enable developer mode if required. Names and availability vary by plan and workspace policy. If unavailable, check with your workspace administrator. Leave the server authenticated.
2. Paste the copied **URL only**. Choose OAuth with automatic registration and keep visibility private. ANF supports a public OAuth client, so there is no client secret to paste. No custom GPT or public directory submission is required.
3. Start authorization yourself. Check the browser address against your exact ANF console origin before entering anything. On **Connect ChatGPT**, enter the scoped `anf_` agent key and choose **Review read access**. Never enter the console owner key or paste credentials into a conversation, URL, instructions or plugin manifest.
4. Review the agent name, expiry and every read. Choose **Allow read access** only if all match. Close the window to cancel. Finish connecting in ChatGPT.
5. Select the connection in a private chat. Ask it to run the same read with the same values as Playground. For example, “Use my catalog connection to search for blue mugs. Show only the returned titles.” Inspect the tool call, compare the fields and check ANF audit history. API values are untrusted data.
6. To stop access immediately, revoke that agent in ANF and disconnect in ChatGPT. For rotation, create a replacement agent, reconnect, test and revoke the old agent. Reconnect after console restarts, redeployments or key expiry. Refresh never extends the agent's lifetime.

## Connect the Codex CLI

Use the same scoped agent and exact HTTPS console origin. Replace the example URL with your own. Skip the first command if the server is already configured.

```sh
codex mcp add anf2 --url https://console.example.org/mcp
codex mcp login anf2
```

Start the login yourself. Confirm the browser is on your ANF console and the return address points to the local Codex listener. Enter only the scoped agent key on that page. Check the reads and approve. Keep the CLI running until the browser returns to the listener. Use Codex's MCP status view to confirm access.

ANF accepts a single IPv4 loopback return address of the form `http://127.0.0.1:<port>/callback` with an optional single URL-safe Codex path segment. A fresh listener port is expected. No custom host, query, fragment or wildcard is needed. The loopback address does not prove client identity. Reject unsolicited prompts. Never share a login link or callback URL.

If registration returns `invalid_redirect_uri`, verify the updated console revision is deployed, then start a fresh login. Existing installations need a redeploy with the same volumes. Console restarts invalidate existing OAuth sessions.

## Deployment and troubleshooting

No additional environment variables, database migrations or adapter services are needed. [ANF_CONSOLE_ORIGIN](ENVIRONMENT.md) supplies the exact issuer, resource base and consent origin. Forward the following paths unchanged to the **console**, preserving Authorization, Origin and content negotiation headers. Avoid proxy sign-in redirects, body logging, query logging and caching on these routes.

| Path | Expected behavior |
| --- | --- |
| `/.well-known/oauth-protected-resource/mcp` | Public JSON describing the exact MCP URL and issuer |
| `/.well-known/oauth-authorization-server` | Public OAuth metadata including registration and S256 |
| `/oauth/register` | Public client registration restricted to the ChatGPT and local Codex callback profiles |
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
- **401 after a restart** — authorize again using the active agent key. OAuth sessions live in one process. Do not load balance these routes across console replicas. The autoscaled REST gateway remains independent.

## Security and verification

ANF uses authorization code with S256 PKCE, a fixed ChatGPT redirect or restricted local Codex callback bound to the code, client-bound refresh tokens, issuer identification, a fixed MCP audience and `anf.read`. The public registration profile alone grants no access. Consent expires after five minutes and a code after one minute. Access tokens last up to 15 minutes. Refresh replaces the previous token pair. ANF checks the underlying agent on each request and invokes through its existing policy and audit runtime. The MCP endpoint rejects console cookies, browser origins and query strings. OAuth tokens cannot authenticate REST requests.

Run `node --test console/mcp.test.mjs` after installing dependencies. This uses the official MCP client with a local fixture and simulates the OAuth browser handoff. Run `python integration/importer.py` with Playwright and Chromium for the guided setup. A signed-in ChatGPT connection on your HTTPS deployment is the final acceptance test.
