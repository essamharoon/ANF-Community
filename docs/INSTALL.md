# Install ANF Community and connect your first app

**[Connect your published API privately to ChatGPT](MCP.md)** · In **AI agents → Connect to ChatGPT**, copy the console’s `/mcp` URL. Add it as a private OAuth connection, approve the reads on ANF and compare a real call with Playground. No extra environment variables are required.

[Environment variable reference](ENVIRONMENT.md) covers defaults, required values, generated secrets and which deployment uses each setting.

**Updates** · Click the version in the console to check GitHub Releases. [Configure paired Coolify updates and rollback](UPDATES.md) for the synced console and gateway.

**Want to scale agent reads?** Use [automatic console sync](SYNC.md) with `/docker-compose.synced.yaml`. Set the PostgreSQL URL once, confirm separate console and gateway HTTPS domains and manage reads and keys in the console. The [standalone gateway](GATEWAY.md) is for independently managed host code and grants.

**Deploying on Coolify?** Follow the [Coolify console setup and 503 troubleshooting guide](COOLIFY.md) before creating a resource.

ANF gives AI agents a controlled interface to an existing application. Choose which operations an agent can discover, which fields it can see and which changes need a person to approve them.

**Start here** if you want to use the console. For automated installation use the [coding agent checklist](AI-INSTALL.md). To embed the runtime directly, see [SDK setup](SDK.md) and [hybrid deployment](HYBRID.md).

| Goal | Follow |
| --- | --- |
| Try ChatGPT with an interactive room search | Step 2, then [ChatGPT and the UI](#chatgpt-and-the-ui) |
| Run the console locally | Steps 1–3 |
| Test a complete workflow without an external service | Steps 4–5 |
| Let an agent read one public API operation | Steps 6–9 |
| Prepare a real application for a private pilot | Steps 10–11 and the [operations guide](OPERATIONS.md) |

## Server requirements for a hosted console

**For a small evaluation, reserve 1 vCPU and 512 MiB RAM for ANF.** This configuration passed 200 authenticated console reads across a restart. The smallest guest to pass the shorter test had 1 vCPU and 256 MiB RAM. The 128 MiB guest did not reach readiness within four minutes. Tests used a 5 GiB virtual disk with swap disabled. The full Coolify host needs additional resources for the OS, Docker, builds and other services.

Keep a single console instance and preserve all three volumes when resizing. Check the available resources after accounting for the operating system, Docker, Coolify, TLS proxy, image builds and other applications. The local development instructions have a different footprint. See [measured results, test method and service limits](SIZING.md).

## 1. Prepare the machine

Use Git, Node.js **24.x** with npm, a current desktop Chrome browser and a private folder under your user account. Use Terminal on macOS or Linux or PowerShell on Windows. The automated browser walkthrough runs on Linux. The local demo uses SQLite included with Node. You do not need Docker, Coolify, a cloud account, an LLM key or a payment account.

```sh
git --version
node --version
npm --version
```

Check for `v24.` before continuing. Install [Node.js 24](https://nodejs.org/en/download) or select it in your version manager. Close and reopen the terminal if it still reports a previous version.

## 2. Install and verify

Use a new checkout. If you already have the project, enter its root and skip the first two commands. The locked installation replaces the dependency directory. It requires network access to the package registry.

```sh
git clone https://github.com/essamharoon/ANF-Community.git
cd ANF-Community
npm ci --ignore-scripts
npm run community:check
```

Expect **ANF Community check passed**. The check signs in to a disposable workspace, verifies that anonymous requests are denied, checks signed history, signs out and removes the temporary workspace. It does not touch your saved data or leave the server running.

## 3. Start and sign in

```sh
npm run community
```

1. On first launch, copy the **Console access key** displayed in your private terminal to a password manager. Anyone with this key can start enrollment. Keep it out of chat, code, screenshots and build logs.
2. Press Enter. Keep the terminal running and open [http://localhost:8080](http://localhost:8080). Use this exact browser origin. The server listens on loopback only.
3. Enter your key. Leave the code empty until you enroll an authenticator. Select **Sign in**.

![Empty sign-in form with owner key and optional second factor](images/install/01-login.png)

You should see **Start with your website** and zero published reads. If you see an existing workspace, check which local user and data directory you selected before editing it.

![A clean Community workspace](images/install/02-home.png)

To connect your own website, enter its URL and choose **Discover API**. Check the private draft under **API importer**. If discovery fails, paste the direct specification URL or choose **Upload OpenAPI JSON instead**. [See how ANF finds an API and what it checks](API-DISCOVERY.md). You can skip discovery for the offline simulation below.

Already see **Private draft**? [Approve the API origin and find your first read](API-DISCOVERY.md#from-first-sign-in-to-an-approved-api-origin). For drafts made before anonymous review was added, run **Discover API** again. This creates a new private draft and preserves the previous one.

**Follow the seven steps.** Discover the API, select an operation and configure its inputs. In **Step 4 · Configure response**, choose the collection and visible fields. If you need information from a second endpoint, expand **Add related data from another GET** and map a visible field to its required input. In step 5, enter sample values and use **Test API**. Review and publish in step 6, then connect an agent in step 7. Only request publication when ready. [Follow the full walkthrough](API-DISCOVERY.md#test-a-read-before-publication) or [try an event card with ticket prices](API-DISCOVERY.md#example-with-revel).

**Stop and restart.** Press Ctrl+C in the terminal, then run `npm run community` from the same checkout. Use the same owner key, or its replacement if you rotated it. ANF retains the database and an initial key digest under `~/.anf/community`. On Windows this is under your user profile. Keep the entire directory private and outside Git. The launcher cannot display the key again.

To select a different workspace before first launch, set `ANF_HOME` to a new private directory. Use `export ANF_HOME="$HOME/.anf/demo"` in a POSIX shell or `$env:ANF_HOME = "$HOME\.anf\demo"` in PowerShell. Set it again when you return to that workspace.

## 4. Build an offline reservation

Open **Workflows**, choose **Inventory · Local simulation** and select **Build workflow**. The first step looks up a product. The second maps its product ID to a reservation request. The preview shows the product and quantity inputs. Leave the defaults in place.

![Workflow designer with the product lookup, reservation and generated form](images/install/03-workflow.png)

Select **Review workflow**. Inspect both steps and the simulated destination. Enter the owner key and a fresh code if enrolled. Check the confirmation box and select **Save workflow**. Saving does not reserve inventory.

## 5. Approve and verify the result

Choose `MUG-20`, enter quantity `2` and select **Review submission**. Verify the product ID, integer quantity, destination and expiry. For a cancellation test choose **Cancel** and prepare the submission again.

![The exact two-mug submission and approval controls](images/install/04-review.png)

Select **Approve simulation**, review the request, supply fresh proof and choose **Run simulation**. Expect a reference beginning with `SIM-` and status **Simulated**. No order is sent to an external system. Open **Audit log** to inspect the decision. Restart the console to verify the workflow is still available.

![The simulated reservation with a reference, quantity and status](images/install/05-result.png)

## 6. Connect a read-only API

The following steps are optional. Mapping and publication are local. Running this sample read makes a public HTTPS request to JSONPlaceholder. Never send credentials or private data to the sample.

1. Choose **API importer → Try sample API**. If you see an existing application, click **Back to discovery** first.
2. In **Select operations**, keep `sample-posts`. Filter for **Find a post** and click **Add operation** for `GET /posts/{id}`.
3. Keep the required `id` input and click **Next · Response**.
4. Leave **Collection path** blank. Enter `title, id` in **Visible fields in order**. Expand **Appearance** to choose **Table**. Click **Next · Test**.
5. After reviewing the sample destination, enter `1` for the sample ID, confirm the GET is safe and click **Test API**. Check the result and click **Next · Review**.
6. Confirm the selected fields and choose **Request publication**.

Under **Approvals**, verify the host, path, input, output and scope. Select **Publish permissions** and confirm. A managed deployment requires an approved origin, MFA and fresh proof. See step 10 before using staging.

7. After approval, **Connect** offers **Try in Playground**, **AI agents** and **AI tools**. Test the read before issuing keys.

For a live sample read, open **Applications → Try in Playground**, enter `1` and choose **Run**. Expect a title and ID. A blocked public endpoint does not affect the offline simulation.

## 7. Give one agent one permission

Open **AI agents → Create agent**. Enter `Article assistant`, select only `sample-posts.findAPost` and choose **1 day**. The screenshot stops before the key is created.

![Agent creation showing one selected read and a one-day lifetime](images/install/08-agent.png)

Select **Create key** only if you need to test an agent. Store the one-time value in a backend secret manager. The owner key belongs to the console. An AI model, browser bundle and mobile client must never receive either key.

## 8. Verify discovery from a backend

Provide the scoped key through the trusted backend environment as `ANF_KEY`. Save the following as `check-agent.mjs` outside the repository, then run `node check-agent.mjs` on the same machine. It prints only capability identifiers. Use the local IP for server-to-server calls and `localhost` for the interactive console.

```js
const key = process.env.ANF_KEY
if (!key) throw Error('Missing ANF_KEY')
const response = await fetch('http://127.0.0.1:8080/v1/capabilities', {
  headers: { authorization: 'Bearer ' + key },
  redirect: 'error',
  signal: AbortSignal.timeout(5000)
})
if (!response.ok) throw Error('Discovery failed with HTTP ' + response.status)
const { items } = await response.json()
const ids = items.map(item => item.id)
if (ids.length !== 1 || ids[0] !== 'sample-posts.findAPost') {
  throw Error('Unexpected permission set')
}
console.log(ids)
```

Use **AI tools** to preview a provider format. Choose the approved read and **Preview tools**. The generated schema describes the function. It grants no access. Use [the server-side binding example](COMMUNITY.md#bind-tools-inside-an-application) to execute a model request through ANF.

![Previewing a read-only tool for OpenAI Responses](images/install/09-tools.png)

When the test ends, revoke the agent under **AI agents**. The same discovery request should now return HTTP 401. Clear the test secret from the backend.

## 9. Design the result and explore the modules

Use **Card Studio → API result formatting** to change labels, order, layout, formatting and language direction. Preview with sample JSON and save the view. A view changes presentation. It cannot grant fields omitted from the approved API mapping.

![Table editor with selected fields and result preview](images/install/10-builder.png)

Open **Modules** to explore discovery, identity, authorization, security, negotiation, memory, transactions, payments, audit and reputation. Try the [sandbox payment walkthrough](COMMUNITY-MODULES.md) without real funds.

![Ten Community modules in one console](images/install/11-modules.png)

## 10. Secure the workspace

1. In **Settings**, rotate the initial key. Store the replacement before closing the dialog.
2. Select **Set up MFA**. Pair an authenticator privately, enter a current six-digit code and store the eight recovery codes separately. Each recovery code works once with the owner key.
3. Verify a second sign-in before ending your original session. Wait for a new authenticator code after each successful use.

![Owner security and service checks in a local workspace](images/install/12-settings.png)

On the managed console, first open **Modules → Security → Approved API origins** and approve the exact HTTPS origin of each new API, including the sample if needed. Use only the scheme and hostname. A fixed deployment allowlist takes precedence. Approval of an origin grants no agent permissions.

## 11. Check readiness and choose an integration

Open **Readiness → Verify integrity**. The local screenshot intentionally shows outstanding deployment controls. Local mode has no automatic backup. A green service badge means the running application passed its current operational checks.

![Local readiness screen showing deployment tasks still open](images/install/13-readiness.png)

- **Public catalog or knowledge base** — replace the sample with your sanitized OpenAPI 3.0 or 3.1 JSON and review the allowed GET fields.
- **Authenticated service or approval workflow** — follow [the workflow guide](WORKFLOWS.md). Keep secrets on the server. Verify backend authorization before sharing results.
- **Private data, per-user access or custom logic** — implement your own [SDK handlers](SDK.md) with tenant and record checks. A website without an API needs an integration layer.
- **Production planning** — follow [operations and recovery](OPERATIONS.md). Keep the launcher on loopback. A hosted deployment needs trusted HTTPS ingress, backups with separate key escrow, monitoring, a real identity integration where required, capacity testing and independent security review.

## ChatGPT and the UI

After step 2, use a separate terminal in the repository root. No console owner key is involved. Follow the [full prompt and test procedure](CHATGPT.md) to repeat the two live web turns with a manual relay.

1. Ask ChatGPT to find a room in Riyadh for six people after 2 pm on 12 January 2027. The exact prompt in the walkthrough asks for a JSON call.

![ChatGPT generates the room request](images/chatgpt/call.jpg)

2. Run `node examples/chatgpt/relay.mjs` for the captured call. Send only the synthetic success JSON to ChatGPT and ask for the best price. Sidr should cost SAR 60 less than Oasis. Confirm no booking was made.

![ChatGPT compares the two authorized results](images/chatgpt/answer.jpg)

3. Run `npm run test:chatgpt` and then `npm run demo:chatgpt`. Open [127.0.0.1:4177](http://127.0.0.1:4177/). The automatic MCP example renders the same data in ANF’s browser host. This capture shows the local widget. A native ChatGPT installation requires a separate [acceptance check](CHATGPT.md#6-native-chatgpt-acceptance-check).

![ANF room comparison in desktop Chrome](images/chatgpt/desktop.png)

4. Select Oasis, search for 11 seats and try Jeddah. Check the price change, empty result and policy refusal in order. Stop with Ctrl+C.

<img src="images/chatgpt/mobile.png" width="300" alt="The two authorized rooms on a narrow screen">

## Troubleshooting


For Coolify, see [successful build followed by HTTP 503](COOLIFY.md#troubleshooting-a-successful-build-followed-by-http-503).

| Symptom | What to check |
| --- | --- |
| Repository not found | Confirm the Git account has access. Do not put a token in the clone URL. |
| Unsupported Node version or SQLite import failure | Select Node 24, reopen your shell, rerun the locked install and check. |
| Port 8080 in use | Stop your previous ANF process or free the port after identifying its owner. |
| First launch requires a terminal | Use a private interactive terminal. Automation can run `npm run community:check`. |
| Private folder error | On macOS or Linux, confirm you own the chosen directory and restrict it to mode 0700. |
| Login fails or HTTP 403 | Check the exact browser URL, current key, fresh MFA code and machine clock. |
| No tools appear | Confirm publication, selected permission, expiry, revocation and API origin. |
| HTTP 429 | Wait for the indicated retry interval. Never retry an uncertain write automatically. |
| Backup or audit failure | Pause changes, preserve evidence and use the [recovery drill](OPERATIONS.md#recovery-drill). |
| Lost owner key | The digest cannot recover it. Use a verified backup and offline recovery. For a disposable demo, select a new directory and preserve the original. |
