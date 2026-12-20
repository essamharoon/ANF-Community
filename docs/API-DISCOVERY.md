# Connect an API from a website URL

Start on **Overview → Start with your website** after the first sign-in. In an existing workspace, open **API importer**. Both screens use the same discovery process.

![Website URL as the first step in an empty ANF workspace](images/install/02-home.png)

1. Enter a website you operate or have permission to connect. A hostname such as `shop.example.org` uses HTTPS automatically. You can also paste a public OpenAPI JSON URL.
2. Select **Discover API**. ANF retrieves public documentation and creates a private draft. It records the source URL, title, operation inventory and supported mappings.
3. Verify the specification URL and API base URL. The website, documentation and service can be on different hosts. Check that each belongs to the intended provider. If the document omits a usable server URL, enter the correct HTTPS base from the provider's documentation.
4. Review the suggested GET operations and the full inventory. A candidate still needs human review for sensitive data and side effects. The workflow and public GET counts can overlap. Authentication requirements stay in effect. Use [Workflows](WORKFLOWS.md) for supported authenticated reads.
5. On a managed installation, enable MFA and approve the exact API origin under **Modules → Security → Approved API origins** before requesting publication. A deployment allowlist takes precedence. Choose the inputs and public output fields, request publication and inspect **Approvals**. [Test the result in Playground](INSTALL.md#6-connect-a-read-only-api) before creating a scoped agent key.

Discovery never approves an origin, publishes permissions, creates a key or registers an app with an AI platform. A link to an API provides no proof of a seller's authority.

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
