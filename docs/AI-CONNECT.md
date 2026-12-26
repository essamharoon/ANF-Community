# AI Connect

Open **AI Connect** in the owner console. Start with local matching, which uses keywords and a small English–Arabic glossary. A configured model is optional. You can complete the full setup without a model account.

## Explore services and prepare Revel journeys

Select an existing import under **AI Connect → Explore services**. The inventory groups every imported operation by path and summary, including unsupported and restricted operations. Filter it by journey, title, HTTP method or path. These group labels are suggestions. Discovery grants no permissions. Review access separately under **Workflows** and **AI agents**.

This implementation includes reviewed fan journeys for the Revel deployment at `https://revel-api.eh4.me` and its website `https://revel.eh4.me`. It recognizes an imported GET `/api/events/` at this exact origin. If the previous import has no base or source, discover `https://revel-api.eh4.me/api/openapi.json`. Keep the HTTPS origin approved in Security. Other providers remain on the general planner.

1. Select **Explore services → Review fan journeys** to prepare the whole set locally. Alternatively, describe a goal, such as “Search events by name and compare ticket prices”. With model consent the planner can choose among the reviewed journeys. ANF includes name search even if the model skips that prerequisite.
2. Review and select only the journeys you want, then confirm with your console credentials. These public reads need no Revel bearer token. ANF reuses matching saved journeys. Old workflows created with an owner credential are separate. Revoke obsolete agent permissions after checking their replacements.
3. Test search using `Saudi Arabia`. Select **Use this event** on one row to populate the name for event details and tiers. Test again. For organization search, enter the organization name. The account directory test stays local. Deselect any unneeded tool.
4. Create a private agent, grant only the tested tools and [connect a compatible MCP client](MCP.md). Try “Show Saudi Arabia matches”, “Compare ticket prices for Saudi Arabia vs Palestine” and “Help me sign up for this event”.

| Fan need | What happens |
| --- | --- |
| Search by name | Public GET requests with a search filter. The adapter checks actual public titles because Revel may also match descriptions. It follows at most five numbered pages of 20 and shows up to 50 rows. |
| Details or ticket prices | A single match or unique full title supplies the ID internally. Multiple matches or incomplete pages return choices. No automatic choice between duplicate titles. |
| Organizations | Search public organizations by name and open Revel for membership information. |
| Registration and login | Event-specific links return the fan to the selected event. Authentication, verification and recovery stay in Revel. |
| Seats, RSVP, waitlist and checkout | The fan opens the selected event. Revel determines eligibility, inventory, price and completion. A successful read never proves a reservation or payment. |
| Personal tickets, passes, invitations, invoices, memberships and settings | The service directory opens the corresponding private page. The fan signs in directly with Revel. |
| Organizer, staff or unrecognized operations | Inventory and review only. The fan tools do not provide staff privileges. |

The tools use the existing scoped workflow runtime, destination checks, content filter and audit log. Some operations depend on the routes present in the imported specification. Optional personal tools can check the current dashboard after the fan returns. An absent ticket does not prove checkout failed. The demonstration tournament uses simulated dates and free test tickets without stadium access.

## Link individual Revel accounts

**Provider approval is required.** The provider must enforce the [dashboard policy contract](REVEL-ACCESS.md) before enabling personal tools. The default is public events with verified account access. A client ID alone never enables a personal read. Use a manual registration, obtain staff verification, and confirm the installation with **Check Revel OAuth**. Keep shared owner credentials out of fan workflows.

1. In **Explore services**, use **Check Revel OAuth**. It checks the public version endpoint and, when configured, asks the provider to confirm the registration. See the [rollout checklist](REVEL-ACCESS.md#rollout-order). If the provider is disabled, configure a protected signing key file on the Revel backend with `OIDC_SIGNING_KEY_PATH` and set `OAUTH_ISSUER=https://revel-api.eh4.me`. Verify that the frontend serves the consent page and the API proxy routes `/o/token`. See [Revel 3.24 OAuth configuration and scope limits](https://github.com/letsrevel/revel-backend/blob/v3.24.0/docs/developer-guide/oauth.md).
2. Register a **public** client under Revel **Settings → Developer apps → New app** with only `me:read` and the exact callback shown in the check, e.g. `https://anf2.eh4.me/oauth/revel/callback`. Set `ANF_REVEL_CLIENT_ID` on the ANF console in Coolify and redeploy. Keep the signing key on Revel. Redact callback query strings from proxy logs.
3. Import the dashboard GET routes. Select only tools approved by the provider. Start with **My tickets**. **My tickets** shows event, start, tier and status. **My RSVPs** shows event, start and status. **My invitations** shows event and start. **My invoice totals** shows seller, status, gross amount and currency. Each uses the first page with Revel’s default filters, which can omit past events. Open Revel for the full list. The owner preview checks configuration only.
4. Grant the selected tools to a private agent. Reconnect the client and choose to link your own Revel account during ANF consent. With a mix of tools you can skip linking and use the other tools. Test with “Show my tickets” and compare with the same account in Revel. Disconnect in Revel’s connected apps or revoke the agent in ANF. Never share an authorized client session between fans.

Stock Revel grants profile, email and other personal records under this scope. Use provider-side dashboard restrictions before linking. ANF sends only the selected dashboard summaries to the connected client. Revel handles account changes, checkout, cancellations and RSVP submissions. No attendee write scope exists in this version.

## From a goal to a private agent

1. Choose an imported API or enter a public HTTPS website or OpenAPI address. Discovery needs a supported OpenAPI document. If it cannot find one, use **API importer** to upload OpenAPI 3.0 or 3.1 JSON. Approve the exact API origin under Security and enable MFA on protected consoles.
2. Describe a task such as “List connections and show sharing settings”. Leave out personal information, credentials, URLs and raw logs. Keep writes off for a read-only agent.
3. Use **AI Connect** for up to eight independent tools, or **Workflow Builder** for a chain of up to four steps. For example, try “Find a customer by name then list orders by customer ID”. ANF can link a matching field from the preceding step to the next input. Review each arrow. A linked result must contain exactly one record. Use the manual workflow editor for custom mappings.
4. Prepare the plan. Review the actual API destination, methods, inputs, collection paths and returned fields. Add missing field names if the specification has no response schema. Deselect unnecessary operations. A batch supports one credential type. Enter a restricted upstream credential only in the approval form. ANF encrypts it for each workflow.
5. Save the workflows, enter non-sensitive sample values and test the selected reads. This contacts the API. The assistant does not test writes. A write can only be the final step, starts unselected and grants proposal access only. The owner must review and approve each submission in Workflows.
6. Choose the tools to grant, approve a private agent and store its one-time key securely. The default lifetime is seven days. Check discovery and follow [the ChatGPT OAuth instructions](MCP.md). Enter the agent key only on your ANF authorization page. Completing OAuth requires your interaction. No public directory listing is created.

Saving workflows and creating an agent are separate approvals. Saved workflows remain if you leave before creating the agent. Manage them under **Workflows**. Revoke unwanted keys under **AI agents**.

## Choose a favourite model

Open **AI Connect → Add model**. Select a provider, paste its dedicated API key and leave the key field. ANF requests the provider catalog automatically. Search the dropdown and select a model. Ollama lists installed models without a key. The request contains no goal, API specification or workflow data. Use **Refresh models** to test listing access again. If listing is restricted, enable manual entry.

For an existing connection, choose the planning model and click **Browse models**. This reuses its saved credential. Saving another model creates a separate profile. Profiles created from the server connection refer to the configured server key and follow its rotation. They stop working if its provider or host changes.

- OpenAI lists GPT-6.2 Sol first and marks it **Recommended** when the account returns `gpt-6.2-sol`. ANF never upgrades models automatically.
- The picker excludes known incompatible families using IDs and available capability metadata. A list result does not guarantee planning access. Review the first real plan. Pricing in USD per million tokens and context information appear when supplied by supported catalog fields.
- Saved profile results are cached in memory for 24 hours. Opening the picker after expiry refreshes the list. A picker left open refreshes daily. **Refresh models** bypasses the cache. New entries are identified relative to the preceding successful list in this process. Missing or deprecated models are flagged without deleting the saved configuration. Refresh failures leave previous choices intact.
- Requests use fixed endpoints, reject redirects and stop after 18 seconds, 30 pages or 12 MiB. The console allows 20 uncached lookups per minute. Manual entry remains available for deployments the catalog omits.

Confirm with your console access key and, when enabled, a fresh MFA code. Save up to 12 models. You can switch between them without a redeploy. Saving checks the settings locally. Select a model and approve a plan to make the first real request, which may incur provider fees. The browser remembers the selected profile ID. It never stores the provider key in local storage. Choose **Local matching** at any time to plan without a model call.

ANF encrypts saved credentials using a separate ai-models.key file. Preserve the vault volume (the data directory for a local installation) alongside database backups. A model profile is private to the owner console and is unavailable to agents. To replace a key, remove the model and add it again. Removal deletes the active profile. It does not revoke the provider key or modify existing backups. Revoke old keys at the provider.

## Azure deployment discovery

Enter the account hostname and inference key in the picker. Azure deployment names come from Azure Resource Manager. To enable listing, configure these variables on the console service in Coolify and redeploy.

| Variable | Value |
| --- | --- |
| ANF_AZURE_TENANT_ID | Microsoft Entra tenant UUID |
| ANF_AZURE_CLIENT_ID | Service principal application UUID |
| ANF_AZURE_CLIENT_SECRET | Application secret stored as a Coolify secret |
| ANF_AZURE_SUBSCRIPTION_ID | Subscription UUID |
| ANF_AZURE_RESOURCE_GROUP | Resource group containing the account |
| ANF_AZURE_ACCOUNT | Exact resource name before .openai.azure.com |

Grant the service principal permission to read deployments on this account only. ANF exchanges the application credential for a management token and lists deployment names for that one hostname. Inference uses the provider API key. For other accounts or installations without management access, type the deployment name manually.

## Optional server model

To offer a server-managed model alongside saved choices, set these on the **console** service in Coolify, then redeploy. Use a server-side secret for ANF_AI_KEY. Never use the console key, agent key or upstream API credential as the model key.

| ANF_AI_PROVIDER | ANF_AI_MODEL | ANF_AI_KEY | ANF_AI_HOST |
| --- | --- | --- | --- |
| local (default) | Unused | Unused | Unused |
| openai, claude, gemini or openrouter | Model ID available to your account | Provider key | Fixed provider endpoint |
| azure | Deployment name | Azure OpenAI key | Resource hostname ending in .openai.azure.com |
| ollama | Installed model name | Unused | 127.0.0.1, localhost or ollama on port 11434 |

For a separate Ollama container, use the service name ollama on a private shared network. Loopback refers to the console container itself. Choose a model that can return plain JSON and supports the configured chat or messages API.

The model checkbox applies to one request. A request includes your goal, mode, issue codes and up to 60 ranked operation summaries with numeric IDs, HTTP methods, normalized path terms and field and input names. These names can be commercially sensitive. Use local matching if this metadata cannot be shared. Secret detection is best effort. The planner does not attach raw specifications, actual API responses, test values, stored credentials or agent keys. The model provider receives its own authentication key when required.

The server validates the selection against the imported operations. Invalid output, extra fields, redirects, timeouts or more than six model calls per minute can stop planning. Retry locally. The model cannot invoke tools or grant access.

## Troubleshooter

Choose an agent and describe the symptom, for example “403 No active published reads”. Check the suggested fixes and the local MCP discovery result. This checks available tools without invoking an upstream operation. Use the read test for upstream authentication and response mapping. A successful local discovery does not establish that a remote client completed OAuth.
