# Check releases and update ANF on Coolify

[Environment variable reference](ENVIRONMENT.md) covers defaults, required values, generated secrets and which deployment uses each setting.

Click the version badge or open **Settings → Updates**. The sidebar shows the installed version and a notice when a newer release is available. The build ID distinguishes different commits with the same version. Use **Check for updates** to refresh the result. The console shares checks for one minute.

## Release checks

The console checks the [public GitHub Releases feed](https://github.com/essamharoon/ANF-Community/releases) on startup and at the configured interval. Requests contain no owner key, workspace data or Coolify credentials. GitHub can see the server's IP. A failed check shows GitHub as unavailable and does not block ANF startup. Automatic installation is disabled. Every update needs owner confirmation.

| Runtime variable | Default | Effect |
| --- | --- | --- |
| `ANF_UPDATE_CHECK` | `true` | Set to `false` for manual checks only |
| `ANF_UPDATE_INTERVAL` | `24h` | Whole hours from `1h` to `168h` |
| `ANF_UPDATE_CHANNEL` | `stable` | Use `preview` to include release candidates |

ANF selects the highest eligible version among the 100 most recent published releases. Stable accepts tags like `v1.2.0`. Preview also accepts `v1.2.0-rc.3`. A new commit on main does not trigger an update notification. When only release candidates exist, stable shows **No matching release**. Read the release notes before deploying.

## One-time setup for paired deployments

Use one [synced Compose application](SYNC.md) for the console and gateway. The separate updater stays running if that application stops. It only manages one application. The default SQLite installation can check GitHub and switch [bundled builds](INTEROPERABILITY.md#console-releases) locally. Standalone gateways have their own lifecycle.

1. Deploy a build that includes this feature to the existing synced application first. Keep the same resource, storage, origins and secrets. Back up the volumes and PostgreSQL independently. Verify one console writer. Disable competing auto-deploys, branch webhooks and preview deployments.
2. Use the public repository `https://github.com/essamharoon/ANF-Community.git` on `main` with Docker Compose at `/docker-compose.synced.yaml`. Verify both HTTPS `/health/ready` responses report the same version and 40-character commit from Coolify's runtime `SOURCE_COMMIT`. Avoid manually overriding this value. A missing or differing commit prevents paired updates.
3. Create an independent Coolify application from the same repository with base directory `/` and [`/docker-compose.updater.yaml`](../docker-compose.updater.yaml). Pin a reviewed updater build, disable auto-deploy and run one instance with its persistent `/data` volume. Restrict its HTTPS route to the console, targeting port 8080. The updater needs outbound access to GitHub, Coolify and both readiness URLs.
4. Set the following runtime variables on the **updater only**. Use exact HTTPS origins with no path or trailing slash.

| Variable | Value |
| --- | --- |
| `ANF_COOLIFY_ORIGIN` | Coolify dashboard origin, for example `https://coolify.example.org` |
| `ANF_COOLIFY_APP_UUID` | UUID of the synced application, distinct from the updater UUID |
| `ANF_COOLIFY_TOKEN` | Dedicated Coolify API bearer token with application read, write and deploy permissions |
| `ANF_CONSOLE_ORIGIN` | Console origin, for example `https://console.example.org` |
| `ANF_GATEWAY_ORIGIN` | Gateway origin, for example `https://agents.example.org` |
| `ANF_UPDATE_CHANNEL` | Same channel as the console |

5. Deploy the updater. In its Coolify environment variables, copy the generated `SERVICE_PASSWORD_64_ANFUPDATER` value. In the **synced application**, set `ANF_UPDATER_KEY` to that secret and `ANF_UPDATER_ORIGIN` to the updater's HTTPS origin. Redeploy the synced application and verify **Settings → Updates** reports the same build.

Keep the token and shared key out of source control, build arguments and client code. Treat the shared key as a deployment credential. A holder can call the updater directly. Isolate the Coolify team and network, grant minimal permissions and avoid secret-reading access. Restrict the updater to trusted administrators. Use a staging application to validate your Coolify version before enabling production use.

## Update and rollback

1. Check the displayed versions and release notes. Schedule an interruption. Verify the release supports your current database schemas and that reverting code is safe.
2. Select **Update both**, enter your owner key and a fresh MFA or recovery code, then confirm. ANF creates and verifies a fresh encrypted console snapshot. This snapshot does not back up PostgreSQL.
3. The updater checks both services, the resource and recent deployment history. It rechecks GitHub, resolves the tag to a commit, and requires the target's `console/channel.json` to match the release version and declare `deploymentProtocol` equal to `1`. Keep this protocol only for backward-compatible deployments. The updater uses Coolify v4 API `PATCH /api/v1/applications/{uuid}` with `git_commit_sha` and `instant_deploy` to pin and deploy the whole stack.
4. Refresh Settings after Coolify finishes. The updater polls every 15 seconds. It checks the latest deployment and both readiness URLs for the intended version and commit. **Roll back to** redeploys the previously observed working commit after fresh approval. The pin remains in Coolify.
5. A failed or cancelled target deployment, or three minutes of mismatched readiness after Coolify reports completion, triggers one automatic attempt to restore the previous commit. The updater persists its progress across restarts. A failed rollback stops for manual intervention.

An unreachable API, external pin change, missing deployment or stuck build can prevent automatic recovery. Check Coolify directly before retrying. If necessary, pin the previous known-good commit in Coolify and redeploy the same application with the same volumes. Verify both readiness endpoints. Rollback changes code only. It cannot undo a migration, booking or data edit.

## Verification

Run `node --test console/deployment.test.mjs console/security.test.mjs` with Node.js 24 after `npm ci`. Set `ANF_TEST_POSTGRES_URL` to a disposable database for `node --test integration/gateway/sync.test.mjs`. The tests simulate GitHub and Coolify responses, exercise a restart and failed readiness, and check fresh MFA, backup creation and credential isolation.
