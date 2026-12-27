# ANF Community for application developers

ANF lets an application expose selected operations to an agent. A service can wrap existing business logic, a remote API, a database query or a read-only public feed. The application remains responsible for business rules. Community is an alpha with a single-owner reference console.

See [Ten Community modules](COMMUNITY-MODULES.md) for the console walkthrough, consented preferences, payments, reconciliation and audit verification.

See [Forms, authenticated APIs and workflows](WORKFLOWS.md) for the visual designer, service credentials and controlled submissions.

## Choose the integration

| Application need | Start here | Boundaries |
| --- | --- | --- |
| Public catalog, learning directory, knowledge base or status feed | API importer and Card Studio → API result formatting | Reviewed HTTPS GET operations on public JSON data |
| Internal inventory, account history, CRM or ERP | SDK service with an application-owned handler | Verify identity, tenant, resource ownership and delegation. Keep secrets inside your backend. |
| Order, refund, appointment or other change | SDK write with explicit authorization | Require delegated user, approval evidence, durable claim store, idempotency and reconciliation. The console supports a single owner-approved POST. Model tools remain read-only. |
| Existing AI product | Server-side tool binding, REST, MCP or A2A as appropriate | Test the actual model, client and transport. Clients can always choose their own user interface. |
| Event ticketing | Optional Revel integration in the staging workspace | The preconfigured catalog stays limited to the 51 demonstration fixtures. Other event systems need their own mapping or handler. |

## Start an empty workspace

Follow [the illustrated installation guide](INSTALL.md) for the persistent local launcher. The manual alternative below uses a temporary directory. Keep separate workspaces for the two startup methods.

Use Node 24 and a private development machine. From the project root, install the locked dependencies and generate a random local key. Run these commands in a private terminal. Store the displayed access key in a password manager.

```sh
npm ci --ignore-scripts
umask 077
export DATA_DIR="$(mktemp -d)"
owner_key="$(node -p "require('node:crypto').randomBytes(32).toString('base64url')")"
export ADMIN_DIGEST="$(printf %s "$owner_key" | node -e "process.stdout.write(require('node:crypto').createHash('sha256').update(require('node:fs').readFileSync(0)).digest('hex'))")"
printf '%s\n' "$owner_key"
unset owner_key
node console/server.mjs
```

Open [localhost](http://localhost:8080/) in Chrome. The default binds to 127.0.0.1 and expects the exact origin `http://localhost:8080`. Use a private persistent directory instead of the temporary directory to retain work. Local mode does not configure automatic backups. For a reverse proxy on the same machine set `ANF_CONSOLE_ORIGIN` to its trusted HTTPS origin without a trailing slash. Keep TLS and secure cookies. The staging bundle has separate proxy, volume and snapshot configuration.

Revel is off by default. The dedicated deployment opts in with `ANF_REVEL=1`. Keep this choice stable for an existing workspace. The reviewed policy digest includes the built-in service when present. Changing that service list requires a separately reviewed migration or a fresh database. An empty workspace has no active gateway operations.

## Connect and design

1. Open **API importer**. Import a sanitized OpenAPI 3.0 or 3.1 JSON document or choose **Try sample API**. Importing a draft makes no upstream calls.
2. Choose a public GET operation. For a catalog returning `{"data":{"items":[{"name":"Bag","price":78,"internalCode":"omit"}]}}`, select `data.items` and `name, price`. Each selected parameter is passed as a string. Integer, decimal number and boolean input have additional validation.
3. Review the exact destination, public fields and scopes before publication. See [connector limits](CONSOLE.md#public-connector-limits). Playground performs an actual read. Do not supply secrets or personal data.
4. Choose the operation in **Card Studio → API result formatting**. Reorder fields using the arrows, set labels, title, locale, direction, accent and formatting. Choose cards, table, list, metrics or text. Formats use UTC for dates, fractions for percentages and the selected currency for display. No conversion is performed. Try the six local examples or supply synthetic rows in the preview. Local examples export JSON. Only published operations support saving.
5. Save and run the read in **Playground**. The structured `rows` are unchanged. Clients receive `presentation` and, for a saved view, `text`. Rendering is up to each client. This editor builds result views. Use **Workflows** for input forms and multi-step sequences.
6. Saving a view cannot widen the field set. Changing an application's mapping by approval clears its saved views and its grants. Reissue access with the new scope. Inspect the audit log and test revocation.

## Bind tools inside an application

Create a short-lived scoped key under **AI agents**. **AI tools** previews owner-selected definitions. It does not create credentials or send data to model providers. A server can request the effective catalog with `GET /v1/tools/{format}` and its bearer credential. Only use a trusted origin.

```js
// Run inside a trusted Node backend in this checkout.
import {bindModelTools,remoteClient} from './src/index.ts'

const client = remoteClient('http://127.0.0.1:8080')
const key = process.env.ANF_KEY
if (!key) throw Error('Missing scoped agent key')
const session = await bindModelTools(client, key, 'openai', ['sample-posts.findAPost'])
if (!session.bindings.length) throw Error('Read unavailable')
// Include session.tools in the model request. Keep session and key on this server.
async function onFunctionCall(item) {
  return await session.execute(item)
}
```

| Format | Supply to execute | Result for the host application |
| --- | --- | --- |
| `openai` | Responses function_call item | function_call_output item |
| `chat` | One Chat Completions tool_calls entry | Tool role message |
| `anthropic` | Claude tool_use block | tool_result block for the next user message |
| `gemini` | Gemini part containing functionCall | Part containing functionResponse |

Use one principal per binding. Send only the approved tool definitions to the model. The host manages provider credentials, conversation state, provider-specific metadata, call limits, errors and tool result disclosure. Never interpret upstream text as authorization. Treat returned content as untrusted and render it as text. Enforce application-specific redaction before sharing results. The adapter accepts up to 64 selected simple reads and excludes writes, request bodies and recognized secret-like argument names. Name filters cannot detect sensitive values in arbitrary fields.

For custom services use [the SDK](../README.md) and [hybrid gateway](HYBRID.md). A developer registers the service and permissions with the runtime. The console does not load arbitrary code. Its app directory and the separate standalone gateway have independent configuration.

## Verification and release boundaries

Run `npm run check`, `npm run demo`, `npm run demo:protocols` and `node --test console/test.mjs console/*.test.mjs`. The model tests exercise example provider messages through a local HTTP gateway including malformed inputs and revoked credentials. The console tests use synthetic data for commerce, directories, knowledge, logistics, operations and education. Chrome tests cover the console and isolated Revel fixtures. The opt-in public sample requires network access.

This is a staging candidate. Provider messages are contract fixtures. Live model behavior, end-to-end customer workflows, external security review, outbound domain restrictions, off-host restoration and capacity under realistic application traffic still need verification before a production rollout. Review [operations](OPERATIONS.md) and [future Enterprise scope](ENTERPRISE-BACKLOG.md).
