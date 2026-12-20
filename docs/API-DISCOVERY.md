# Connect an API from a website URL

Start on **Overview → Start with your website** after the first sign-in. In an existing workspace, open **API importer**. Both screens use the same discovery process.

![Website URL as the first step in an empty ANF workspace](images/install/02-home.png)

1. Enter a website you operate or have permission to connect. A hostname such as `shop.example.org` uses HTTPS automatically. You can also paste a public OpenAPI JSON URL.
2. Select **Discover API**. ANF retrieves public documentation and creates a private draft. It records the source URL, title, operation inventory and supported mappings.
3. Verify the specification URL and API base URL. The website, documentation and service can be on different hosts. Check that each belongs to the intended provider. If the document omits a usable server URL, enter the correct HTTPS base from the provider's documentation.
4. Review the suggested GET operations and the full inventory. A candidate still needs human review for sensitive data and side effects. The workflow and public GET counts can overlap. Authentication requirements stay in effect. Use [Workflows](WORKFLOWS.md) for supported authenticated reads.
5. On a managed installation, enable MFA and approve the exact API origin under **Modules → Security → Approved API origins** before requesting publication. A deployment allowlist takes precedence. Choose the inputs and public output fields, request publication and inspect **Approvals**. [Test the result in Playground](INSTALL.md#6-connect-a-read-only-api) before creating a scoped agent key.

Discovery never approves an origin, publishes permissions, creates a key or registers an app with an AI platform. A link to an API provides no proof of a seller's authority.

## From first sign-in to an approved API origin

This walkthrough uses a private, read-only ticket search as an example. Follow the same steps with your own website and API host. The optional demo adapter can stay off.

1. **Secure the owner account.** After [first sign-in on Coolify](COOLIFY.md#new-install-with-docker-compose), open **Settings → Owner security**. Rotate the initial key, save its replacement and select **Set up MFA**. For 1Password, paste **Copy setup URL for 1Password** into one **One-Time Password** field. Verify a six-digit code, save the recovery codes separately and check a second sign-in. [Authenticator help](OPERATIONS.md#pair-or-replace-an-authenticator).
2. **Discover the API.** Enter the website under **Overview → Start with your website** and click **Discover API**. If you already see **Private draft**, continue with that draft. The empty discovery box above it is for another import. If discovery times out on Coolify, [check automatic HTTPS routing](COOLIFY.md#automatic-https-routing).
3. **Identify the correct address.** In the draft, compare the website, specification and API base. Verify the destination belongs to your provider. This example used the following addresses.

| Where to use it | Example value |
| --- | --- |
| Website entered for discovery | `revel.eh4.me` |
| Specification ANF found | `https://revel-api.eh4.me/api/openapi.json` |
| Exact HTTPS origin to approve | `https://revel-api.eh4.me` |

4. **Check the API host.** Open **Modules → Security → Approved API origins**. If the API origin is listed, skip to step 6. For Revel, keep `https://revel-api.eh4.me`. The website `revel.eh4.me` helped find the API and needs no separate approval for this draft.
5. **Approve a missing origin.** Enter the host from **API base** in **API hostname or HTTPS origin** and click **Approve origin**. ANF adds HTTPS to bare hostnames. Leave out paths such as `/api/openapi.json`. Check the full address in **Approve API origin** before entering your console access key and a fresh authenticator or recovery code. Check **I reviewed and approve this exact change** and click **Approve API origin**. Confirm the host appears in the list. Reviewed integrations can now contact that host and may send configured credentials. This step grants no agent access. If origins are fixed, the deployment administrator manages the list.
6. **Find the intended read.** Return to **API importer**, select the saved application and click **Review all operations**. In **Filter operations**, enter the resource path, such as `/api/events/`. Check the method, path and status. The first dropdown entry, such as `GET /api/version`, is only a default selection. Leave it alone unless it is the read you intend to expose.

At this point the application should still be a **Private draft**. In the example, 581 operations were found, 10 were public GET candidates and 145 were workflow candidates. The counts can overlap. The event listing declared authentication in the specification. If the intended read says **Requires security review** or **Workflows**, verify its access requirements with the provider before proceeding. Do not remove security declarations to make it appear in the public GET list. Keep booking and payment operations out of a read-only test.

## Remove an approval

Under **Modules → Security → Approved API origins**, click **Remove approval** beside the host. Check the exact address, enter the access key and a fresh authenticator or recovery code, tick the confirmation box and click **Remove approval**. Verify the host disappears from the list. Earlier consoles call this action **Block** and require the full HTTPS address when adding an origin.

Removal blocks new calls to that host across applications. The draft, credentials and grants remain saved. Review those before approving the host again, since access may resume.

## Make a website discoverable

Advertise a machine-readable description in the page head. Relative URLs resolve against the final website URL.

```html
<link rel="service-desc" type="application/json" href="https://api.example.org/openapi.json">
```

An HTTP response header also works.

```http
Link: <https://api.example.org/openapi.json>; rel="service-desc"
```

ANF recognizes links to OpenAPI and Swagger JSON files, metadata tags such as `<meta name="api-url" content="https://api.example.org">` and quoted configuration fields such as `PUBLIC_API_URL` and `apiBaseUrl`. It reads the first million characters of the initial page without running JavaScript. It tries explicit description links first, then common documentation paths `/openapi.json`, `/api/openapi.json` and `/swagger.json` on advertised bases and the website origin. ANF uses the first matching OpenAPI 3.0 or 3.1 JSON description. It does not guess subdomains or follow application links to enumerate operations.

## When discovery cannot find the API

- **On Coolify**, keep using the public website URL. ANF can [fall back to the trusted Coolify proxy](COOLIFY.md#automatic-https-routing) when a direct TCP connection times out. The proxy must share the application network.
- Paste the provider's direct HTTPS OpenAPI JSON URL. A documentation viewer might only load the specification after executing scripts.
- Expand **Upload OpenAPI JSON instead**. This fallback opens automatically on discovery failure. Export the file yourself for private APIs and remove secrets before uploading. Choose a file under 3 MB with up to 3,000 operations. Convert YAML or Swagger 2 to supported OpenAPI JSON first.
- Check that the ANF server can resolve the public host and reach HTTPS on port 443. An explicit `ANF_ALLOWED_ORIGINS` list must include the website and each documentation or redirect origin you intend to allow. Managed owner approvals for invoking APIs are separate from public documentation lookup.
- The reader sends no cookies or credentials. It rejects private or mixed IPv4 answers, the console and gateway hosts, credentials in URLs, custom ports, query strings and fragments. It pins each request to a checked address and validates TLS for the original hostname. Serve HTML or JSON with identity encoding. Limits are 3 MB per document, two redirects per candidate, nine requests in total and a 22-second discovery deadline. Each console handles one discovery at a time.

## Verification

Run `node --test console/discover.test.mjs` with Node.js 24 after `npm ci`. The tests cover unrelated domains, direct URLs, metadata links, redirect policy, address validation, response limits, owner access, draft isolation and the upload fallback.

In a fresh workspace with the optional demonstration adapter disabled, entering `revel.eh4.me` found a public API base in the homepage configuration and loaded its OpenAPI 3.1 JSON description. The observed inventory contained 581 operations, 10 public GET candidates and 145 workflow candidates. These counts can change. The event routes declared security requirements and stayed under review. The live browser check used the test environment's outbound proxy.

An additional test simulated direct TCP timeouts and used the test environment's outbound proxy to reach the live website and specification. A separately imported and approved public event-list GET returned ten events. Revocation stopped the next invocation before any outbound call. A separate isolated Docker test used real TCP timeouts and a test TLS service named `coolify-proxy`. It observed one GET and one synthetic POST with the original Host and SNI. No live writes were made.

Run `node --test console/outbound.test.mjs console/transport.test.mjs console/discover.test.mjs` to check the network rules with isolated fixtures.
