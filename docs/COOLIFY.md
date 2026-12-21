# Install the ANF Community console on Coolify

**[Connect your published API privately to ChatGPT](MCP.md)** · In **AI agents → Connect to ChatGPT**, copy the console’s `/mcp` URL. Add it as a private OAuth connection, approve the reads on ANF and compare a real call with Playground. No extra environment variables are required.

[Environment variable reference](ENVIRONMENT.md) covers defaults, required values, generated secrets and which deployment uses each setting.

**Updates** · Click the version in the console to check GitHub Releases. [Configure paired Coolify updates and rollback](UPDATES.md) for the synced console and gateway.

**Want to scale agent reads?** Use [automatic console sync](SYNC.md) with `/docker-compose.synced.yaml`. Set the PostgreSQL URL once, confirm separate console and gateway HTTPS domains and manage reads and keys in the console. The [standalone gateway](GATEWAY.md) is for independently managed host code and grants.

Choose this path for a new, single-instance evaluation console with a browser sign-in. The Dockerfile runs the console and its embedded API. It does not install a ChatGPT app or enable purchases. The five-minute local demo uses a different launcher.

## Server requirements for a hosted console

**For a small evaluation, reserve 1 vCPU and 512 MiB RAM for ANF.** This configuration passed 200 authenticated console reads across a restart. The smallest guest to pass the shorter test had 1 vCPU and 256 MiB RAM. The 128 MiB guest did not reach readiness within four minutes. Tests used a 5 GiB virtual disk with swap disabled. The full Coolify host needs additional resources for the OS, Docker, builds and other services.

Keep a single console instance and preserve all three volumes when resizing. Check the available resources after accounting for the operating system, Docker, Coolify, TLS proxy, image builds and other applications. The local development instructions have a different footprint. See [measured results, test method and service limits](SIZING.md).

## New install with Docker Compose

1. In Coolify choose **Public Repository** and check `https://github.com/essamharoon/ANF-Community.git`. Use `main`, **Docker Compose**, base directory `/` and Compose location `/docker-compose.yaml`. Select Compose manually if Smart Scan suggests Dockerfile. The file creates three persistent volumes and uses the Dockerfile's readiness check. Keep one replica. Avoid overlapping deployments.
2. Check **Public access**. Current Coolify Compose parsers use `SERVICE_FQDN_CONSOLE_8080` to suggest a unique domain routed to the console. Keep the generated address or edit it to use your own hostname. **Use HTTPS before deploying.** If the suggestion starts with `http://`, change it to `https://` and confirm DNS points to your Coolify proxy and a certificate can be issued. Leave host port mappings empty.
3. Save and **Deploy**. No manual environment variables are required. ANF initializes a new workspace only when all three mounted directories are empty. Wait for **Healthy**.
4. In the application's **Environment Variables**, find `SERVICE_PASSWORD_64_ANFCONSOLE` in the production variables and click **Copy value**. Use the actual 64-character value. The name `ANF_CONSOLE_ACCESS_KEY` is the container mapping.
5. Save the key privately. Open the HTTPS domain and paste it into **Console access key**. Leave the authenticator field blank on first sign-in. Under **Settings**, enroll an authenticator, store recovery codes and rotate the initial key. Save the replacement in a password manager. [Verify the deployment](#verify-the-deployment).

### Where is the console access key?

Coolify generates `SERVICE_PASSWORD_64_ANFCONSOLE` when it parses the default Compose file. ANF uses it only to create a fresh workspace. Coolify retains the initial value in its configuration and the container environment. Restrict access to both. **Rotation in ANF invalidates the initial key.** The Coolify field still shows the original value and will not show the replacement. Editing or regenerating the variable cannot reset an existing owner's key.

If the variable is missing, locked or unavailable, open **Terminal → console** in Coolify before the first successful sign-in. In a private interactive shell run

```sh
anf-key
```

This displays the initial key from the vault. If Coolify supplied no value at first startup, ANF generated a private random key instead. The terminal command works in both cases until the first successful sign-in, which removes the vault copy. Avoid recording the terminal or sharing screenshots. Never delete the volumes to recover a key.

### Existing installations

- **Already initialized before this update** — use your saved key, or `anf-key` if you have never signed in. Reloading Compose may create a new Coolify variable that does not match your existing key.
- **Previous manual setup with a working workspace** — use `/docker-compose.manual.yaml` in the same project with the original volumes, digest and settings. Keep initialization disabled. The new launcher refuses to replace an existing workspace's credentials. The manual file preserves the previous optional demo configuration.
- **New or never initialized** — use `/docker-compose.yaml`. Previously saved empty fields may remain visible in Coolify. The default recipe does not reference them. If any volume already contains data, check it before proceeding.
- **Redeploying an automatic installation** — keep the same project and all three original volumes. A completely new set of empty volumes creates a separate workspace with a new key. Check the mounts first if you see a fresh workspace unexpectedly.

### Existing Coolify resource or missing domain

Save pending edits and click **Reload Compose** on the resource tracking `main`. Check **Public access** again. Coolify can preserve an existing domain or an explicitly empty entry. If it remains blank, choose **Add Domain** for `console` and enter a unique hostname, for example `https://console.example.org:8080`. If there is a separate internal port field, put `8080` there instead. Open `https://console.example.org` in your browser.

ANF reads the single HTTPS address from Coolify's `COOLIFY_URL`. Redeploy after changing domains. If your Coolify version does not inject this URL, add `ANF_CONSOLE_ORIGIN: https://console.example.org` under the console service's `environment` in your own Compose file using the actual browser origin. This override takes priority. Never regenerate the owner key or reinitialize storage for a domain change.

## Automatic HTTPS routing

**If the website and ANF share a Coolify server, enter the normal website URL.** Leave the proxy setting on `auto`. No API-specific hostnames, static IPs, custom DNS records or demo adapters are required.

Some containers can reach external sites but time out connecting to their own server's public IP. ANF uses the same routing logic for website discovery, OpenAPI retrieval, console-managed API reads, approved workflows and synced gateway reads.

1. Check the destination and resolve its public IPv4 records. ANF rejects private or mixed answers and connects directly to a checked public address.
2. On Coolify, if TCP cannot connect within two seconds, ANF closes the attempt and tries the trusted Docker proxy once. The alias must resolve exclusively to private RFC 1918 IPv4 addresses. Both attempts share the original request deadline. Each new request starts with the public route, so fallback can add about two seconds per request.
3. Keep HTTPS on port 443 and the original hostname for TLS certificate verification, SNI and the HTTP Host header. ANF checks the applicable authorization again before sending. The proxy receives the original path and query.

A DNS rejection, refused connection, TLS failure, HTTP error or timeout after connecting does not trigger another route. ANF never retries a submitted POST. The same permission, response size and redirect rules apply on both routes. Custom network code in a standalone host module remains under the operator's control.

### Optional operator control

| `ANF_COOLIFY_PROXY` | Behavior |
| --- | --- |
| `auto` (default) | Use the standard `coolify-proxy` alias when Coolify provides `COOLIFY_RESOURCE_UUID`, `COOLIFY_URL` or `COOLIFY_FQDN`. Other installations stay direct. |
| `off` | Direct HTTPS only |
| A trusted Docker alias such as `edge-router` | Enable fallback to that single network name. Use a name without a URL, IP address, port or path. |

The default and synced Compose files pass this setting through. Keep the same setting on the console and gateway. Only administrators should control the proxy and membership of its Docker network. The proxy terminates TLS and may receive approved upstream credentials. Keep intended access controls at the origin or proxy if a public CDN normally enforces them, or disable fallback. Never enter the proxy alias as the website or approved API origin.

### If discovery still fails

- **Public DNS lookup failed** — check the website and documentation DNS records from the ANF server. Keep the public hostnames and certificates intact.
- **Direct HTTPS timed out** — check that the proxy shares a Docker network with the console and any synced gateways. Confirm its network alias and its HTTPS route for each public hostname. Do not disable certificate verification.
- **No public description** — try the direct OpenAPI JSON URL or [upload a sanitized file](API-DISCOVERY.md). A draft alone cannot fix connectivity for later API calls.

For an existing installation, redeploy the same application from the updated branch with its volumes intact. Open **API importer**, choose **Back to discovery** if a draft is already selected, enter the website and select **Discover API**. Check the source on the new private draft. Previous drafts retain their old inventory. Keep the API origin approved and [use Test API before publication](API-DISCOVERY.md#test-a-read-before-publication). After reviewing and approving a public read, verify it in **Playground**.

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
| `ANF_REVEL` | Optional. Set to `1` for the Revel demonstration adapter. It uses the same automatic HTTPS routing as other connectors. Use the same setting on redeploy. |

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
