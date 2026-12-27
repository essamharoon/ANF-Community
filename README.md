# ANF · Agent Native Framework

**[Developer guide](docs/SDK.md)** · **[Card Studio](docs/CHATGPT.md#build-a-card-without-code)** · **[Production assessment](docs/PRODUCTION.md)**

**[Community development roadmap and A2A setup](docs/COMMUNITY-ROADMAP.md)**

**Give AI agents a way to use your app or website. Start a local Agent Channel in five minutes.**

ANF is the framework. An **Agent Channel** is the interface you build with it, alongside your website and mobile app. All three can call the same business services. Your backend keeps control of data, permissions and business rules.

**[AI Connect](docs/AI-CONNECT.md)** · Describe your goal, review suggested workflows, test reads and create a private agent. Start locally or opt into a configured model for each plan.

**[Explore Revel journeys](docs/AI-CONNECT.md#explore-services-and-prepare-revel-journeys)** · Search public events by name, review details and prices, then continue on Revel for account actions and checkout.

**[Connect your API privately to ChatGPT](docs/MCP.md)** · Publish a read, create a scoped agent and open **AI agents → Connect to ChatGPT**. The console serves native MCP over HTTPS with OAuth.

```mermaid
flowchart LR
    People --> Web[Website] --> API[Existing business services]
    People --> Mobile[Mobile app] --> API
    Agent[AI agent] -->|Approved MCP calls| Channel[Agent Channel built with ANF] --> API
    Crawler[Directory crawler] -->|Read public manifest| Channel
    Crawler -->|Check issuer and scope| Index[Search index]
    Agent -->|Find a service| Index
```

[Deploy on Coolify with automatic domain setup and persistent storage](docs/COOLIFY.md#new-install-with-docker-compose) · [Manual Dockerfile setup](docs/COOLIFY.md#manual-dockerfile-setup) · [Troubleshoot HTTP 503](docs/COOLIFY.md#troubleshooting-a-successful-build-followed-by-http-503)

**New Coolify installation?** Use the default Docker Compose file and confirm the HTTPS domain. No manual environment variables are required. After deployment, open **Environment Variables**, find `SERVICE_PASSWORD_64_ANFCONSOLE` and click **Copy value**. Paste it into **Console access key**. If unavailable, run `anf-key` in **Terminal → console** before first sign-in. Rotate the initial key in ANF **Settings** and save the replacement privately. [Existing manual installation? Keep your original credentials and volumes.](docs/COOLIFY.md#existing-installations)

[Environment variable reference](docs/ENVIRONMENT.md) covers defaults, required values, generated secrets and which deployment uses each setting.

[Set up Revel OAuth and verify dashboard access](docs/REVEL-ACCESS.md) · Provider requirements, deployment order, ChatGPT testing and rollback.

## Start with your website

Enter your website URL and select **Discover API**. ANF looks for a public OpenAPI description and prepares a private draft. Review the destination, operations and fields before publishing. You can also paste an OpenAPI JSON URL or upload a file.

The [guided importer](docs/API-DISCOVERY.md#test-a-read-before-publication) walks you through **Discover → Select → Inputs → Response → Test → Review → Connect**. Step 4 suggests collection paths and public field candidates. You can [add related data from another GET](docs/API-DISCOVERY.md#add-related-data-from-another-get). Use **Test API** to see projected results before requesting publication. [Try a real event search with ticket prices](docs/API-DISCOVERY.md#example-with-revel).

Hosting ANF and your API on the same Coolify server? Use your public website URL. [Automatic HTTPS routing](docs/COOLIFY.md#automatic-https-routing) handles direct connection timeouts during discovery and approved calls.

[Website discovery, supported formats and troubleshooting](docs/API-DISCOVERY.md) · [Review your first read](docs/INSTALL.md#6-connect-a-read-only-api)

## Updates and rollback

Open **Settings → Updates** to see the installed version, release channel and latest GitHub release. ANF checks daily by default. Owners can [configure Coolify to update the console and gateway together](docs/UPDATES.md) with MFA, a fresh console backup, health checks and rollback.

## Configure once and scale the agent gateway

**Publish a read or revoke an agent key in the console once.** With [combined Compose](docker-compose.synced.yaml), every stateless gateway worker checks the latest published revision in PostgreSQL. New workers pick it up automatically. The console keeps its private workspace in SQLite.

| Goal | Coolify Compose file | Setup |
| --- | --- | --- |
| Start small with the console and embedded API | [Default](docker-compose.yaml) | Single instance, SQLite, no manual variables |
| Manage scalable read access in the console | [Synced](docker-compose.synced.yaml) | Enter one PostgreSQL `DATABASE_URL`, confirm two HTTPS domains and deploy. Coolify generates the keys. |
| Run custom gateway code independently | [Standalone](docker-compose.gateway.yaml) | Supply a reviewed module, policy digest and separate grants |

[Set up automatic sync](docs/SYNC.md) · [Manage standalone services](docs/GATEWAY.md) · [Scale across machines](docs/GATEWAY.md#scale-across-machines-with-cloud-run)

The synced recipe scales from one to five gateway workers inside a container by default. Adjust `ANF_MIN_REPLICAS` and `ANF_MAX_REPLICAS` to fit your server. Run one console. Owner-only workflows and writes stay there.

## Server sizing and scaling

**For a small evaluation, reserve 1 vCPU and 512 MiB RAM for ANF.** This configuration passed 200 authenticated console reads across a restart. The smallest guest to pass the shorter test had 1 vCPU and 256 MiB RAM. The 128 MiB guest did not reach readiness within four minutes. Tests used a 5 GiB virtual disk with swap disabled. The full Coolify host needs additional resources for the OS, Docker, builds and other services.

The Compose console runs as one persistent service with local SQLite. Resize its CPU and RAM as needed. Keep one active writer. A separate test confirmed 90 successful read calls by one agent in a minute, followed by HTTP 429 on call 91. More CPU does not raise this quota. [Benchmark results, service limits and scaling options](docs/SIZING.md)

## Five-minute installation

With Git and **Node.js 24** installed, run these commands in a terminal.

```sh
git clone https://github.com/essamharoon/ANF-Community.git
cd ANF-Community
npm ci --ignore-scripts
npm run channel
```

The example imports a ticketing API, exposes one public price lookup and starts an MCP server. A test agent searches in Arabic, rejects a copied listing and reads a price of **SAR 85**. Purchases stay disabled.

- Open the [local channel manifest](http://127.0.0.1:4180/.well-known/anf.json) to see what a crawler reads.
- Connect a Streamable HTTP MCP client to `http://127.0.0.1:4180/mcp` and call `boxoffice.prices` with `{"input":{}}`.
- Press Ctrl+C to stop. [Connect your own service](docs/AGENT-CHANNEL.md#connect-your-own-service) or [see how discovery and trust work](docs/AGENT-CHANNEL.md#how-discovery-works).

Five minutes is a local setup target. The example uses synthetic data and a simulated issuer. Public discovery requires an HTTPS deployment, a trusted issuer and a directory connected to the agent. Installing ANF alone does not enroll your business in ChatGPT or other AI platforms.

**[Community RC4](docs/RELEASE.md)** includes Agent Channels. The SDK package is `@anf-community/sdk`. Use the source checkout above for the console and sample apps.

## Explore ANF Community

[Try ChatGPT + UI](docs/CHATGPT.md) · [Install with screenshots](docs/INSTALL.md) · [Install with a coding agent](docs/AI-INSTALL.md) · [Explore the ten modules](docs/COMMUNITY-MODULES.md) · [Operations](docs/OPERATIONS.md) · [Provider pilot](docs/PROVIDER-PILOT.md) · [Release review](docs/PRODUCTION.md#release-review-procedure)

![ANF Community console with discovery, identity, access control, negotiation, memory, transactions, payments, audit and reputation](docs/images/install/11-modules.png)

Imagine a customer asks an assistant to reserve two travel mugs. ANF can look up the product, map its ID into a reservation, show the exact request for approval and record the outcome. The inventory system still decides whether stock is available. The same design works for appointment slots, support requests, course directories and ticket catalogs.

## Try five services in five minutes

With Node.js 24 installed, open the extracted source folder and run `npm ci --ignore-scripts` followed by `npm run demo:apps`. Visit [the local examples](http://127.0.0.1:4178/demo/) or [try them on staging](https://console.anf.eh4.me/demo/). Compare tickets, hotel rooms, clinic hours, retail stock and appointment slots with synthetic data.

[Client and crawler guide](docs/INTEROPERABILITY.md) · [Installation screenshots](docs/INSTALL.md) · [Console releases and Undo](docs/INTEROPERABILITY.md#console-releases)

## Help customers find your service

A customer can ask for “football tickets in Saudi Arabia” or “تذاكر مباريات” without knowing a business name. An assistant connected to your ANF directory can search by need, country, language, category and action. Customers can then choose a provider. Every provider still controls access to its own data and actions.

[Register a business and connect an MCP client](docs/REGISTRY.md) · [Inspect the staging directory descriptor](https://console.anf.eh4.me/.well-known/anf.json)

![ANF Service registry showing a search for تذاكر and the Revel demo](docs/images/registry.png)

## Start locally

Use Git, Node.js 24 and npm. Run the final command in a private terminal. On the first launch, save the owner key shown once.

```sh
git clone https://github.com/essamharoon/ANF-Community.git
cd ANF-Community
npm ci --ignore-scripts
npm run community:check
npm run community
```

Open [localhost:8080](http://localhost:8080), sign in and choose **Workflows → Inventory · Local simulation**. You can test a reservation without an LLM account, a payment gateway or a business API.

## Try the ChatGPT room finder

Ask for a six-person room in Riyadh after 2 pm. ANF lets the assistant compare available rooms while the application retains control of bookings. In the live ChatGPT web test, we manually relayed JSON between ChatGPT and ANF. ChatGPT picked Sidr at SAR 120 and correctly reported that nothing was booked.

| ChatGPT requests the search | ChatGPT compares ANF’s results |
| --- | --- |
| ![ChatGPT room search request](docs/images/chatgpt/call.jpg) | ![ChatGPT recommends Sidr](docs/images/chatgpt/answer.jpg) |

From the checkout after `npm ci --ignore-scripts`, run the same request through the automated MCP example.

```sh
npm run test:chatgpt
npm run demo:chatgpt
```

Open [the interactive preview](http://127.0.0.1:4177/) and select Oasis. The widget shows why it costs SAR 60 more. It runs in the ANF local host using synthetic data. Rendering inside ChatGPT still needs a signed-in integration test.

![ANF’s local MCP preview with two rooms, prices and interactive comparison](docs/images/chatgpt/desktop.png)

[Follow the complete test](docs/CHATGPT.md) · [Mobile screenshot](docs/images/chatgpt/mobile.png) · [Source](examples/chatgpt)

## What you can build

| Goal | How ANF helps |
| --- | --- |
| Give a support assistant access to selected records | Import OpenAPI, choose parameters and return only the fields you approve. |
| Let agents find the right tool | Publish a scoped catalog and generate read-only tool definitions for OpenAI Responses, Chat Completions, Anthropic and Gemini. |
| Add actions that require human review | Map fields across steps, inspect the resolved request, approve once and reconcile uncertain outcomes. |
| Create interfaces for people | Generate forms and design result cards, lists, tables and bilingual views in the console. |
| Govern access and investigate incidents | Limit credentials, revoke grants, check readiness and verify signed audit history. |
| Integrate custom business logic | Implement a typed service handler with `defineService`, `setPermissions` and `run`, then use the embedded runtime or REST gateway. |

ANF needs an API or handler you control. A site URL alone cannot grant access to its business logic. The backend owns identity, record-level checks, inventory and final execution. Public discovery is disabled by default.

**Community** includes all ten modules under [Apache 2.0](LICENSE). The [1.0.0-rc.4 candidate](docs/INTEROPERABILITY.md) is for evaluation. The reference console is single-owner. Payments use a sandbox, model adapters require your own client, and staging checks do not certify a production deployment.

## Choose your next step

- [Connect an API and design a view](docs/COMMUNITY.md)
- [Build an authenticated workflow](docs/WORKFLOWS.md)
- [Use the SDK](docs/SDK.md) or [connect a hybrid gateway](docs/HYBRID.md)
- [Review security and recovery](docs/OPERATIONS.md)

If you try ANF, share the type of application you connected, which operation you exposed and what would make the next integration easier. Keep real tokens, customer data and private API descriptions out of examples.

## Developer reference · 1.0.0-rc.4

Use Node 24. For local demos keep NODE_ENV unset. Production mode is automatic
when NODE_ENV is production. Setting hardened to true or supplying an approvedDigest
also activates the checks. Explicitly set hardened even in staging.

During **separate trusted review**, assemble the services using fromPlan or
defineService and setPermissions. Review the OpenAPI source, operation list,
handler code, scopes and ownership rules. Compute policyDigest(services) using
the same SDK version and service ordering. Store that SHA-256 in protected
deployment configuration. Never compute the expected value from the candidate
at startup. A digest identifies reviewed configuration. It does not sign code
or prove the identity of a reviewer.

Example host wiring with application-provided dependencies:

```js
import { fromPlan, run, SqliteQuota } from '@anf-community/sdk'
// Illustrative single-host limits. Choose values after capacity review.
const quota = new SqliteQuota("/var/lib/anf/quota.db", {
  discover: {tenant: 600, agent: 60, user: 30},
  read: {tenant: 3000, agent: 300, user: 120},
  write: {tenant: 120, agent: 20, user: 10}
})
const services = [fromPlan(spec, config, handlers)]
const runtime = run({
  services, hardened: true,
  approvedDigest: process.env.ANF_APPROVED_DIGEST,
  identity, audit, approvals, claims, quota, maxConcurrent: 64,
  authorize: async ({principal, capability, effect, input}) => {
    return await accessPolicy.allows({principal, capability, effect, input})
  }
})
```

Stop startup on error. The SDK digest includes the compiled service manifest
and, for fromPlan, the parsed plan. Neither the Inspector file hash nor the
OpenAPI fingerprint can substitute for it. Re-review before changing any pin.
The check is performed at startup. Replace running instances for policy changes.

Use verified credentials and authoritatively check tenant, user, grant, resource
ownership, operation limits and any nested body in the host callback. Only
literal true allows access, including cached write retries. Discovery remains
scope and delegation based. Keep restricted data out of capability descriptions.
Recheck ownership in the same backend transaction as the write. Keep approval
proofs short-lived, single-use and bound to the exact action. Use a durable
shared claim store, secure audit sink and revocation-aware identity service.
The SDK rejects bundled demo providers and MemoryClaims in hardened mode for
protected writes. It cannot attest to custom providers or storage durability.
The packaged consumer test uses synthetic data and computes its own fixture pin
only for testing.

The SDK is a release candidate. Before external traffic, validate issuer and
revocation configuration, quotas and payload caps, concurrent recovery with
shared storage, end-to-end approvals, client interoperability, independent
security testing, monitoring and rollback. No live deployment is included.

## Try the packaged CLI

From a new Node project, install the local tarball using its actual path.

```sh
npm install /path/to/anf-community-sdk-1.0.0-rc.4.tgz
npx --no-install anf init
```

This runs an in-memory MCP client and server with a synthetic room listing. It then exits and leaves three local JSON files under anf-local. All imported operations start disabled. No account, live backend or API key is required.

To try your own OpenAPI 3.0 or 3.1 JSON document, run the following with a new folder name.

```sh
npx --no-install anf plan api.json
npx --no-install anf init api.json my-review
```

Run `npx --no-install anf dashboard my-review` to create an offline policy editor inside my-review. Open inspector.html and export the draft to my-review/anf.json, or edit the JSON directly. Enable just the reviewed operations and set a nonempty scopes array for each. Then run the following.

```sh
npx --no-install anf inspect my-review
```

Inspector uses synthetic identities and substitutes inert handlers. It reports policy decisions and capability routing. The host still supplies the real handlers, identity verification and storage. See [the developer guide](docs/SDK.md).

## Work from source

```sh
npm ci
npm run check
npm start
npm run demo:protocols
npm run demo:journey
npm pack
node scripts/consumer.mjs anf-community-sdk-1.0.0-rc.4.tgz
```

npm start builds the SDK, checks local registration and simulated approvals, and writes ANF-preview.html. The consumer check installs the tarball in a temporary directory, runs a sample app, checks the public TypeScript surface and removes the directory. It needs npm registry access or a populated cache.

## Scope

The MCP and A2A examples run locally. Platform profiles are synthetic. The directory uses sample data and the HTML is a preview. External authentication, live platform rendering, independent security review and live payment processing remain outside RC validation. Keep real data and secrets out of demo files.

Apache-2.0. See [release instructions](docs/RELEASE.md) for package verification.

## Single-host operating limits

Hardened mode requires a quota provider. Configure quota
before switching traffic. Quotas are charged after identity verification and
before scope and resource checks, including retries. Unknown operations count
as reads. Each UTC minute resets independently, so boundary bursts can occur.
The narrowest applicable tenant, agent or delegated-user limit wins. An
unavailable quota store blocks access. Discovery returns no entries on denial.
Limit request size and anonymous traffic at the gateway before JSON parsing.
The SDK checks a 64 KiB serialized invocation envelope after cloning.
The per-runtime concurrency cap defaults to 64 across discovery and invocation.
Return HTTP 429 for rate_limited and 503 for busy or quota_unavailable in a
hosted gateway. Use bounded backoff with jitter. Preserve write idempotency keys.
Reconcile pending and uncertain claims with the backend before retrying.

Use the bundled SQLite implementation only on one host with a persistent
private volume. Separate hosts require shared atomic quotas, claims, revocation
and approvals. Keep system time synchronized. Monitor rejection rates, database
latency, free space, pending claims and audit delivery. Provision retention and
encrypted backups. Restore to an isolated environment and reconcile before
resuming writes. Host transaction limits and anti-hoarding rules are additional
to request counts. The local HTTP demonstration cannot serve public traffic.

Run npm run build followed by node scripts/load.mjs for a local read benchmark.
Use a staging environment for actual clients and realistic data sizes.
