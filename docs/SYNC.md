# Configure ANF once and scale the agent gateway

[Environment variable reference](ENVIRONMENT.md) covers defaults, required values, generated secrets and which deployment uses each setting.

**Updates** · Click the version in the console to check GitHub Releases. [Configure paired Coolify updates and rollback](UPDATES.md) for the synced console and gateway.

Use [combined Compose](../docker-compose.synced.yaml) for one console and a stateless HTTP gateway. Publish services and manage agent keys in the console. Every gateway worker uses the same approved reads, permissions and revocations, including workers added later.

```mermaid
flowchart LR
    Owner --> Console
    Console --> SQLite[(Private workspace)]
    Console -->|Encrypted policy and grants| PG[(PostgreSQL)]
    Agents -->|HTTPS /v1| Gateway[Gateway workers]
    Gateway -->|Check revision, count requests, record audit| PG
    Gateway -->|Approved reads| API[Your existing services]
```

For a small installation without PostgreSQL, use [default Compose](COOLIFY.md). For custom host code or gateway writes, use the [standalone gateway](GATEWAY.md).

## New installation on Coolify

1. Create a dedicated PostgreSQL database reachable by both services. Its application role needs permission to create tables and read and write them. Use a trusted private network and verified TLS. Keep the database private.
2. Create one public Git application from `https://github.com/essamharoon/ANF-Community.git`, branch `main`. Choose **Docker Compose**, base directory `/`, location `/docker-compose.synced.yaml`. Save and reload Compose.
3. In **Environment Variables**, enter the PostgreSQL connection string once as the runtime secret `DATABASE_URL`. Keep it out of build arguments. Coolify generates `SERVICE_PASSWORD_64_ANFSYNC` for both services and `SERVICE_PASSWORD_64_ANFCONSOLE` for initial console access. Keep them distinct and private.
4. Under **Public access**, confirm one HTTPS domain per service, each targeting internal port **8080**. For example, use `https://console.example.org` for **console** and `https://agents.example.org` for **gateway**. Restrict console access to administrators. If Coolify supplies multiple URLs or an incorrect generated address, set `ANF_CONSOLE_ORIGIN` and/or `ANF_PUBLIC_GATEWAY` to the corresponding exact HTTPS origin without paths or routing ports.
5. Deploy. Copy `SERVICE_PASSWORD_64_ANFCONSOLE` into **Console access key** on first sign-in. See [key fallback and rotation](COOLIFY.md). Enable MFA. Check **Settings → Gateway endpoint** and **Gateway policy**. Confirm the gateway's own `/health/ready` returns 200. The policy indicator reports console publication only.
6. [Connect an API](INSTALL.md), approve its destination and publish a read. Issue a scoped key under **Agents**. Use that key directly on the gateway. There is no second service file, policy digest or grant command to maintain.

### Check access

Load the scoped **agent** key into `ANF_KEY` from a secret store. Replace the example host. Keep the owner and sync keys out of agent clients.

```sh
GATEWAY=https://agents.example.org
curl -fsS "$GATEWAY/health/ready"
curl -i -H "Authorization: Bearer $ANF_KEY" "$GATEWAY/v1/capabilities"
```

Expect 200 and only the assigned reads. Try the same request after revoking the key in **Agents**. Expect 401. Replacing a reviewed connector may revoke its old grants. Issue a new key for the reviewed version. Regular agent keys on the synced console's `/v1` return 404 to keep usage on the shared gateway.

## Existing installations

Back up the console and escrow its vault before switching. Stop the old writer. Keep the same Compose project, console hostname and persistent mounts at `/data`, `/vault` and `/snapshots`. Verify the existing volume identities before deploying. A new resource with empty volumes creates a new workspace. Keep the existing owner credentials. The console publishes current approved reads and valid grants at startup. Change existing agent clients to the gateway URL.

Standalone host modules and CLI grants are independent. Review and recreate those services and permissions in the console before retiring a standalone gateway. Use a separate database for each workspace. Switching recipes does not migrate gateway data.

Both services use [automatic Coolify routing](COOLIFY.md#automatic-https-routing) for approved upstream calls. If the console succeeds but an agent call times out, check the gateway container's access to the proxy network as well.

## Scaling and secrets

Combined Compose sets `ANF_SYNC=console` and `ANF_DATABASE_PROVIDER=postgresql` on both services. The console keeps SQLite and runs as **one writer**. Coolify scaling adjusts gateway processes inside one container. Defaults are `ANF_AUTOSCALING=true`, `ANF_MIN_REPLICAS=1`, `ANF_MAX_REPLICAS=5` and `ANF_DB_POOL_SIZE=5` per worker. Allow up to 26 database connections at those settings, plus operational headroom. [Gateway limits and tuning](GATEWAY.md) apply across workers. Adding workers does not increase quotas.

Outside Coolify, supply the two password variables as independently generated 64-character random hex strings, set both HTTPS overrides and supply `DATABASE_URL`. Provide your own HTTPS proxy and persistent mounts. The underlying services share the same `ANF_SYNC_KEY` and database. Treat both services as trusted. Rotate the sync key on the console and all workers together, draining old workers first. Retire old database snapshots and credentials securely.

For multiple machines, keep the single console publisher running and use the [Cloud Run renderer](GATEWAY.md#scale-across-machines-with-cloud-run) for gateway instances. Set `ANF_SYNC=console` and `ANF_SYNC_SECRET` to the Secret Manager name for the same sync key. Omit the standalone module and digest. Point `ANF_DB_SECRET` to the same PostgreSQL URL secret. Use the same ANF version across services. Configure private connectivity and authenticated ingress before routing clients.

## What sync covers

- The console publishes an encrypted snapshot of approved connectors, result views, explicitly shared GET workflows and active agent key digests, scopes and expirations. Shared authenticated workflows include the upstream credential in the encrypted payload. Workers decrypt it in memory. Use least-privilege read credentials.
- Drafts, owner-only workflows, writes, MFA, vault keys, sessions and delegated user access stay on the console. Gateway usage, audit events and quota counters live in PostgreSQL. They do not flow back into the console activity log.
- Each request checks the current PostgreSQL revision. During a policy edit the previous revision is withdrawn. Missing, expired or unreadable policy blocks requests with 503. An upstream request already sent cannot be recalled. The console renews its lease every 10 seconds. If the console stops, workers can use the last published revision for up to 60 seconds. If PostgreSQL is unreachable, workers cannot serve from cache.
- For persistent 503s check both readiness endpoints, database connectivity, matching sync secrets and console volumes. A different workspace cannot take over a used sync key. After a failed change, check console state before retrying because SQLite may have committed before publication failed. The console retries publication on its next heartbeat.

## Reproduce the tests

With Node.js 24 and a disposable PostgreSQL database, run `npm ci`, set `ANF_TEST_POSTGRES_URL` privately and run the following command. Database tests skip when that variable is absent.

```sh
node --test integration/gateway/test.mjs integration/gateway/sync.test.mjs
```

The integration tests use two gateway instances, a real PostgreSQL database and fixture upstreams. They cover approval, draft isolation, scoped calls, revocation, blocked origins, encrypted workflow credentials, policy expiry, tampering and publisher ownership.
