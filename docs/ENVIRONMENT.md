# ANF Community environment variables

**Using the standard Coolify installation?** Leave the defaults in place. Confirm one HTTPS domain, deploy and copy the generated initial console key. For agent access, create a separate scoped key in **AI agents**. Save it in a password manager. Connecting a REST client requires no extra console environment variables.

**Private ChatGPT connection.** [Connect through native MCP](MCP.md) on the console origin. No additional variables are required. Enter the scoped agent key only on the ANF consent page. The owner key is for console administration.

## Readiness policy

Set `ANF_REQUIRE_DELEGATION=1` on the console to require an external delegation issuer in the launch report. The default is 0. This setting changes the readiness assessment only. It never enables delegation or bypasses authentication. See [production checks](PRODUCTION.md).

## Choose the file you deployed

| Deployment | What you supply |
| --- | --- |
| [Default console](../docker-compose.yaml) | Confirm the console domain. Coolify supplies the first credential. SQLite and the embedded gateway run in one container. |
| [Manual console](../docker-compose.manual.yaml) | Supply the owner digest and domain. Allow initialization only on a fresh installation. |
| [Synced console and gateway](../docker-compose.synced.yaml) | Confirm separate domains and supply the shared PostgreSQL connection string. Coolify generates the console and sync secrets. The console keeps its private SQLite workspace. |
| [Standalone gateway](../docker-compose.gateway.yaml) | Provide a reviewed module and its policy digest. Choose SQLite or PostgreSQL. No console sync by default. |
| [Independent updater](../docker-compose.updater.yaml) | Supply Coolify credentials and target origins in a separate application. Pair with the synced console. |

In Coolify, open the application's **Environment Variables** and use runtime values for the intended environment. Keep secrets out of build arguments, Git, logs, screenshots and chats. Redeploy affected services after changing settings. Verify the correct volumes before any restart.

Compose substitutes values from the project environment. Only variables passed into the relevant container reach ANF. For example, the default console file does not forward gateway scaling controls. Use the relevant recipe or explicitly map an advanced setting in your own deployment. A blank value uses a default only where the recipe or code defines one. Keep the exact spelling and case shown below.

## Keys and sign-in

| Variable | Where and default | Purpose and handling |
| --- | --- | --- |
| `SERVICE_PASSWORD_64_ANFCONSOLE` | Coolify generated, default and synced console | **Secret.** Copy this 64-character alphanumeric value for first owner sign-in. Save it in a password manager. Changing it later does not reset an existing workspace. |
| `ANF_CONSOLE_ACCESS_KEY` | Automatically mapped from the preceding value | **Secret.** First initialization only. The automatic launcher generates a random fallback if empty. Run `anf-key` in the console terminal before first successful sign-in to retrieve the initial copy. Coolify may still display the original value after owner rotation. |
| `ADMIN_DIGEST` | Required for manual setup, managed internally in automatic setup | **Sensitive.** SHA-256 digest of the owner key, 64 lowercase hexadecimal characters. Enter the original key at sign-in. Keep the matching digest and volumes for manual redeployments. [Manual instructions](COOLIFY.md#manual-dockerfile-setup). |
| `ANF_INITIALIZE` | Manual console, `0` | Set `1` only for first startup with empty data, vault and snapshot volumes. Return to `0` after setup. Never use this to fix missing mounts. Automatic Compose handles initialization itself. |
| `ANF_KEY` | Client examples only, no default | **Secret.** Scoped agent bearer key. Copy it once on creation and save it privately. Use it in the calling service or the Action authentication field. The console stores a digest and cannot redisplay the original. |

### Agent key lifetime

The console currently accepts **1, 7 or 30 days**. The form defaults to 7. Before expiry create a replacement with the same minimum permissions, update the client, test it and revoke the old key. Revoke compromised keys immediately. Replacing a published application mapping clears previous permissions for that application. The standalone gateway CLI takes its own explicit grant expiry.

**Proposals only.** The following names are **not implemented**. Setting them has no effect. There is no automatic key renewal or warning schedule for console-issued agent keys.

| Proposed name | Intended meaning |
| --- | --- |
| `ANF_AGENT_KEY_DEFAULT_DAYS` | Lifetime initially selected for a new key, in days. |
| `ANF_AGENT_KEY_MAX_DAYS` | Longest lifetime an owner could choose, in days. |
| `ANF_AGENT_KEY_ROTATION_OVERLAP_HOURS` | Hours during which a replaced key could continue working while clients switch. |
| `ANF_AGENT_KEY_EXPIRY_WARNINGS` | Comma-separated days before expiry at which to warn the owner, such as `14,7,1`. |

## Console, domains and networking

| Variable | Default or source | What it controls |
| --- | --- | --- |
| `SERVICE_FQDN_CONSOLE_8080` | Coolify route marker | Requests a public console domain routed to internal port 8080. Confirm the HTTPS address under Public access. |
| `SERVICE_FQDN_GATEWAY_8080` | Coolify route marker | Requests a route to the separate gateway on port 8080. Use its public host for agent requests in synced deployments. |
| `SERVICE_FQDN_UPDATER_8080` | Coolify route marker | Requests the updater route on port 8080. Restrict access to trusted infrastructure. |
| `SERVICE_URL_GATEWAY_8080` | Coolify generated | Supplies the synced console with the gateway URL. Check the selected gateway domain if missing. |
| `COOLIFY_URL` | Coolify injected | Single console HTTPS URL used when there is no explicit origin. The launcher removes an injected internal port 8080. Multiple URLs fail validation. |
| `COOLIFY_FQDN` | Coolify injected | Domain metadata. Its presence helps detect Coolify for automatic proxy routing. |
| `COOLIFY_RESOURCE_UUID` | Coolify injected | Deployment resource identifier. Also enables Coolify detection for automatic proxy routing. |
| `ANF_CONSOLE_ORIGIN` | Derived from `COOLIFY_URL` by the Coolify launcher, required on updater | Exact browser HTTPS origin, e.g. `https://console.example.org`. An explicit value takes precedence. Do not add a path or an internal routing port. Wrong origins can prevent sign-in. |
| `ANF_GATEWAY_ORIGIN` | Generated in synced Compose, required on updater | Separate gateway HTTPS origin. The console displays it to agent clients and the updater checks gateway health. |
| `ANF_PUBLIC_GATEWAY` | Empty | Override the gateway address displayed by the synced console if the generated URL is unsuitable. Use the externally reachable HTTPS origin. This does not create a DNS route. |
| `ANF_COOLIFY_PROXY` | `auto` | Detect Coolify and retry eligible direct connection timeouts via `coolify-proxy`. Use `off` for direct HTTPS only or a trusted Docker alias. Keep console and gateway aligned. [Routing details](COOLIFY.md#automatic-https-routing). |
| `ANF_ALLOWED_ORIGINS` | Unset | Comma-separated exact public HTTPS API origins. When set, replaces owner-managed destination approvals with a fixed list. An empty string blocks all destinations. Leave unset for console management. |
| `ANF_REVEL_MODE` | Default and synced console, `verified` | `public` disables personal linking. `verified` requires provider approval. `private` also requires the provider to pin the client ID. Public events stay available in every mode. |
| `ANF_REVEL_CLIENT_ID` | Empty by default | Use the reviewed manual public client ID. The [Revel access policy](REVEL-ACCESS.md) must confirm the exact callback and mode. |
| `ANF_REVEL` | Off, manual recipe `0` | `1` enables the optional legacy demonstration adapter. Generic OpenAPI import requires no provider flag. |
| `ANF_DIRECTORY_A2A` | Off | Set to `1` to expose the [public read-only A2A directory](COMMUNITY-ROADMAP.md#public-directory-adapter) on the console. |
| `ANF_DIRECTORY_DEMO` | Off | `1` enables the optional directory demo when the demonstration adapter is also enabled. Leave off for normal integrations. |

For the [Revel deployment sequence](REVEL-ACCESS.md#rollout-order), configure provider approval before enabling personal tools on the console. The legacy demo switch does not configure fan authorization.

## Releases and optional updater

Automatic checks read GitHub release metadata. Installation needs owner approval. Follow the [update and rollback guide](UPDATES.md) before pairing an updater.

| Variable | Default or source | What it controls |
| --- | --- | --- |
| `ANF_UPDATE_CHECK` | `true` | Check for new releases automatically. Set `false` for manual checks only. |
| `ANF_UPDATE_INTERVAL` | `24h` | Time between automatic checks. Use whole hours from `1h` to `168h`. |
| `ANF_UPDATE_CHANNEL` | `stable` | `stable` selects final releases. `preview` includes release candidates. Match the console and updater channels. |
| `ANF_UPDATER_ORIGIN` | Empty | HTTPS origin of the separate updater. Set on the synced console to enable paired updates with a matching key and source revision. |
| `SERVICE_PASSWORD_64_ANFUPDATER` | Coolify generated in updater | **Secret.** Generated controller credential. Copy its value privately to the synced console's `ANF_UPDATER_KEY`. |
| `ANF_UPDATER_KEY` | Generated on updater, empty on synced console | **Secret.** Authenticates deployment requests. Match both sides. Use 43–128 random letters, digits, underscores or hyphens. Keep separate from the sync secret. |
| `ANF_COOLIFY_ORIGIN` | Required on updater | Coolify dashboard HTTPS origin, e.g. `https://coolify.example.org`. The controller adds the API path. |
| `ANF_COOLIFY_APP_UUID` | Required on updater | UUID of the synced application being updated. Use the target application's identifier, distinct from the updater's own UUID. |
| `ANF_COOLIFY_TOKEN` | Required on updater | **Secret.** Dedicated Coolify API bearer token with read, write and deploy access to the target. Keep it exclusively on the independent updater. |
| `SOURCE_COMMIT` | Deployment metadata | Full 40-character lowercase Git commit ID used for release identity and paired update verification. Both services must report the correct build. |

## Gateway storage and synchronization

Use [console sync](SYNC.md) to publish from one console or [standalone mode](GATEWAY.md) for a separately reviewed service module.

| Variable | Default or source | What it controls |
| --- | --- | --- |
| `ANF_DATABASE_PROVIDER` | `sqlite` standalone, `postgresql` fixed in synced Compose | Gateway storage engine. PostgreSQL is required for synchronization, autoscaling and Cloud Run. The console's own workspace remains on SQLite. |
| `DATABASE_URL` | Required with PostgreSQL | **Secret.** Connection string starting with `postgres://` or `postgresql://`. Use the same protected database on both sides of sync. Leave empty with SQLite. |
| `ANF_SQLITE_FILE` | `/data/gateway.db` | Persistent gateway database path for standalone SQLite. Keep the file private and writable by the gateway user. |
| `ANF_DB_POOL_SIZE` | `5` | Maximum PostgreSQL connections per gateway worker, 1–100. Budget across replicas and leave capacity for the console and other clients. |
| `ANF_SYNC` | Unset standalone, `console` in synced Compose | Selects the console as policy publisher. Use the same mode and PostgreSQL provider on both services. |
| `SERVICE_PASSWORD_64_ANFSYNC` | Coolify generated in synced Compose | **Secret.** One shared random value mapped into both services. Preserve it on redeploy. |
| `ANF_SYNC_KEY` | Required for sync | **Secret.** Protects synchronized policy and grants. Use the same 43–128 random letters, digits, underscores or hyphens on both sides. Different values prevent gateways reading the snapshot. |
| `ANF_HOST_MODULE` | Standalone Compose uses `/app/scripts/gateway/example.mjs` | Absolute path inside the runtime to a trusted service module. The example is synthetic. Direct standalone launches require an explicit path. |
| `ANF_APPROVED_DIGEST` | Required for standalone serving | Reviewed policy digest, 64 lowercase hex characters. Generate with the [gateway digest command](GATEWAY.md) and review again after policy changes. A mismatch prevents service startup. |
| `ANF_BIND` | `127.0.0.1` directly, `0.0.0.0` in gateway containers | Loopback or all interfaces. Protect externally reachable listeners with a trusted HTTPS ingress. |
| `PORT` | `8080` | Direct gateway or host listener, 1–65535. Container probes and routing expect 8080. This setting does not change the console browser URL. |

## Gateway scaling and limits

These knobs apply to the separate gateway. Local scaling changes worker count in one container. Cloud Run scales containers. A higher ceiling cannot guarantee throughput. Check database capacity, upstream quotas and latency under load.

| Variable | Default | Meaning and accepted values |
| --- | --- | --- |
| `ANF_AUTOSCALING` | `false` standalone, `true` synced Compose | Enables dynamic scaling with PostgreSQL. Keep both replica bounds at 1 when disabled. |
| `ANF_SCALER` | `local` | Local worker supervisor. The Cloud Run generator sets `cloud-run` to let the platform manage replicas. |
| `ANF_MIN_REPLICAS` | `1` | Minimum workers or instances. Local minimum 1. Cloud Run can use 0 when scaling is enabled, with cold starts. Must not exceed the maximum. |
| `ANF_MAX_REPLICAS` | Blank selects 5 with scaling, 1 otherwise | Maximum workers or instances. Local range 1–64, Cloud Run 1–1000 subject to platform quotas. |
| `ANF_SCALE_DOWN_SECONDS` | `60` | Local quiet period in seconds before removing a worker, 5–86400. Cloud Run manages its own scale-down timing. |
| `ANF_MAX_CONCURRENT` | `24` | Maximum active operations per worker and Cloud Run container concurrency, 1–1000. |
| `ANF_READS_PER_TENANT_PER_MINUTE` | `600` | Combined read budget for one tenant. |
| `ANF_READS_PER_AGENT_PER_MINUTE` | `90` | Read budget for one agent in the tenant. |
| `ANF_READS_PER_USER_PER_MINUTE` | `60` | Read budget for a user when a user identity is present. |
| `ANF_WRITES_PER_TENANT_PER_MINUTE` | `1` | Combined write budget for a standalone tenant. |
| `ANF_WRITES_PER_AGENT_PER_MINUTE` | `1` | Standalone write budget for each agent in the tenant. |
| `ANF_WRITES_PER_USER_PER_MINUTE` | `1` | Standalone write budget for a user when identified. |

All six per-minute limits accept integers from 1 to 1,000,000. All applicable limits must pass. Increasing a limit never grants permission. Synced Compose exposes read limits only. Discovery has separate fixed limits.

## Cloud Run service generator

These are inputs to `scripts/gateway/cloud-run.mjs`. The generator emits a service definition with internal ingress. See [Cloud Run deployment](GATEWAY.md#scale-across-machines).

| Variable | Default or requirement | Purpose |
| --- | --- | --- |
| `ANF_SERVICE_NAME` | `anf-gateway` | Cloud Run service name. Choose a distinct name for each deployment. |
| `ANF_IMAGE` | Required | Immutable image reference ending in `@sha256:` followed by 64 lowercase hex characters. |
| `ANF_SERVICE_ACCOUNT` | Required | Runtime service account email. Grant access only to the resources and secrets it needs. |
| `ANF_DB_SECRET` | Required | Secret Manager name whose latest version provides `DATABASE_URL`. Supply the name here, keeping the database password in Secret Manager. |
| `ANF_SYNC_SECRET` | Required in sync mode | Secret Manager name whose latest version provides `ANF_SYNC_KEY`. Match the console's sync value. |

## Local operation, recovery and build metadata

| Variable | Source | Purpose |
| --- | --- | --- |
| `ANF_HOME` | Local launcher, defaults to `~/.anf/community` | Private workspace directory. Changing it can open a different workspace. |
| `DATA_DIR` | Console launcher, `/data` | Workspace mount for the hosted console. The Coolify launcher sets it after checking mounts. |
| `LOCAL_PROXY` | Coolify launcher sets `1` | Activates protected-owner mode and hosted snapshot paths. Leave under launcher control. |
| `ANF_SLOT` | Boot process | Internal JSON describing the running release and rollback state. Leave unset manually. |
| `NODE_ENV` | Dockerfile sets `production` | Enables stricter runtime checks and disables local-only examples. |
| `NODE_EXTRA_CA_CERTS` | Optional Docker build secret | When the `npm_ca` build secret is provided, the build uses its file path to trust an additional CA during npm installation. |
| `REVISION` | Optional, fallback `local` | Boot release stamp and console health build label. Source commit takes priority for the console version display. |
| `ANF_REVISION` | Optional, unset | A 40-character lowercase commit ID adds the hybrid API revision header to its live health response. |
| `NEW_OWNER_DIGEST` | Required for offline restoration | **Sensitive.** Fresh recovery owner key's SHA-256 digest in lowercase hex. Use an isolated host and a new destination directory. |
| `ANF_EVIDENCE_FINGERPRINT` | Supply for signed recovery | Independently retained signing fingerprint used to verify backup evidence. Follow [recovery instructions](OPERATIONS.md). |

## Examples, integration tests and release jobs

These do not belong in a normal Coolify deployment.

| Variable | Consumer and effect |
| --- | --- |
| `GATEWAY` | Shell example in the sync guide. Set to the public gateway origin for client requests. |
| `ANF_GATEWAY_TOKEN` | **Secret.** Local ContextForge MCP example's bearer token. The integration harness creates a temporary value. |
| `SNAPSHOT` | Archive example's local path to an encrypted snapshot. |
| `ARCHIVE_DIRECTORY` | Private destination directory for the archive command. |
| `EXPECTED_SHA256` | Independently retained checksum for the snapshot. |
| `TRUSTED_FINGERPRINT` | Trusted evidence signing fingerprint passed to the offline evidence verifier. |
| `CHECK_SAMPLE` | Set `1` to run the optional live sample test. Default skips the external call. |
| `ANF_TEST_POSTGRES_URL` | **Secret.** Disposable PostgreSQL connection string for integration tests. Never point tests at a production database. |
| `TEST_COUNT` | Gateway test harness path for counting fixture calls. |
| `TEST_KEY` | **Secret.** Temporary owner key generated by the isolated importer browser test. |
| `GITHUB_SHA` | GitHub Actions commit ID used in the release report and release target. Local report fallback is `local`. |
| `GITHUB_REPOSITORY` | GitHub Actions owner and repository name for release publication. |
| `GH_TOKEN` | **Secret.** GitHub Actions job token used by the GitHub CLI release step. |

## Deployment and team controls

| Variable | Default | Purpose |
| --- | --- | --- |
| ANF_ENVIRONMENT | test | Labels readiness exports. Only the exact value production marks a production candidate. Keep evaluation deployments on test. |
| ANF_CARD_LANGUAGE | empty | Default card language tag, e.g. fr-CA. Blank follows the host. A published card override takes priority. |
| ANF_CARD_TRANSLATE_URL | empty | Trusted LibreTranslate-compatible HTTPS /translate endpoint for English UI copy. Enabling this sends labels, including custom text from drafts in preview. See [language and visibility](CHATGPT.md#language-and-visibility). |
| ANF_CARD_TRANSLATE_KEY | empty | Optional server-side key for this translator only. |
| ANF_CARD_TEAM | empty | Per-organization card viewer and draft editor digests. See [provider pilot](PROVIDER-PILOT.md). |
| ANF_SESSION_KEY | empty | Optional 32 random bytes as 64 lowercase hex characters. Store separately per deployment. See [OAuth continuity](MCP.md#optional-session-continuity). |
| ANF_READ_CAPACITY | 1 | Read and aggregate rate multiplier, 1 to 10. Benchmark before raising. |
| ANF_BACKUP_S3_* | disabled | Private S3 copy settings. See [recovery](OPERATIONS.md#offsite-recovery). |
| ANF_ALERT_* | console only | Alert destination and thresholds. See [routing](OPERATIONS.md#incident-routing). |

Keep session, recovery and storage secrets separate. Never send them through a support conversation or build argument.

### Self-hosted card translation

Use `docker-compose.translate.yaml` in place of `docker-compose.yaml` for an opt-in private LibreTranslate worker. Keep the same project and console volumes when switching. Only the console needs a domain. Leave the translator without a domain or published ports. ANF permits HTTP only for the exact Compose peer `http://anf-translator:5000/translate` resolving to a private IPv4 address. All other endpoints retain the public HTTPS policy. No external API key is sent to this worker.

The worker is limited to 2 CPUs and 3 GiB. The translator refreshes the full upstream catalog on each container start with `LT_UPDATE_MODELS=true` and no language filter. The old `ANF_TRANSLATE_MODELS` list is no longer used. Allow space for downloads and extracted models on the persistent volume. A first installation requires outbound internet access and can take several minutes. On subsequent starts the installer checks for missing and updated models. Check the worker log for the loaded count and any failed downloads. The two workers load models on demand and recycle after a response when peak memory reaches 1 GiB each. Check translated controls in Card Studio after installation. A running container alone does not prove the language packs are ready. Unavailable translations fall back to source labels. Switching back to the original Compose file leaves card records intact.
