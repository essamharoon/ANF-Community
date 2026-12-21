# Standalone agent gateway

[Environment variable reference](ENVIRONMENT.md) covers defaults, required values, generated secrets and which deployment uses each setting.

**Using the console to publish reads and issue keys?** Follow the [automatic sync guide](SYNC.md). The module, digest and CLI grants below apply only to standalone deployments.

Choose the [default console](COOLIFY.md) for the browser UI, SQLite and a single instance. Choose [gateway Compose](../docker-compose.gateway.yaml) for a separate HTTP service that can use SQLite or PostgreSQL. Both use the same image. The gateway serves `/v1/capabilities`, `/v1/tools/:format`, `/v1/invoke`, `/health/live` and `/health/ready`. It has no browser login.

**Installation boundary.** The standalone gateway uses its own reviewed service module, policy pin, agent grants and database. It does not automatically import the console's connectors, grants, sessions or history. The console and its embedded API remain single-instance. Keep their volumes intact. Changing database provider selects a different store and does not migrate any data.

| Mode | Durable state | What scales |
| --- | --- | --- |
| Default gateway | SQLite in `/data/gateway.db` | One process |
| PostgreSQL, local autoscaler | PostgreSQL | Worker processes inside one container on Coolify or Docker |
| PostgreSQL, Cloud Run | PostgreSQL | Container instances managed by Cloud Run |

## First deployment on Coolify

1. Create a separate public-repository resource using [ANF Community](https://github.com/essamharoon/ANF-Community), branch `main`, **Docker Compose**, base directory `/` and location `/docker-compose.gateway.yaml`. Use a dedicated HTTPS hostname routed to internal port 8080. Restrict ingress to trusted clients. Apply body and connection limits, anonymous rate limiting and credential redaction at the proxy.
2. Review [the synthetic catalog](../scripts/gateway/example.mjs). It returns one sample item and accepts only a scoped principal in the sample tenant. For this exact example set `ANF_APPROVED_DIGEST` to `1ef905328505498be9880c5cfc0a56615c84fd46efaaa7c6a9a59a7a2a699881`. Use a separately reviewed pin for your own module.
3. For SQLite leave all other fields empty and keep the private gateway volume. For a stateless gateway, set the following **runtime** variables before deploying. Replace the example URL with a private PostgreSQL connection string in Coolify's secret settings. Use verified TLS for remote databases. Do not commit the URL, expose it to builds or paste it into a support ticket.

```dotenv
ANF_DATABASE_PROVIDER=postgresql
DATABASE_URL=postgresql://USER:PASSWORD@db.example.org/anf?sslmode=verify-full
ANF_AUTOSCALING=true
ANF_MIN_REPLICAS=1
ANF_MAX_REPLICAS=3
ANF_MAX_CONCURRENT=24
ANF_DB_POOL_SIZE=5
```

4. Deploy and check `/health/ready` for HTTP 200. The PostgreSQL gateway can run with no writable application volume. Compose still declares the volume for SQLite compatibility. An unavailable PostgreSQL database causes startup failure or HTTP 503. The service never switches to a new SQLite database on a PostgreSQL error.
5. In a private **gateway** terminal, run the command below. Save the returned grant ID and bearer token privately. The token expires in one hour. Keep it out of shell history, screenshots and logs.

```sh
node -e 'console.log(JSON.stringify({tenantId:"sample",agentId:"reader",scopes:["catalog:read"],expires:Date.now()+3600000}))' | node scripts/gateway/main.mjs issue
```

6. From a trusted backend send `POST /v1/invoke` with `Authorization: Bearer <token>`, `Content-Type: application/json` and the following body. No browser cookies or Origin headers are accepted.

```json
{"capability":"catalog.browse","input":{}}
```

Expect `{"ok":true,"result":{"items":["Sample"]}}`. Revoke the test grant in the private gateway terminal using the returned ID.

```sh
printf '%s' '{"id":"REPLACE_WITH_GRANT_ID"}' | node scripts/gateway/main.mjs revoke
```

Expect `true` and HTTP 401 on the next call with that token. A console owner key is never an agent credential.

## Configuration

| Variable | Default | Effect |
| --- | --- | --- |
| `ANF_DATABASE_PROVIDER` | `sqlite` | `postgresql` requires `DATABASE_URL`. A URL with SQLite is rejected. |
| `ANF_SQLITE_FILE` | `/data/gateway.db` | Private persistent path for a direct Node launch |
| `ANF_AUTOSCALING` | `false` | Set `true` only with PostgreSQL |
| `ANF_SCALER` | `local` | The Cloud Run generator sets `cloud-run` to disable nested process scaling |
| `ANF_MIN_REPLICAS` | 1 | Local minimum 1. Cloud Run allows 0 when scaling is enabled. |
| `ANF_MAX_REPLICAS` | 5 when enabled, otherwise 1 | Upper bound, at most 64 local workers. With scaling off keep both bounds at 1. |
| `ANF_SCALE_DOWN_SECONDS` | 60 | Local idle interval before removing one worker, minimum 5 seconds |
| `ANF_MAX_CONCURRENT` | 24 | Maximum active operations per worker, also used as Cloud Run container concurrency |
| `ANF_DB_POOL_SIZE` | 5 | Maximum PostgreSQL connections per worker |
| `ANF_READS_PER_TENANT_PER_MINUTE`, `ANF_READS_PER_AGENT_PER_MINUTE`, `ANF_READS_PER_USER_PER_MINUTE` | 600, 90, 60 | Shared read limits. User limits apply when a user is present. |
| `ANF_WRITES_PER_TENANT_PER_MINUTE`, `ANF_WRITES_PER_AGENT_PER_MINUTE`, `ANF_WRITES_PER_USER_PER_MINUTE` | 1 each | Shared write limits. Account for retries and approval attempts. |
| `ANF_HOST_MODULE` | Compose uses the sample | Absolute path to the reviewed module inside the image |
| `ANF_APPROVED_DIGEST` | Required | SHA-256 policy digest recorded after review |

Apply changes by redeploying with the same configuration on all replicas. Discovery limits are 300 per tenant, 60 per agent and 30 per user per minute. Overloaded workers can return HTTP 503 before the autoscaler responds. A policy limit returns HTTP 429. Extra workers cannot increase shared quotas.

The local supervisor samples in-flight HTTP requests under `/v1`. At 70% of aggregate concurrency it starts one additional worker at a time, at least one second apart. It removes one worker per idle interval after traffic stops. Workers drain on termination. This shares one server's CPU and RAM. Budget for all workers, the supervisor and the database. The [console sizing measurements](SIZING.md) do not size these workers. Use a pool budget of at least peak simultaneous workers × pool size, with extra room for deployments, administration and other clients.

## Bring your own service

Use Node.js 24 and `npm ci`. Include a reviewed module under `scripts/gateway/` in your derived image. Export `services` and `authorize(request)` as in the example. The service list follows the SDK's `SecuredService[]` type. Each handler must enforce tenant isolation, use external durable storage for business data and honor the idempotency key for side effects. Keep the same module version and policy pin on every worker. Review the implementation separately because the digest pins the manifest, not handler source.

```sh
ANF_HOST_MODULE="$PWD/scripts/gateway/example.mjs" node scripts/gateway/main.mjs digest
```

Record the reviewed digest separately. Grants are bound to that policy. Changing the manifest requires issuing new grants. A rollback to a previous pin can reactivate unexpired grants for that pin. Revoke retired grants before rollback. For existing SDK deployments, the original [operator-supplied provider interface](HYBRID.md) remains available.

Grant creation, approval and revocation are privileged operator commands. Limit shell and database access accordingly. `issue` accepts a JSON principal with tenantId, agentId, optional userId, scopes and expires in Unix milliseconds. Writes require a delegated user, a rule requiring approval and a single-use approval token. After an independent review, pipe JSON containing the grant `id`, fully qualified `capability`, exact normalized `input`, `idempotencyKey` and `expires` (at most five minutes ahead) into `node scripts/gateway/main.mjs approve`. Supply its token in the invoke request's `approval` field. Do not expose these commands through public routes.

## PostgreSQL operations

Use a dedicated database and role with a private schema and a trusted search path. The first connection creates the gateway tables under a transaction lock. The runtime needs permission to create and use those tables. PostgreSQL holds hashed credential and approval tokens, grants, counters, audit events, write claims and replay results. Keep the database encrypted and backed up. Restrict access to stored results and plan retention for audit, expired records and completed claims. Do not purge pending or uncertain claims or reuse their keys without reconciliation. The console's SQLite snapshot system does not back up PostgreSQL.

The gateway processes hold only runtime configuration, connection pools and transient work. Authorization is checked against shared grants before dispatch and replay. Quotas use the database clock and transactional counters. A unique claim prevents two replicas from dispatching the same write. An interrupted external write can leave a pending or uncertain claim. Check downstream state before recovery. The gateway cannot guarantee exactly-once effects in a remote service.

## Scale across machines with Cloud Run

The [renderer](../scripts/gateway/cloud-run.mjs) generates a private Cloud Run v1 service definition. It does not create infrastructure. Set the PostgreSQL scaling variables above in the deployment environment. The renderer references a Secret Manager secret containing the database URL. The plaintext URL is unnecessary during rendering. Configure network access to PostgreSQL and give the runtime service account access to that secret. Keep IAM authentication enabled.

```sh
export ANF_DATABASE_PROVIDER=postgresql ANF_AUTOSCALING=true
export ANF_MIN_REPLICAS=1 ANF_MAX_REPLICAS=5 ANF_MAX_CONCURRENT=24
export ANF_IMAGE='REGISTRY/IMAGE@sha256:REPLACE_WITH_IMAGE_DIGEST'
export ANF_SERVICE_ACCOUNT='gateway@PROJECT.iam.gserviceaccount.com'
export ANF_DB_SECRET='anf-database-url'
export ANF_HOST_MODULE='/app/scripts/gateway/example.mjs'
export ANF_APPROVED_DIGEST='1ef905328505498be9880c5cfc0a56615c84fd46efaaa7c6a9a59a7a2a699881'
node scripts/gateway/cloud-run.mjs > /tmp/anf-gateway.json
```

Review the generated service, including its default name `anf-gateway` (override with `ANF_SERVICE_NAME`), internal ingress and secret version. Use a new service name for a trial. Apply with `gcloud run services replace /tmp/anf-gateway.json --region REGION` in the intended project. Re-render and apply after changing scaling settings. The platform manages container count. Keep one instance warm for predictable latency or set the minimum to zero to allow cold starts. Account for database costs and temporary rollout overlap. Use `X-Serverless-Authorization` for the Cloud Run identity token and reserve `Authorization` for the ANF bearer token.

## Verification

Run `node --test integration/gateway/test.mjs` from the repository root. For the full suite on Linux with Node.js 24 and procps, provide `ANF_TEST_POSTGRES_URL` for a disposable PostgreSQL database. The tests create tables and fixture records. Never point them at a live database.

Tests on PostgreSQL 17 verified shared quotas, revocation, single-use approvals, duplicate write handling across processes, replay after replacement and local worker scaling from one to two and back to one. A separate stop/start test verified readiness and API failure during a database outage and readiness after recovery. The SQLite Compose service passed an authenticated sample read. The Cloud Run definition was tested locally. Live cloud scaling and ten-million-call throughput have not been verified.
