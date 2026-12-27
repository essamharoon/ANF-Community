# ANF developer guide

## Choose how to integrate

Use the managed console for reviewed API reads, workflows and interactive ChatGPT cards. Use the SDK when your application needs custom handlers or protocol adapters. The business service remains responsible for ownership, inventory, prices and actual side effects.

### Publish a first card without writing a handler

1. Sign into your console as workspace owner. In **API importer**, import a sanitized OpenAPI document. Approve the exact API origin. For a catalog, choose a GET operation and select only public fields such as product name, SKU and availability.
2. Test the response in **Playground**, review the mapping and approve it. For an authenticated upstream, use **Workflows**, store its credential there and explicitly share the read. A directory listing alone does not create an executable card.
3. Open **Card Studio**, select the provider and result source, then choose **New card**. Drag a heading onto the canvas and bind it to the product name. Add a badge bound to availability. Add an action targeting an approved detail lookup on the same origin and map its SKU argument to the row's SKU.
4. Select **Preview → Test mapping**. Check the phone and wide layouts, then save a draft. **Saved cards** keeps reusable designs per source. **Publish** updates new results for the selected operation. Existing messages retain their previous content. For non-chat API rendering, expand **API result formatting**.
5. In **AI agents**, grant a test agent the list and detail reads. Connect a client to the console's OAuth-protected `/mcp` endpoint and test with a new result. Repeat with a list-only grant. The detail button should disappear. A published action cannot give a viewer additional permissions.
6. For changes requiring owner review, use an approved workflow proposal and test its confirmation separately. The proposal queues an owner review. A provider operation still requires authorization. For a public listing, verify domain control and publish through **Service registry**.

The public `/registry/mcp` endpoint returns directory metadata. It cannot run the private `/mcp` tools. Avoid credentials in prompts, OpenAPI examples, sample JSON, card labels or query strings. Hiding a visual field does not remove data from the API response. Restrict the reviewed mapping itself.

See [Card Studio](CHATGPT.md#build-a-card-without-code), [private MCP](MCP.md), [workflows](WORKFLOWS.md), [registry](REGISTRY.md) and [release checks](PRODUCTION.md). These guides describe the source checkout. The npm package contains the SDK and CLI.

## From an API description to working code

Use a local OpenAPI JSON document without secrets. The CLI saves a copy. Keep review folders out of version control. The generated review identifies operations that need decisions. A new directory is required to avoid overwriting prior work. Planning never contacts a URL in the document.

For a minimal example, save the following as api.json.

```json
{"openapi":"3.1.0","info":{"title":"Catalog","version":"1"},"paths":{"/books/{isbn}":{"get":{"operationId":"findBook","parameters":[{"name":"isbn","in":"path","required":true,"schema":{"type":"string"}}],"responses":{"200":{"description":"OK"}}}}}}
```

Run `npx --no-install anf init api.json books`. In books/anf.json set service to library. Set enabled to true and scopes to ["catalog:read"] on findBook. Run `npx --no-install anf inspect books`. Save this local example as app.mjs and run `node app.mjs`.

```js
import {readFileSync} from 'node:fs'
import {fromPlan,run} from '@anf-community/sdk'
const read = name => JSON.parse(readFileSync('books/'+name+'.json','utf8'))
const service = fromPlan(read('openapi'),read('anf'),{
  findBook: ({isbn}) => ({isbn,title:'Demo book'})
})
const runtime = run({
  services:[service],
  identity:{verify:async key=>key==='demo'?{
    tenantId:'test',agentId:'local',scopes:['catalog:read']
  }:null},
  audit:{append:async event=>console.log(event.stage)},
  approvals:{verifyAndConsume:async()=>false}
})
console.log(await runtime.invoke({
  credential:'demo',capability:'library.findBook',input:{isbn:'123'}
}))
```

Replace the local providers with trusted implementations before connecting real systems. Enforce tenant and object ownership in handlers. Review the effect of every operation including GET. Writes require delegation, action-bound approval and a stable idempotency key. Keep approval checks separate from identity. Recheck business conditions atomically in the backend.

## Import boundaries

The importer recognizes required string and date fields in paths, query parameters and strict flat JSON bodies. Legacy flat bodies with only required string/date properties keep their original input shape. Other supported bodies use input.body. Changing a previously flat contract to a nested one requires updating the handler and callers. Shared path parameters, optional query parameters and unsupported formats need manual mapping. Use defineService, setPermissions and run for custom bindings. The importer does not derive access rights from the spec or validate full response schemas. All scopes are required together. A changed document fingerprint requires regenerating the plan. This detects drift and provides no signature guarantee. Treat the configuration as trusted host code.

## Compatibility and Inspector

Call negotiateClient(profile, view) or use provider(...).connect(credential, profile). Host code supplies platform and revision labels plus transports, optional versions, ui, components and links. Example profile follows.

```json
{"platform":"local","revision":"1","transports":["mcp","a2a"],"versions":{"mcp":["2025-11-25"],"a2a":["1.0"]},"ui":true,"components":["selector","news"],"links":true}
```

ANF prefers a shared MCP revision then A2A 1.0. Missing version lists defer checking to the wire protocol. Explicit incompatible lists exclude a transport. Version matching is preflight only. The SDK handles actual negotiation. Extra feature names are ignored. The host can display the embedded resource when all required components are supported. Otherwise use mode.url for a fallback link or show text. No shared transport means no connection. Host applications must enforce the selected presentation mode. Access rights never come from a profile.

Use inspectService(securedService, profiles, view) for programmatic reports. The CLI tests the enabled declarations with dummy values and handlers. It checks restricted discovery, anonymous access, scopes, approval and duplicate execution. An unsupported supplied profile or failed check exits nonzero. Disabled operations are excluded. A configuration with zero enabled operations exits nonzero. Manual schema omissions appear separately. The Inspector cannot verify the real issuer, provider logic, live inventory or external clients.

## Maintenance

Keep dependencies pinned. On upgrades rerun the typecheck, protocol tests, UI visibility checks and clean consumer script. The included weekly workflow exercises the pinned build. Actual vendor changes require testing against live clients and updating host profiles. Review the source examples for simulated registry and UI integration.

## Structured inputs

The required application/json root must be a closed object with at least one required field. Use additionalProperties false on every object. Nested properties can be optional. Local component schema references are expanded up to 10 levels and 128 schema nodes. Arrays contain up to 100 items, bounded further by maxItems. Strings accept 1 to 200 UTF-16 units with optional smaller maxLength or date format. Booleans, finite numbers and safe integers are supported. Input bodies are limited to 2048 values including containers. Unsupported constraints, cycles and remote references go to manual review. Validate application invariants such as positive quantities, allowed dates and inventory in your handler.

For a structured operation the handler receives flat path and query fields in its first argument and validated JSON in context.body. Pass the complete input to approvalBinding. Nested key order is ignored and array order is preserved. MCP uses the same input under arguments.input.

```js
const input = {bin:'A',body:{until:'2030-02-01',lines:[{sku:'AA',quantity:1}]}}
const binding = approvalBinding(principal,'warehouse.holdStock',input,'attempt-1')
```

## User delegation

Host code authenticates the human separately and verifies tenant membership and consent. Use the authenticated user ID, exact verified agent and explicitly granted scopes. Do not accept them from a tool. Store database files in a restricted directory. Keep credentials, grant secrets and approvals outside model context and logs.

```js
import {JwtIdentity,DelegatedIdentity} from '@anf-community/sdk'
const issuer = new JwtIdentity({issuer:trustedIssuer,audience:resourceId,jwks:publicKeys})
const identity = new DelegatedIdentity(dbPath,issuer)
const session = await identity.issue(accessToken,{
  tenantId,agentId,userId,scopes:['inventory:write'],expiresAt:Date.now()+300000
})
const principal = await identity.verify(session.credential)
if (!principal) throw Error('Consent unavailable')
// Supply identity to run and inject session.credential from trusted session storage.
// On withdrawal of consent
identity.revoke(session.grantId)
identity.close()
```

The opaque secret is stored as a hash. Each request rechecks the underlying token and grant, with an upper limit of 15 minutes. Refreshing a token requires new consent. Replace pinned keys through issuer.replaceKeys(jwks) from a trusted administrative source. Coordinate across processes. Revocation applies on subsequent verification and cannot cancel an in-flight action. Approval bindings include the grant identifier. Idempotency remains scoped to tenant, agent, user, capability and key so a new grant cannot cause a duplicate write. Reusing that key under a new grant returns idempotency_conflict, keeping the prior result private. Reconcile existing actions before using another key. Avoid storing sensitive results. The old Grants.delegate demonstration supports one user per tenant and agent. Use DelegatedIdentity for concurrent users.

## Offline review and client verification

Run `anf dashboard folder output.html` on an initialized directory with a valid draft or all operations disabled. Choose a new file each time. Keep it private because it embeds configuration. Check the input contract and review each effect. Export to anf.json, review changes and run `anf inspect folder`. The browser does not execute handlers or publish settings.

For clients accepting local MCP stdio, configure the Node executable with the absolute installed dist/cli.js path and argument probe. Request tools/list and call anf.echo twice with the same public input.challenge. Check the echoed challenge and two distinct UUID receipts, then verify an unknown tool fails. Record client name, build, date, transport and results without credentials. For remote-only clients a separately reviewed authenticated test endpoint is needed. This fixture tests basic transport only. Verify rendering, consent and revocation separately before claiming platform support.
