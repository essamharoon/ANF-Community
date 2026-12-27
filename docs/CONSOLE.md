# ANF Admin Console

**[Connect your published API privately to ChatGPT](MCP.md)** · In **AI agents → Connect to ChatGPT**, copy the console’s `/mcp` URL. Add it as a private OAuth connection, approve the reads on ANF and compare a real call with Playground. No extra environment variables are required.

This single-owner staging workspace runs at [console.anf.eh4.me](https://console.anf.eh4.me/). It embeds the ANF SDK and exposes its own HTTP gateway under `/v1`. The existing standalone process at `anf.eh4.me` has separate configuration and credentials.

For a fresh application-neutral workspace, follow [ANF Community](COMMUNITY.md). The following section covers the optional Revel staging integration.

## Try the Revel connection

1. Sign in with the private owner key. Use **Settings → Rotate key** after handoff. Save the replacement immediately. Rotation closes other owner sessions.
2. Open [Explore matches](https://console.anf.eh4.me/#matches). Try `M01`, a team, a city or `*`. **View match** opens the event in Revel. A separate fan login is required to book. These are demonstration fixtures with simulated dates.
3. In **Playground**, choose **Ticket options** and run the prefilled opening match. Use an event ID from **View JSON response** for a different match. An offer is indicative. Revel checks eligibility and inventory at checkout.
4. Edit the headline, color or call to action under **Card Studio → API result formatting → Revel card settings**. These settings accompany ANF results and affect the console preview. They do not change the Revel site.

## Access and publication

The adapter reads the public `anf-asian-cup-2027` organization, `afc-2027` series and 51 distinct fixture slugs. A catalog mismatch fails closed. List data can be cached for 60 seconds. Sync refreshes the inventory and catalog. Ticket and detail reads check the event against the series.

| Capability | Input | Result |
| --- | --- | --- |
| `revel.listEvents` | `{"query":"M01"}` | Filtered public matches and links |
| `revel.getEvent` | `{"eventId":"<uuid>"}` | One public fixture |
| `revel.listTiers` | `{"eventId":"<uuid>"}` | Listed offers and a link to Revel |

**Capabilities → Request review → Approvals** controls publication. This is owner confirmation. It does not enforce a second approver. Disconnection clears publication and expires pending changes. Existing agent grants can resume if you publish them again. Revoke keys for permanent removal.

Use **AI agents** to issue one limited key per server client. Store it in a server secret manager. The key is displayed once. Choose a 1, 7 or 30 day duration. Discovery and execution require both publication and a matching agent grant.

```sh
curl -fsS -H "Authorization: Bearer $ANF_KEY" https://console.anf.eh4.me/v1/capabilities
curl -fsS -H "Authorization: Bearer $ANF_KEY" -H "Content-Type: application/json" \
  -d '{"capability":"revel.listEvents","input":{"query":"M01"}}' \
  https://console.anf.eh4.me/v1/invoke
```

## Connect an authenticated API or create a form

Open [Workflows](https://console.anf.eh4.me/#workflows) for authenticated reads and owner-approved submissions. See [the Community workflow guide](WORKFLOWS.md) for supported schemas, credential handling and recovery.

## Connect a public API without writing code

1. Enter your website or specification URL on **Overview** or in **API importer**, then select **Discover API**. [Review discovery limits and troubleshooting](API-DISCOVERY.md). You can also use **Try sample API** or **Upload OpenAPI JSON instead** with an OpenAPI 3.0 or 3.1 JSON document under 3 MB. Strip secrets from URLs, paths, titles and descriptions first. Importing creates a disabled draft. Reimport older inventory-only drafts for mapping.
2. In **Select operations**, check the application ID, public HTTPS base URL, and each selected GET path. Include any common prefix once. Select the inputs you want to expose. Every selected field is required at invocation and is supplied as a string, even for integers and booleans.
3. In **Configure response**, choose the collection path and visible fields. For `{"data":{"items":[{"name":"Arena","city":{"name":"Riyadh"}}]}}` use `data.items` and `name, city.name`. Leave the path blank for a root array or single object. The preview uses example values. Field suggestions come from supported response schemas. Only selected scalar data is returned.
4. Expand **Appearance** to change the layout. Optionally [add related data from another GET](API-DISCOVERY.md#add-related-data-from-another-get). Use **Test API** to check real public fields, then continue to **Review and publish**. Confirm that these reads are public, side-effect free and suitable for the agent. Click **Request publication** and review the full mapping in **Approvals**. Reject any unexpected destination, argument or field. The review freezes the combined SDK policy and connector configuration. Publication takes effect in the console gateway without a redeploy.
5. Go to **Applications → Try in Playground**. For the sample choose **Find a post**, enter `1` and press **Run**. The selected fields should appear. This sends a GET to JSONPlaceholder. Never enter personal information or secrets. For external clients use **AI agents** to grant just the selected read, then inspect discovery and the audit log.
6. Use **Edit mapping** to change reads or **Unpublish** to remove the app from discovery. Approve the change. Either action clears prior grants for this app and revokes keys that have no remaining grants. Other apps retain their grants. Changing the application ID requires unpublishing first. Removing the draft is a separate step.

### Public connector limits

- The staging owner is responsible for destination trust, safe GET semantics, permitted use of the data and resisting instructions that may appear inside third-party text. Only connect APIs you trust and are authorized to use. Owner confirmation is not independent review.
- Up to 12 GET operations per application. Simple path segments, path arguments and query parameters only. Choose up to 12 scalar inputs per GET. [Anonymous review](API-DISCOVERY.md#test-a-read-before-publication) requires explicit confirmation and a successful credential-free test for optional authentication candidates. Other secured operations, request bodies, header credentials, callbacks and unresolved parameter references stay disabled. No runtime-supplied URL, forwarded cookies or bearer credentials. Use the separate workflow designer for supported service credentials and controlled POST operations.
- HTTPS on port 443 with a public IPv4 destination checked on each call. The reader tries a checked public address first. [Automatic Coolify routing](COOLIFY.md#automatic-https-routing) can use the trusted proxy on a TCP connection timeout. Both routes verify the approved hostname. No redirects. Only HTTP 200 JSON with identity encoding is accepted. Limits are 9 seconds, 512 KiB, 50 rows, 8 scalar fields and 500 characters per string. If results fail, check the base path, required inputs, HTTP status, root collection and selected fields. Use external egress controls and an independent domain allowlist before any production rollout.
- The console and its server-facing endpoint share the same runtime and audit log. Importing public reads does not extend the separate standalone host or the reviewed Revel adapter.

### Security boundary

The Revel adapter keeps ticket issuance, payment, transfer, account access and staff actions in Revel. The audit log records operations and outcomes. It is local and has no tamper-proof archive.

## Operating the service

Coolify runs the separate `anf-console` service on `localhost` in ANF staging. Keep one replica. The `anf-console-data` volume holds the SQLite databases, including policy, agent digests, sessions, quotas and audit history. Preserve this volume on upgrades. The automatic recovery set captures the admin database. The short-lived quota database starts fresh in the offline recovery procedure. See [Operations](OPERATIONS.md) for pairing, recovery and rollout checks.

The service needs outbound access to npm at startup. The workflow installs locked dependencies with lifecycle scripts disabled and runs application code as the unprivileged Node user. Check `/health/live` for the revision and connection flag. This flag is saved configuration, not a live upstream check. Check `/health/ready` for the latest monitored Revel search when that capability is published. Run a Playground search after maintenance to test the user journey.

Run `node --test console/test.mjs console/*.test.mjs` on Node 24 after `npm ci --ignore-scripts`. The Console UI checks workflow runs Chrome against a fixture service and verifies the mobile overview. Set `CHECK_SAMPLE=1` for an optional public sample invocation in a disposable workspace. The SDK regression workflow covers the independent core. The staged owner account can enroll an authenticator. Production still requires enforced organizational identity, role separation, independent security review, off-host recovery, external monitoring and realistic capacity testing.
