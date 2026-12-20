# Install the ANF Community console on Coolify

Choose this path for a new, single-instance evaluation console with a browser sign-in. The Dockerfile runs the console and its embedded API. It does not install a ChatGPT app or enable purchases. The five-minute local demo uses a different launcher.

## New install with Docker Compose

1. In Coolify choose **Public Repository** and check `https://github.com/essamharoon/ANF-Community.git`. Use `main`, **Docker Compose**, base directory `/` and Compose location `/docker-compose.yaml`. Select Compose manually if Smart Scan suggests Dockerfile. The file creates three persistent volumes and uses the Dockerfile's readiness check. Keep one replica. Avoid overlapping deployments.
2. Check **Public access**. Current Coolify Compose parsers use `SERVICE_FQDN_CONSOLE_8080` to suggest a unique domain routed to the console. Keep the generated address or edit it to use your own hostname. **Use HTTPS before deploying.** If the suggestion starts with `http://`, change it to `https://` and confirm DNS points to your Coolify proxy and a certificate can be issued. Leave host port mappings empty.
3. Save and **Deploy**. Leave **Environment Variables** alone. The default Compose recipe needs no manual variables. It initializes a workspace only when all three mounted directories are empty. It starts with no connected application.
4. Open **ANF Community → Terminal**, select the **console** container and connect to a private shell. Run

```sh
anf-key
```

5. Save the 64-character **Console access key** in your password manager **before signing in**. Open the HTTPS domain, paste the key, leave the authenticator field blank on first login and sign in. Enroll an authenticator in **Settings** and store the recovery codes privately. [Verify the deployment](#verify-the-deployment).

### Where is the console access key?

ANF creates a random, unique key on the server. Only trusted administrators should have terminal or volume access. The key is absent from application logs and Coolify environment variables. Use an interactive terminal without recording or screen sharing. Close it after saving the key. From the Docker host you can also use `docker exec -it <console-container> anf-key` with the actual container name.

You can repeat the command until the first successful sign-in. That sign-in deletes ANF's readable copy from the vault. **Your saved key continues to work** until you rotate it under **Settings**. The command cannot recover a lost key after sign-in. Protect backups and the three volumes. Never delete them to reset a password.

### Existing installations

- **Previous manual setup with a working workspace** — use `/docker-compose.manual.yaml` in the same project with the original volumes, digest and settings. Keep initialization disabled. The new launcher refuses to replace an existing workspace's credentials. The manual file preserves the previous optional demo configuration.
- **New or never initialized** — use `/docker-compose.yaml`. Previously saved empty fields may remain visible in Coolify. The default recipe does not reference them. If any volume already contains data, check it before proceeding.
- **Redeploying an automatic installation** — keep the same project and all three original volumes. A completely new set of empty volumes creates a separate workspace with a new key. Check the mounts first if you see a fresh workspace unexpectedly.

### Existing Coolify resource or missing domain

Save pending edits and click **Reload Compose** on the resource tracking `main`. Check **Public access** again. Coolify can preserve an existing domain or an explicitly empty entry. If it remains blank, choose **Add Domain** for `console` and enter a unique hostname, for example `https://console.example.org:8080`. If there is a separate internal port field, put `8080` there instead. Open `https://console.example.org` in your browser.

ANF reads the single HTTPS address from Coolify's `COOLIFY_URL`. Redeploy after changing domains. If your Coolify version does not inject this URL, add `ANF_CONSOLE_ORIGIN: https://console.example.org` under the console service's `environment` in your own Compose file using the actual browser origin. This override takes priority. Never regenerate the owner key or reinitialize storage for a domain change.

## Manual Dockerfile setup

1. Choose **Public Repository**, enter `https://github.com/essamharoon/ANF-Community.git` and click **Check Repository**. Leave the default branch at `main`, even if the field is locked. Coolify can detect the root `Dockerfile` there. If you previously scanned the repository, click **Scan Again**. Confirm **Dockerfile** as the build pack, base directory `/` and file `/Dockerfile`. Leave build and start commands empty. The RC4 tag predates this Dockerfile.
2. Set **Ports Exposes** to `8080`. Use a dedicated HTTPS hostname pointing at the Coolify server. Give it to only one resource. If another app already has that hostname, test on a separate hostname first. Keep host port mappings empty.
3. Use one replica and stop the previous instance before starting a replacement. Never overlap two writers on the same database. Add three persistent Docker volumes with unique names for this installation. Mount one each at `/data`, `/vault` and `/snapshots`. Empty named volumes inherit the image's directory ownership. For bind mounts use private writable directories owned by UID 1000. Never reuse another installation's storage.
4. In a private terminal with Node.js installed, generate a random key and its digest. Save the key in your password manager. Only the digest goes into Coolify. Do not share the output.

```sh
node -e "const c=require('node:crypto'),k=c.randomBytes(32).toString('hex');console.log('Owner key',k);console.log('ADMIN_DIGEST',c.createHash('sha256').update(k).digest('hex'))"
```

### Manual installation variables

Set these in Coolify as runtime variables. Keep them out of the build environment.

| Variable | Value |
| --- | --- |
| `ANF_CONSOLE_ORIGIN` | Exact HTTPS origin, for example `https://console.example.org`, without a trailing slash |
| `ADMIN_DIGEST` | The 64-character lowercase digest above. Mark it as a secret. |
| `ANF_INITIALIZE` | `1` only for the first launch with three empty volumes |
| `ANF_REVEL` | Optional. Set to `1` for the Revel demonstration adapter. It uses the Coolify proxy network alias `coolify-proxy` to reach the demonstration API. Use the same setting on redeploy. |

## Verify the deployment

Deploy. Check the application runtime logs for `Console ready` and `Snapshot verified`. Visit `/health/live` and `/health/ready` on your chosen domain. Expect HTTP 200, service `anf-console` on the first route and `backupVerified: true` on the second. Use the internal HTTP port 8080 and path `/health/ready` for the health check.

Sign in at the domain root using the **owner key**. Enroll an authenticator under **Settings**, store the recovery codes privately, and keep the same volumes on redeploy. For manual installations only, disable `ANF_INITIALIZE` after setup. Verify sign-in again. If the workspace is missing, stop and check the mounts before doing anything else. Never reinitialize to fix a missing volume. Local encrypted snapshots still need independent off-host backup and recovery testing.

For the optional manual demo, open **Applications → Connect Revel**. Review the imported matches before publishing any capabilities. Keep credentials and permission grants private.

## Troubleshooting a successful build followed by HTTP 503

A recorded installation on 20 December 2026 selected the standalone gateway repository. Its Dockerfile started `node scripts/host.mjs`, the standalone gateway. The rollout finished, but the root and both health routes returned HTTP 503. The deployment transcript did not include an application exception.

| What you see | What to do |
| --- | --- |
| `Choose one HTTPS domain` or `Set ANF_CONSOLE_ORIGIN` followed by an unhealthy container and rollback | The image built successfully. Check Public access for one HTTPS domain and verify the three mounts. See the override above if Coolify omits the URL. The image uses Node for health checks, so a generic curl/wget warning can be ignored for this error. |
| Smart Scan shows “No Dockerfile or Compose file found” | Check that the repository is ANF-Community on `main` and the base directory is `/`. Refresh the repository scan. If it still suggests Railpack, choose **Dockerfile** manually and specify `/Dockerfile`. |
| `No such container` immediately after `docker rm -f` | If the helper then starts and the build continues, this was cleanup of an absent helper. Look for the first subsequent failure. |
| Kernel memory swappiness warning | This alone does not establish a startup failure. Check the runtime logs and health status. |
| `New container started` or `Rolling update completed`, followed by 503 | Open the application's **Logs** tab. Check the first startup exception, restart count, exposed port, domain routing and health check. Deployment logs alone cannot prove readiness. |
| `Configure reviewed host module and policy pin` | You launched the gateway. It requires a mounted absolute `ANF_HOST_MODULE` and matching `ANF_APPROVED_DIGEST`. For the console select the Community repository above. Do not invent a policy digest or substitute the owner digest. |
| Interactive terminal required, or only localhost responds | Remove any `npm run community` override. The Dockerfile starts `node scripts/coolify.mjs` on port 8080. |
| Permission denied or incomplete workspace | Check all three persistent volumes, ownership and prior backups. Preserve existing data. |
| Sign-in returns 403 | Match `ANF_CONSOLE_ORIGIN` to the browser origin, including the scheme. The proxy must preserve that origin. |
