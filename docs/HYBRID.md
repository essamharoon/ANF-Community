# ANF hybrid integration · alpha.12

**Need a stateless agent API?** Follow the [standalone gateway guide](GATEWAY.md) for PostgreSQL, environment settings, local worker autoscaling and Cloud Run. Use a separate resource with `/docker-compose.gateway.yaml`. The default console remains on SQLite. Switching recipes does not transfer console policies or keys.

Use Node 24. Install the tarball into the host application. See README for the required providers and approval process. A hybrid instance exposes an embedded runtime and a server-to-server REST API backed by that same runtime. It is single-operator infrastructure with application-defined tenant isolation. There is no hosted account portal, billing or managed deployment.

```js
import {createHybrid, remoteClient} from '@anf-community/sdk'
const {runtime, app} = createHybrid(options)
const server = app.listen(8080, '127.0.0.1')
const local = await runtime.discover(credential)
const client = remoteClient('http://127.0.0.1:8080')
const remote = await client.discover(credential)
```

In a separate client process use a trusted HTTPS origin. Only install handlers and keys on the host. Pass the credential per call. For example, call client.invoke({credential, capability, input, approval, idempotencyKey}) using the same approved key on a retry. A timeout leaves the write outcome unknown. Do not switch to another host or issue a new key until reconciled. The SDK client does not retry or follow redirects.

| Route | Contract |
|---|---|
| GET /health/live | Process liveness only |
| GET /v1/capabilities | Bearer credential. Returns ok and items |
| POST /v1/invoke | Bearer credential. JSON capability and input, optional approval and idempotencyKey. Returns ok with result or error |

Requests with a browser Origin or query string are rejected. Only the Authorization header supplies identity. Keep credentials and approvals out of logs and model prompts. Use a server-side broker for approval evidence. Existing MCP and A2A examples remain local adapters. The REST gateway is a separate interface.

## Run behind private ingress

Build with npm ci and npm run build. Provide a trusted ES module exporting options (RuntimeOptions) and optionally async close(). Set ANF_HOST_MODULE to its absolute path and ANF_APPROVED_DIGEST to the separately reviewed policy pin. Start with NODE_ENV=production node scripts/host.mjs. Default bind is 127.0.0.1 port 8080. The Dockerfile binds all container interfaces for private ingress. Mount the host module read-only under /app and provision a private data volume writable by the node user. Add application dependencies in your downstream build. Never expose the plain HTTP port to the Internet.

Terminate TLS, enforce global and anonymous limits, redact logs and apply deadlines at ingress. Pin a reviewed base image digest before release. Keep a single instance for local SQLite. Multiple processes on separate hosts require shared atomic providers for claims, quotas, approvals and revocation. Set readiness based on actual provider health in your deployment. Rehearse rollback with the reviewed image and matching policy digest, preserving operational data. Run the test suite and verify live identity, revocation and recovery on staging before opening traffic.
