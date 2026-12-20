# Connect a client to ANF Community

## Five-minute local walkthrough

Use Node.js 24 with npm. Extract the source ZIP and open a terminal inside the directory containing package.json. No account, API key, Git checkout or database server is needed.

```sh
npm ci --ignore-scripts
npm run demo:apps
```

Open [the examples](http://127.0.0.1:4178/demo/). Choose a service and city and select **Run request**. Open the request details to compare the MCP and A2A inputs. Stop with Ctrl+C. The SDK tarball also works from an empty directory with `npm exec --yes --package=./anf-community-sdk-1.0.0-rc.4.tgz -- anf demo`. Five minutes is a target after Node is installed. Download times depend on network speed.

| Example | What you can test |
| --- | --- |
| [Ticketing](https://console.anf.eh4.me/demo/#tickets) | Compare sample categories and prices |
| [Hospitality](https://console.anf.eh4.me/demo/#rooms) | Compare breakfast and room-only offers |
| [Healthcare](https://console.anf.eh4.me/demo/#clinics) | Read public clinic hours without patient data |
| [Retail](https://console.anf.eh4.me/demo/#shop) | Inspect example stock and prices |
| [Appointment booking](https://console.anf.eh4.me/demo/#appointments) | Choose a time, preview the appointment and change it |

The demo never submits a reservation. For a complete simulated write with approval, follow the [inventory walkthrough](INSTALL.md). Use `npm run community:check` and `npm run community` to start the separate owner console on localhost port 8080.

## Protocols

- **MCP** uses the official TypeScript SDK 1.32.2 and Streamable HTTP. Connect to `http://127.0.0.1:4178/demo/mcp` and request `tools/list`. Call `preview.rooms` with `{"input":{"city":"Riyadh"}}`. Both structured and text results are provided. The existing directory tool remains separate at `/registry/mcp` on the console.
- **A2A** uses the official JavaScript SDK 1.3.0. Read `/.well-known/agent-card.json` on the demo host and use JSON-RPC 1.0 protocol binding at `/demo/a2a`. Send a single A2A 1.0 SendMessage user message containing one data part with `{"capability":"preview.rooms","input":{"city":"Riyadh"}}`. Multi-turn tasks, push notifications and writes are disabled.
- **WebMCP** registers five page tools using the [draft browser API](https://webmachinelearning.github.io/webmcp/). The page feature-detects `window.toolManager` and the older `navigator.modelContext` API. A browser without either can use the regular form. The browser test uses a registration fixture. Browser availability varies.
- Each route calls the same read-only runtime with a server-owned guest identity, scope checks, limits and synthetic data. No request can choose a tenant, backend address or credential. The hosted examples require the opt-in demonstration configuration. These examples do not confer access to custom providers.

## Publish public metadata

Use [Service registry](REGISTRY.md) to publish a reviewed listing. The console emits an [AI Catalog 0.9](https://ai-catalog.io/spec/) at `/.well-known/ai-catalog.json` and an equivalent [ARD 1.0](https://agenticresourcediscovery.org/spec/) document at `/.well-known/ard.json`. Both use the same public projection, with no pending records, DNS challenges, private or expired listings. Only host-owned protocol cards are advertised as such. A DNS-verified third-party listing is an inline JSON directory record. Revel is an operator-curated website link.

```sh
curl -fsS https://console.anf.eh4.me/search \
  -H 'content-type: application/json' \
  -d '{"query":{"text":"football tickets","filter":{"type":["application/mcp-server-card+json"]}},"federation":"none","pageSize":5}'
```

The local finder ranks by keyword overlap. Pass a returned `pageToken` with the unchanged query. The token is invalidated by changes to the matching set. Supported filters include exact terms, publisher and bounded static JSON paths with names and wildcards. Other path expressions and remote contexts are unsupported. No upstream peers are configured. The referrals mode returns an empty list, auto searches the local index, and optional exploration and enumeration return 501. This is a compatibility profile, without external certification, signed manifests, full JSON-LD expansion or internet-wide propagation.

## Use Ardvark without automatic enrollment

[Ardvark 0.8.1](https://github.com/HelgeSverre/ardvark/releases/tag/v0.8.1) is a separate MIT-licensed program. It is not bundled. Run it in an isolated working directory with outbound access restricted to sites you have permission to crawl. Keep robots policy enabled. Disable artifact retrieval, link expansion and referral harvesting when inspecting only a catalog. For single-site validation use the first two commands.

```sh
curl -fsS https://console.anf.eh4.me/.well-known/ai-catalog.json -o catalog.json
ardvark verify --strict catalog.json
ardvark export --format jsonl --out resources.jsonl
node /path/to/ANF/dist/cli.js crawl-review resources.jsonl console.anf.eh4.me
```

Export reads an existing Ardvark index. Run `ardvark crawl` with your approved domain and restricted configuration first to populate that index. The ANF CLI reads JSONL locally, allows only same-host HTTPS cards whose publisher matches the domain, skips unverified rows and never connects to an imported target. It limits file size, input rows and retained candidates.

For a provider that exposes `/mcp`, inspect its card separately. Prepare private metadata using the [manifest example](REGISTRY.md). Run `anf draft-card your-domain card.json metadata.json > draft.json` and import the draft in Service registry. The operator still verifies DNS and approves visibility. A crawler report cannot authorize a provider.

## Console releases

Open **Settings → Updates** or click the version beside the environment name. For synced deployments use [paired updates](UPDATES.md). The following controls apply to **Bundled console builds** in single-console deployments. The launcher packages RC4 with the RC2 interface as a compatible fallback. RC3 adds a public catalog preview, a demo shortcut, direct links to each example and protocol payloads. The supervisor, storage schema and security fixes are shared.

- **Undo** switches to RC2 and keeps the workspace. **Update** returns to RC4. Only the available direction is enabled. Deployment operators stage a new, reviewed pair through their existing build process. The buttons never fetch a user-supplied URL or install arbitrary code.
- Expect a short interruption. Wait for active work to finish. The owner must confirm with the current key. Managed environments also require MFA and a recent verified backup. The service commits the selection after readiness and attempts automatic recovery if trial startup fails.
- Selection persists on restart for the same deployment. A new staged build starts its bundled current version. Undo changes code only. It cannot reverse a booking, payment, database migration or workspace edit. Direct runs without the supervisor show version information only.
