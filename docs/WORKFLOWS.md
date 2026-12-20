# Universal application onboarding in Community

ANF Community includes authenticated API connections, visual input forms, ordered workflows and owner-approved writes. No Enterprise key is needed. These features ship in the single-owner console. A service credential represents the account at the destination. It does not give the console an end user's identity.

## Try it without a backend

1. Open [Workflows](https://console.anf.eh4.me/#workflows). Choose **Inventory · Local simulation** and **Build workflow**.
2. Inspect the two operations. The product code is a dropdown. The reservation takes its product ID from the lookup and the quantity from the form. Adjust labels to see the preview.
3. Choose **Review workflow**. Check the destination and fields, enter your console access key and a fresh second factor if enrolled, check the confirmation box and save.
4. Select a product, enter a quantity from 1 to 5 and choose **Review submission**. Inspect the exact JSON and reference. Try **Cancel** first. Then prepare a new submission, approve the simulation and verify the result.
5. Reload to reopen the saved workflow. **Use as template** creates an independent copy. **Delete** removes this workflow and its grants.

The inventory example runs entirely inside ANF. It never sends a network request to a stock service or reserves real inventory.

## Connect your own API

Use an API you administer or have permission to call. Start with a staging backend and synthetic data. Confirm that GET operations are side-effect free. Verify record-level access and allowed changes at the destination.

1. Upload a sanitized OpenAPI 3.0 or 3.1 JSON document in **API importer**. Remove real keys, tokens, examples and private details. Older drafts may need reimporting. The [service desk example](service-desk.openapi.json) illustrates a bearer-authorized account lookup and request submission. It intentionally has no server URL. Supply a staging endpoint implementing that contract or adapt the file to your own API.
2. Open **Workflows**, select the draft and choose **Build workflow**. Verify the HTTPS host and base path. Map parameters to form inputs, omit optional inputs or select a prior output. Choose the result root and 1–8 scalar fields per step. For the service desk example use `id, name` for the account. Add `POST /requests` and map `accountId` to **Step 1 · id**. Use `reference, status` for the response.
3. Review the plan. For authenticated operations enter the raw service credential in the masked API credential field. Enter the console access key separately. Saving registers the reviewed definition. It sends no request to the destination.
4. Open the saved workflow, fill the form and run it. A linked field requires exactly one record from its source step. Missing or ambiguous results stop execution. Reads run in order and can contact the selected API immediately. For a final POST, the server prepares a review with the resolved URL, JSON body and unique reference. Check every value. Only explicit owner confirmation with fresh proof dispatches it.
5. For read-only workflows, optionally select **Allow scoped agents** before saving. Then grant the named capability to an agent under **AI agents**. Discovery, model tools and Playground use generated parameter names such as `s1_code`. The agent gets the final projected result. Opening a workflow as owner displays all its step results. Review all accessible records and the agent's potential inputs before sharing. No workflow with a POST is eligible for agent access.

## Supported contract

| Area | Community console |
| --- | --- |
| Source | One fixed external HTTPS base per workflow. Public IPv4, port 443, DNS pinning and TLS verification. No redirects, local destinations, runtime URLs or arbitrary headers. |
| Credentials | Single OpenAPI HTTP bearer scheme or header API key named `X-API-Key`. Anonymous GET is also supported. No token refresh or interactive OAuth flow. |
| Form | Up to 20 inputs, 160 characters each. Strings, numbers, integers, booleans, date, email and enumerated choices. Selected inputs are required. A subset of schema constraints is enforced. The backend must validate the complete business contract. |
| Sequence | Up to four ordered steps per workflow and 32 saved workflows. GET operations and at most one final authenticated POST with a flat JSON object. Up to 12 parameters per step. No nested input objects, files, loops, branching, PUT, PATCH or DELETE. |
| Response | HTTP 200 or POST 201, uncompressed JSON, up to 512 KiB and 9 seconds per request. Up to 50 records, 8 selected scalar fields and 500 characters per string. An upstream success with an unexpected response can leave the outcome uncertain. |
| Approval | One review per owner session. Review expires in five minutes and is lost at restart. Each confirmation requires the owner key and a fresh second factor when enrolled. One write per minute for the single workspace, including simulations. |

## Safety and recovery

- The server compiles reviewed plans into the existing ANF authorization pipeline. Every write binds an internal, single-use approval to the delegated owner, capability, validated inputs, grant and idempotency key. The console never issues general-purpose write credentials to external agents or models.
- Each submission sends its review reference as `Idempotency-Key`. Require the receiving API to honor it. The local SQLite claim records a digest and outcome. A new review has a new reference. If the connection drops or the result is uncertain, reconcile with the destination using the original reference before creating another review. No automatic retry or cross-system rollback is performed.
- Use least-privilege, short-lived service credentials. ANF encrypts them with AES-256-GCM and binds them to the saved plan. The console key file is `workflows.key` in the local data directory or the separate staging vault volume. Restrict access to both the database and key. Rotation replaces the workflow ID and clears its prior grants. Revoke the old credential at its issuer as well. Offline recovery clears workflow definitions, connector secrets and grants. Reconnect only after reconciling outstanding operations.
- The console supports a trusted owner and service-level permissions. For per-user consent, private network access, complex data models, high-risk transactions or multi-party approval, use a separately reviewed application integration and the SDK. Before production, validate real identity, backend authorization, outbound domain controls, reconciliation, monitoring, restoration and capacity.

## Regression checks

Use Node 24, the locked dependencies and OpenSSL for the isolated HTTPS test. Run `node --test console/test.mjs console/*.test.mjs`, `npm run check`, `npm run demo` and `npm run demo:protocols`. The Chrome workflow covers local simulation, cancellation, submission, persistence and a service desk fixture. External write tests target a disposable HTTPS server with synthetic credentials. The optional public sample is a GET only.
