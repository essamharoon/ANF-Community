# AI Connect

Open **AI Connect** in the owner console. Start with local matching, which uses keywords and a small English–Arabic glossary. A configured model is optional. You can complete the full setup without a model account.

## From a goal to a private agent

1. Choose an imported API or enter a public HTTPS website or OpenAPI address. Discovery needs a supported OpenAPI document. If it cannot find one, use **API importer** to upload OpenAPI 3.0 or 3.1 JSON. Approve the exact API origin under Security and enable MFA on protected consoles.
2. Describe a task such as “List connections and show sharing settings”. Leave out personal information, credentials, URLs and raw logs. Keep writes off for a read-only agent.
3. Use **AI Connect** for up to eight independent tools, or **Workflow Builder** for a chain of up to four steps. For example, try “Find a customer by name then list orders by customer ID”. ANF can link a matching field from the preceding step to the next input. Review each arrow. A linked result must contain exactly one record. Use the manual workflow editor for custom mappings.
4. Prepare the plan. Review the actual API destination, methods, inputs, collection paths and returned fields. Add missing field names if the specification has no response schema. Deselect unnecessary operations. A batch supports one credential type. Enter a restricted upstream credential only in the approval form. ANF encrypts it for each workflow.
5. Save the workflows, enter non-sensitive sample values and test the selected reads. This contacts the API. The assistant does not test writes. A write can only be the final step, starts unselected and grants proposal access only. The owner must review and approve each submission in Workflows.
6. Choose the tools to grant, approve a private agent and store its one-time key securely. The default lifetime is seven days. Check discovery and follow [the ChatGPT OAuth instructions](MCP.md). Enter the agent key only on your ANF authorization page. Completing OAuth requires your interaction. No public directory listing is created.

Saving workflows and creating an agent are separate approvals. Saved workflows remain if you leave before creating the agent. Manage them under **Workflows**. Revoke unwanted keys under **AI agents**.

## Optional model settings

Set these on the **console** service in Coolify, then redeploy. Use a server-side secret for ANF_AI_KEY. Never use the console key, agent key or upstream API credential as the model key.

| ANF_AI_PROVIDER | ANF_AI_MODEL | ANF_AI_KEY | ANF_AI_HOST |
| --- | --- | --- | --- |
| local (default) | Unused | Unused | Unused |
| openai, claude or gemini | Model ID available to your account | Provider key | Fixed provider endpoint |
| azure | Deployment name | Azure OpenAI key | Resource hostname ending in .openai.azure.com |
| ollama | Installed model name | Unused | 127.0.0.1, localhost or ollama on port 11434 |

For a separate Ollama container, use the service name ollama on a private shared network. Loopback refers to the console container itself. Choose a model that can return plain JSON and supports the configured chat or messages API.

The model checkbox applies to one request. A request includes your goal, mode, issue codes and up to 60 ranked operation summaries with numeric IDs, HTTP methods, normalized path terms and field and input names. These names can be commercially sensitive. Use local matching if this metadata cannot be shared. Secret detection is best effort. The planner does not attach raw specifications, actual API responses, test values, stored credentials or agent keys. The model provider receives its own authentication key when required.

The server validates the selection against the imported operations. Invalid output, extra fields, redirects, timeouts or more than six model calls per minute can stop planning. Retry locally. The model cannot invoke tools or grant access.

## Troubleshooter

Choose an agent and describe the symptom, for example “403 No active published reads”. Check the suggested fixes and the local MCP discovery result. This checks available tools without invoking an upstream operation. Use the read test for upstream authentication and response mapping. A successful local discovery does not establish that a remote client completed OAuth.
