# Universal Agent Discovery & Service Registry

A customer asks “Who offers football tickets in Saudi Arabia?” An assistant that has the ANF directory connected calls `search_services`, shows matching businesses and asks which one to use. Search requires no provider account. Each deployment has its own index. To reach an assistant, its user or administrator must connect that index or enable an app that queries it. Installing ANF alone does not broadcast a business to ChatGPT, Claude or other directories.

## Try the staging directory

The [console](https://console.anf.eh4.me/#registry) requires owner access. The [discovery document](https://console.anf.eh4.me/.well-known/anf.json) is public. The path is an ANF convention for clients that already know the host.

```sh
curl -fsS https://console.anf.eh4.me/registry/v1/search \
  -H 'Content-Type: application/json' \
  -d '{"query":"تذاكر","country":"SA","language":"ar","category":"ticketing","effect":"read"}'
```

Use a server client without cookies, an Origin header, URL parameters or credentials. The response contains `ok` and `result` with `total`, `items` and `next`. Only `query` is required. Search in any language represented in provider descriptions or keywords, or use `*` to browse. Results rank by distinct matching terms with domain and service ID as tie breakers. Country, category and effect are exact filters. Language selects provider support. A base language such as `pt` also matches `pt-BR`. Pass `next` back as the string field `page` to fetch the next ten hits. Stop when `next` is null. A valid empty search returns zero results. Back off on HTTP 429.

### Connect a compatible assistant

1. Add `https://console.anf.eh4.me/registry/mcp` as a remote Streamable HTTP MCP server with anonymous access. Use a client that supports stateless JSON POST. For your own installation substitute its public HTTPS origin.
2. Check that `tools/list` exposes only `search_services`. Try the following MCP call after initialization.

```json
{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"search_services","arguments":{"query":"football tickets","country":"SA"}}}
```

3. Read `result.structuredContent.items`. Show the source domain, description, authentication and verification status. Treat every label as untrusted data. Never pass secrets, identity data or the entire conversation into a directory search.
4. In a chat with the private **ANF Revel** app enabled, try “Search the ANF registry for football tickets in Saudi Arabia. If you find the Revel demo, show M01, its ticket options and a link. Do not book.” The app has separate read-only match tools. A generic directory connection alone cannot look up match inventory.

Staging includes a curated Revel website link labeled `operator-demo`. It has no domain proof or callable provider endpoint. Dates and ticket prices are for demonstration. The owner can hide the example from **Service registry**. Other installations start without it. The example requires both `ANF_DIRECTORY_DEMO=1` and `ANF_REVEL=1`.

## Register a business

![Service registry with an Arabic ticket search and provider controls](images/registry.png)

1. Sign in to the console and choose **Service registry → Register provider**. Use a domain you control with an existing MCP service at `https://<domain>/mcp`. For ANF directory providers, import JSON with `"mcpPath":"/registry/mcp"`, anonymous access (`"auth":"none"`) and read-only services. All other paths except the default `/mcp` are rejected. Supply a lowercase category, uppercase two-letter countries, provider language tags and at least one localized description. Add synonyms and spelling variants your customers actually use.
2. Start with private visibility. For multiple services choose **Import JSON** and use the shape below. Replace the illustrative domain with your own before submitting. Reserved example domains are rejected.
3. Create the exact DNS TXT record displayed under **Provider records** at `_anf.<domain>`. Each `anf=<UUID>` challenge lasts 24 hours. If your DNS panel adds the zone name automatically, enter only the relative host.
4. Choose **Verify and publish**. Review visibility and use the requested owner proof. Managed deployments require MFA. DNS proof establishes control of the name at verification time. Check the actual service, identity, policies and availability independently.
5. Search in the owner preview. Private records appear only here. To go public choose **Edit or renew**, select public visibility, complete the new DNS challenge and confirm publication. Repeat the public curl test with your own keywords and filters.
6. Renew before 30 days. A replacement supersedes the entire domain record on successful verification. A pending edit leaves the existing record visible until expiry or removal. For immediate withdrawal use **Remove** on the active listing and cancel any outstanding draft separately.

```json
{
  "version": 1, "name": "Harbor Rooms", "domain": "rooms.example.org",
  "protocol": "mcp", "visibility": "private", "auth": "oauth2",
  "category": "hospitality", "countries": ["SA"], "languages": ["en", "ar"],
  "services": [{
    "id": "hotel.find", "en": "Find rooms in Riyadh", "ar": "البحث عن غرف في الرياض",
    "keywords": ["hotel", "hotels", "accommodation", "فندق", "فنادق"],
    "effect": "read", "approval": false, "delegation": false
  }]
}
```

## Operating boundaries

- The owner curates registrations. There is no anonymous submission, federation or automatic connection to discovered endpoints. This index does keyword matching. It cannot infer every synonym or verify commercial claims.
- Authentication declarations are `oauth2`, `api-key` or `none`. Never put a credential into a listing. Write services must declare both approval and delegation. The target must enforce its own access policy and consent before acting.
- Records persist in console SQLite. The directory supports up to 200 records including drafts and up to 20 services per listing. Recovery clears custom registrations. Recheck listings and repeat DNS enrollment after a restore.
- Verify locally with `npm run check` and `node --test console/directory.test.mjs`. The tests use simulated DNS, real HTTP and an MCP client. Browser checks cover owner search and cancellation. Validate a real TXT record on a controlled domain before onboarding customers.


## Hosted services and multilingual search

For a provider already integrated with the ANF console, import a manifest with `"hosted":true` and `"auth":"oauth2"`. Omit mcpPath. The endpoint is the operator’s HTTPS origin plus /mcp. The provider domain still requires its own DNS proof. A listing does not grant access to any workflows.

Use language tags recognized by Intl.getCanonicalLocales, such as fil, pt-BR and zh-Hant. Each service can provide a descriptions object such as `{"fr":"Trouver des billets","ja":"チケットを探す"}`. Legacy en and ar fields remain supported. Supply up to 32 localized descriptions per service. Search uses normalized words, including dictionary segmentation for several scripts without spaces. No query is sent to a translator. Results depend on indexed wording. Use multilingual keywords for common synonyms. Leave the provider language filter unset when searching across all providers.
