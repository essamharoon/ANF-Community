# ANF staging operations

The console and its embedded agent API run on one Coolify server with local SQLite. This guide covers `console.anf.eh4.me`. The independently deployed standalone gateway at `anf.eh4.me` has separate configuration. Only the approved staging workspace is in scope. Ticket issuance, payments and real fan accounts remain out of scope.

## Protect the owner account

1. Sign in to [Settings](https://console.anf.eh4.me/#settings) with your current key. If you still use the bootstrap key, rotate it and store its replacement in your password manager.
2. Choose **Set up MFA**. Confirm your key and add the setup secret to a trusted authenticator using manual, time-based setup. Use SHA-1, six digits and a 30-second period. The pending setup expires after ten minutes.
3. Enter the current code and save all eight single-use recovery codes securely. The setup and recovery values are never sent to an external QR service. Enrollment is effective only after successful verification.
4. Check sign-in using a second session with a fresh code. Previously accepted codes are consumed. A recovery code also requires the current owner key. **Settings → Sign out other sessions** closes all other sessions. If a phone is lost, use a recovery code to sign in. If both the authenticator and recovery codes are lost, use verified offline recovery. Keep the server clock synchronized.
5. On suspected exposure, rotate the owner key, revoke affected agents and review the audit log. Rotation closes all sessions and issues a new session to the requesting browser. Enrollment and disabling the authenticator likewise invalidate previous sessions. Sessions expire after 30 idle minutes or eight hours. Up to eight sessions are retained.

The single staging owner must enroll personally. The managed server requires MFA and fresh proof for publishing reads, creating agent keys, adding trusted API origins, connecting external workflows and configuring an issuer. Revocation and unpublishing remain available. Pausing Revel and removing published scopes clear the affected agent grants. Re-enabling those operations requires new grants. The service cannot enforce organization-wide MFA or separation of duties. The encrypted authenticator seed is protected by the random owner credential. Do not replace this key with a human-chosen password.

### Pair or replace an authenticator

In **Settings → Owner security**, use **Copy setup URL for 1Password** during pairing. Edit your login item, add a **One-Time Password** field and paste the entire private URL there. Keep the website and password fields unchanged. Confirm a new six-digit code in ANF, save the eight recovery codes separately and clear the clipboard.

**Replace authenticator** keeps the old factor active until the new one is verified. **Disable MFA** requires the owner key, a fresh authenticator or recovery code and explicit confirmation on hosted installations. It removes all old recovery codes and closes other sessions. Anyone with the key can sign in while MFA is disabled. Select **Set up MFA** again immediately. Managed publishing, new agent grants and paired updates require MFA. Existing agent keys stay active.

## Readiness and failure response

| Check | Expected result | Action on failure |
| --- | --- | --- |
| `GET /health/live` | HTTP 200 and expected revision | Check startup, mounts and dependency access. Keep operational data intact. |
| `GET /health/ready` | HTTP 200 with `ok` and `backupVerified` both true | Check the owner health panel and recent audit entries. Do not promote an unhealthy release. |
| Revel monitor | 51 results from the published match search | Check API availability, the proxy, certificate, series scope, quota and expected roster. Do not widen permissions to get a green check. |
| Anonymous admin and discovery requests | HTTP 401 | Close ingress and investigate if access is granted. |
| Snapshot age | Last successful copy within 26 hours | Check both snapshot and key mounts, local free space and snapshot verification errors. |

Readiness checks writable storage and samples the enabled match list approximately every three minutes using a dedicated read-only principal. A failed or stale probe makes readiness return 503. While Revel search is intentionally unpublished the probe is idle. This check does not cover other connectors, checkout, or every downstream operation. Managed readiness also requires a verified local backup and a healthy audit chain. The additional backup flag reports snapshot status. The Readiness page aggregates 15 minutes of HTTP status counts and slow responses in memory. Counters reset after restart. Route these signals to your own monitoring and escalation system before production. Do not use a dependency outage as a reason to restart the container continuously.

Ingress must strip untrusted forwarding headers and append the actual peer address. Only the local proxy deployment trusts the rightmost address. The console limits requests before parsing bodies and checks the owner cookie first for imports. Use upstream WAF and shared rate controls before opening ingress beyond staging. The SDK remote client requires JSON and bounds decoded responses at 4 MiB. Agents should honor Retry-After and avoid retrying ambiguous writes.

## External destination policy

Managed proxy deployments use an owner-approved list of exact HTTPS origins. On first upgrade, the console seeds this list from existing published connectors and saved external workflows. Review the entries under **Modules → Security**. Newly imported drafts do not confer trust. Select **Remove approval** next to the exact origin and confirm with the owner key and a fresh second factor. This blocks subsequent calls across applications and keeps the saved drafts. Also revoke affected credentials and grants before reauthorizing a previously blocked origin. An already delivered external request cannot be recalled.

For a deployment-controlled list, set `ANF_ALLOWED_ORIGINS` on the server to comma-separated origins such as `https://api.example.org,https://orders.example.org`. The fixed list disables owner changes. An empty string blocks all external application connectors. The separately pinned optional Revel catalog and internal simulation are independent. The local developer launcher defaults to public HTTPS with existing DNS and network safeguards. Do not expose that launcher to the network.

## Recovery drill

The service uses the SQLite online backup API approximately every 24 hours. On upgrade it establishes a new signed snapshot baseline. The managed runtime verifies the latest ciphertext checksum, key, SQLite integrity and audit checkpoint on startup, on file changes and approximately every 15 minutes. Missing, expired or invalid recovery material removes readiness and blocks external workflow submissions. Liveness remains separate. Verify manually under Readiness. A failed verification never authorizes retrying a write. An unresolved submission also blocks another submission to the same API base and operation path until reconciled. A new snapshot must decrypt and pass the database check before it replaces an older copy. The server retains seven encrypted admin snapshots on `anf-console-backups`. The AES-256-GCM key resides on `anf-console-keys`. These are separate local volumes on one machine. They cannot recover a lost host. The npm cache is disposable. Preserve the database and the two recovery volumes during maintenance.

For off-host protection, store encrypted snapshots and key escrow separately in approved locations with restricted access. No external destination is configured. The CI drill transfers an encrypted synthetic fixture between two runners with a reproducible, test-only key. Live key escrow and the recovery time for your data need separate verification.

Use a separate trusted worker with read-only access to snapshots. Copy a completed file using its checksum from Readiness into a private, pre-mounted archive directory on a separate system. The destination must support hard links. The exporter verifies ciphertext and refuses to overwrite a file. It needs no key. Schedule retention, replication and monitoring independently.

```sh
node console/archive.mjs "$SNAPSHOT" "$ARCHIVE_DIRECTORY" "$EXPECTED_SHA256"
```

Retain the expected checksum and the Security page signing fingerprint independently. Compare the retrieved file against that retained checksum before offline restoration. Set `ANF_EVIDENCE_FINGERPRINT` to the trusted fingerprint for a signed backup. A mismatch must stop recovery. Legacy snapshots without sealed history cannot provide this assurance. Temporary recovery files need private working space for the database. The pinned service uses 256 MiB of temporary storage, including application files. Monitor database growth and provision a larger private work area before it reaches this limit.

Use the exact reviewed code and Node 24 on an isolated host. Do not run recovery into an existing directory. Generate a fresh random 32-byte base64url key in an approved password manager. Supply only its lowercase SHA-256 hex digest in `NEW_OWNER_DIGEST` through a protected environment. Run the following with local paths substituted.

```sh
node console/recovery.mjs /private/anf-<timestamp>.enc /secure/backup.key /private/new-workspace
```

The command verifies authenticity and SQLite integrity, resets owner access to the supplied digest, removes old MFA and sessions, revokes agents, unpublishes connectors and Revel grants, and expires pending approvals. Drafts, audit records and presentation settings remain available. A new quota database is created when the recovered service starts. Keep the recovered service private. Use the same new digest for the new deployment bootstrap. Re-enroll the owner, review recent revocations and published plans against the audit history, reconnect the verified upstream, explicitly approve each read and issue fresh keys before returning traffic. Check a synthetic search, a denied operation and revocation.

## Release and rollback

For synced deployments, follow the [Coolify updater guide](UPDATES.md).

The deployment workflow gates Coolify access on the SDK checks, security and restoration tests, runtime dependency audit, local Docker restart and Chrome workflows. The build creates a CycloneDX runtime inventory. The base image is pinned by digest. The container root is read-only. Startup installs locked dependencies using a persistent cache and no lifecycle scripts, then serves as uid 1000. This still requires registry access on a cold start. A fully prebuilt image is a remaining release improvement.

If rollout fails, stop promotion. Preserve the volumes and audit evidence. Revert only to a reviewed build that enforces the current MFA and revocation state. Never downgrade an enrolled workspace to a pre-MFA image. For recovery from corrupt storage, restore offline as described above. Automated tests use disposable data. The HTTP burst test exercises rate controls and is not a capacity target for live traffic.

## Production release gates still open

Validate live MFA enrollment and require enforced organizational identity and role separation, trusted ingress, independent audit export and alerts, an off-host recovery drill, measured recovery objectives, high availability with shared atomic state, representative peak load testing and independent security review. No production approval is implied.

## Managed console deployment options

Copy the relevant entries from [the environment template](../.env.example) into the console environment or a private Compose .env file. Restart the console after changes. Keep credentials out of source control, screenshots and chat. The standalone SDK and gateway do not run this monitoring loop.

### Offsite recovery

A second copy protects against losing every volume on the console host. Leave ANF_BACKUP_S3_BUCKET empty during local tests. To enable replication, configure the six ANF_BACKUP_S3_* values. Use a dedicated private bucket, region, HTTPS endpoint origin without a trailing slash, workspace-specific prefix and scoped access key pair. Allow path-style signed GET and PUT, conditional creation and overwriting the small privacy-probe.enc object. Configure retention and versioning at the storage provider. ANF never deletes remote copies.

Before copying each verified local snapshot, the console requires an anonymous GET of a harmless probe to return 403. This check cannot rule out every object-specific policy. Review bucket policies independently. The console copies encrypted data under PREFIX/SHA256.enc and downloads it to verify the checksum, decryption, SQLite integrity and signed audit. It rechecks every six hours and retries failures after five minutes. The snapshot schedule remains daily. Remote failures appear in Settings without taking down local service.

Escrow /vault/backup.key in a separate recovery vault. Independently record the SHA-256 and audit fingerprint shown in Settings for each recovery point. Losing the key makes recovery impossible. Keep the recovery environment disconnected from provider traffic. Using a clean machine with the same ANF build, supply the S3 settings and a fresh ADMIN_DIGEST through secure environment injection. Run the following with a destination directory that does not yet exist.

```sh
node scripts/offsite-restore.mjs /secure/backup.key /recovery/new-data "$SNAPSHOT_SHA256" "$AUDIT_FINGERPRINT"
```

Follow the offline recovery steps above, including new access credentials, MFA, integration review and reconciliation. This covers the console database only. Back up any separate gateway database independently. Run a restore drill on another host and record elapsed time and lost updates before approving production.

### Incident routing

Settings → Incident alerts controls event types and rolling 15-minute thresholds. Use defaults restores the deployment values. Checks run about once a minute. With no ANF_ALERT_WEBHOOK_URL, incidents stay in the console. For delivery set a dedicated public HTTPS webhook on port 443 and ANF_ALERT_FORMAT to json, slack or discord. JSON includes origin, status, incidents and at (Unix milliseconds). Send test requests a TEST notification. Check receipt with the responder. OPEN and RECOVERED events are queued with five-minute retries and a 30-event limit. A successful HTTP response only proves endpoint acceptance. Set up independent monitoring of /health/ready from outside the host to detect a stopped process or host failure.

### Reproduce the load drill

Run on Node 24 with dependencies installed. The script creates a disposable loopback console, 32 simulated client IPs, eight agents and a provider with a 40 ms delay. The first two phases mix 80% discovery metadata and 20% scoped reads. The final five seconds use scoped reads only.

```sh
node scripts/traffic-drill.mjs 25 100 120
ANF_READ_CAPACITY=10 node scripts/traffic-drill.mjs 100 250 60
```

One local run at default limits served 3,000 steady requests (p95 47 ms) and 500 mixed burst requests. The final read burst had 382 successes and 118 rate limits. At multiplier 10 all 6,000 steady requests and both 1,250-request bursts succeeded (phase p95 44.5, 43.9 and 45.4 ms). Fixed minute boundaries affect results. ANF_READ_CAPACITY accepts integers 1–10 and scales the aggregate non-health HTTP ceiling and tenant and agent read quotas. Per-IP, login, per-user and write quotas remain unchanged. Keep the default of 1 until the ingress, database and real upstream limits are measured. These runs exclude external network latency, payment and live provider traffic.

## Independent outage monitor

Run `node scripts/watch-ready.mjs https://console.example.org` under supervision on another host with a dedicated ANF_ALERT_WEBHOOK_URL and ANF_ALERT_FORMAT. It probes readiness and local snapshot verification about every minute. Two consecutive failures trigger OPEN. The next successful probe after notification triggers RECOVERED. Notifications retry on the next poll. Monitor state is in memory. Monitor its own uptime separately. No external monitor is provisioned automatically.

The readiness report now requires a current remotely verified copy matching the local checksum and a successful test on the configured channel within 30 days. Keep runtime, audit, local and remote backup, uncertain submission and server error notifications enabled. Delivery failure invalidates the test. A response from a webhook does not establish that a human received the page. Verify receipt and recovery independently.
