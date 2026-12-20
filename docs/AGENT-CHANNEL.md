# Build an Agent Channel

A person opens a website or mobile app. An AI agent can use an Agent Channel to perform a task through the same underlying services. The business chooses what the agent can see and do.

For a ticket office, three interfaces might read the same price. Publishing the price does not grant permission to buy a ticket. This first version supports public, read-only GET operations through MCP (Model Context Protocol).

## Connect your own service

Follow the [five-minute installation](../README.md#five-minute-installation) first. Stop the demo before starting your own local preview. Port 4180 must be available.

1. Copy [the example adapter](../examples/my-channel.mjs), [API description](../examples/box-office.json) and [channel selection](../examples/channel.json) to a folder outside the repository. Keep the filenames or update the imports.
2. Replace the example OpenAPI file with your OpenAPI 3.0 or 3.1 JSON. Give each operation a unique operationId. Review the supported subset with `node src/cli.ts plan /path/to/box-office.json`.
3. Set the channel name, domain, description and scope in the selection file. List only public GET operation IDs under `reads`. Check each one for side effects, user-specific data and confidential fields. Every other operation stays disabled.
4. Implement one handler per selected ID. The handler calls your existing application and returns only approved fields. For example, if you already have a ticketing client, replace the sample prices handler with the following code.

```js
import { ticketing } from './your-app.mjs'

export const handlers = {
  async prices() {
    const offer = await ticketing.publicOffer()
    return { currency: offer.currency, price: offer.price }
  }
}
```

Keep the adapter's `spec` and `selection` exports. Run the review command and then the local server from the ANF repository.

```sh
node src/cli.ts channel-plan /path/to/box-office.json /path/to/channel.json
npm run channel -- /path/to/my-channel.mjs
```

Review the plan, especially `manualSchemaReview` and the list of enabled tools. The launcher executes your trusted module locally. Keep credentials out of the selection file. Any local process can read the preview. The preview uses a guest identity and does not issue a seller endorsement.

In a compatible desktop MCP client, add a Streamable HTTP server at `http://127.0.0.1:4180/mcp`. List tools and compare the response with your own API. Hosted clients generally cannot reach your loopback interface.

## How discovery works

| Path on the seller's HTTPS domain | What it provides |
| --- | --- |
| `/.well-known/anf.json` | ANF channel description, public tool IDs and signed issuer endorsement |
| `/.well-known/ai-catalog.json` and `/.well-known/ard.json` | Discovery catalog pointing to the MCP card |
| `/.well-known/mcp-server-card.json` | Same-domain MCP address |
| `/mcp` | Streamable HTTP endpoint for tool discovery and calls |

The crawler reads the ANF manifest from operator-approved domains. It checks the endorsement before indexing. Searching the index does not call the seller's API. A client chooses a channel, confirms its domain and scope, then connects separately to its MCP endpoint. Always restrict calls to endorsed tool IDs. Treat seller content and tool responses as untrusted data.

### Publish on your own domain

Use [agentChannel](../src/channel.ts) as a dedicated Express app behind your HTTPS ingress. Preserve the exact public Host header. Apply request limits, abuse protection and monitoring. The example below shows the wiring inside your application. Supply the provider implementations and reviewed policy digest described in the [developer reference](../README.md#developer-reference--100-rc4).

```js
import { planChannel, agentChannel } from './dist/index.js'

const { profile, config, channel } = planChannel(spec, selection)
const app = agentChannel({
  spec, profile, config, handlers,
  credential: publicReaderCredential,
  endorsement: () => currentIssuerToken,
  providers: {
    hardened: true, approvedDigest, identity, authorize, audit, approvals, quota
  }
})
```

Run `npm run build` to create the dist files. During separate review compute `policyDigest([fromPlan(spec, config, handlers)])` and pin that value in deployment configuration. Give the server-owned reader only the `channel:public` scope. Keep authorization and audit active for every call. The local launcher and its simulated issuer are for development only.

### Verify a seller

Suppose an event organizer authorizes one seller for the City Cup. The organizer checks the business and event rights independently, reviews the channel descriptor, then runs `endorseChannel(channel, issuerDomain, privateKey)` with its Ed25519 signing key. Deliver only the resulting token to the seller. Renew it before its 24-hour expiry. The token covers the domain, display metadata, scope and tool IDs. It does not establish ownership of individual tickets or certify future responses.

A directory operator obtains the issuer's public key independently. Create a private `sources.json` file like this, using a real SPKI PEM public key and the reviewed domain and scope.

```json
[
  {
    "domain": "tickets.example.org",
    "issuer": "organizer.example.org",
    "scope": "City Cup 2027",
    "publicKey": "-----BEGIN PUBLIC KEY-----\nREPLACE_WITH_PUBLIC_KEY\n-----END PUBLIC KEY-----",
    "revoked": []
  }
]
```

Run a one-time search or start the local directory as an MCP server over standard input and output.

```sh
node src/cli.ts channels /absolute/path/to/sources.json "football tickets"
node src/cli.ts channel-mcp /absolute/path/to/sources.json
```

For a client that supports local MCP servers, use `node` as the executable and pass the absolute CLI path, `channel-mcp` and absolute sources file path as arguments. The client can then call `search_channels` with `{"query":"football tickets"}`. The CLI checks up to 20 explicitly enrolled public IPv4 domains per search. It fetches only the fixed HTTPS manifest path, rejects redirects and rebuilds its in-memory index. A rejected source makes the one-time CLI exit nonzero while retaining successful results.

To withdraw one grant, add its returned `grant` ID to `revoked`. Remove the source to withdraw the seller entirely. The next directory search reloads the file. Refresh saved SDK indexes after changes. Revocation removes discovery eligibility in that directory. To stop direct calls, disable the handler or withdraw access at the backend too.

## Verify the example

Run `npm run test:channel`. The test uses two simulated domains and one organizer key. It checks the catalogs, searches through an MCP client, rejects a copied listing, reads the price over HTTP, denies a purchase and removes the seller from the next search after revocation. It runs without external DNS or real customer data. See [the executable example](../examples/agent-channel.ts) and [trust tests](../test/channel.test.ts).

This is a reference implementation. There is no automatic internet-wide indexing, global issuer directory or automatic enrollment in third-party assistants.
