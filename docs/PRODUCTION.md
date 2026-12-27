# ANF production assessment and release procedure

**Decision on 27 December 2026** — Keep ANF2 in controlled evaluation. The service is healthy. The initial owner key is still in use, and live production acceptance remains open. This assessment covers the ANF Community source, the ANF2 managed console and its public directory. It does not certify an independent deployment, third-party application or payment processor.

## Findings and changes

| Area | Evidence and disposition |
| --- | --- |
| Identity | ANF2 reports owner MFA and enforcement enabled. The initial key remains a blocker. Rotate in Settings with the current key and a fresh code. Save the one-time replacement in the owner's password manager, verify a second login, then close obsolete sessions. Keep credentials out of tickets, chat and logs. |
| Delegation | ANF2 has no external delegation issuer. This is separate from MCP OAuth. Keep delegation disabled unless a real issuer has been approved. Set `ANF_REQUIRE_DELEGATION=1` when delegated access is required. The readiness check then flags an absent issuer. Confirm issuer, audience, agent, tenant boundaries and revocation with the intended identity provider before use. |
| Provider scope | One outbound API origin was configured on ANF2, with zero destinations outside policy. Preserve exact origin review, narrow projections and least-privilege grants. The console has one workspace owner. Isolate unrelated operators in separate workspaces. |
| Cards | One studio now covers native cards and API formatting. Approved data and action mappings are checked on publication. Runtime filtering removes actions outside the viewer's grant. Recovery failure blocks new card publication and MCP access. Native QR and confirmation controls remain provider-specific. |
| Recovery | ANF2 reported a verified audit chain and local encrypted snapshot. The test suite exercised restore into a clean directory, rejected corrupt backups and checked writes after recovery failures. A production off-host restore, separate key escrow and agreed recovery targets still need evidence. |
| Operations | Zero uncertain or dispatching submissions and zero recent server errors at inspection. This is a point-in-time observation. The console now reports MCP and OAuth counts separately. Configure independent monitoring and test paging before launch. |
| Delivery | Change verification runs on pull requests and main. It checks the packaged consumer, browser workflow, protocol tests, provider contracts, dependencies, image and Compose recipe. The obsolete RC3 release workflow was removed. Release candidates remain evaluation builds. |
| Discovery | ANF2 returned the same Revel listing through public REST, MCP and A2A. A directory result never grants access. Client installation and discovery behavior remain host-specific. |
| Transactions | The Revel listing and free-ticket integration are demos. Resale and transfer are simulations. Validate production inventory, ownership and reconciliation separately. No live payments or ticket fulfillment were tested. |

## Verification evidence

The local Node 24 run passed 107 SDK and deployment checks, 110 console checks including the optional public sample, the ChatGPT example, four Python provider contracts and a Chrome run of the private ticket fixture with the card editor. The browser run is a separate execution of a test fixture. The dependency audit reported zero known vulnerabilities at the time of testing.

The synthetic release run processed 1,440 mixed requests. The write scenario produced one confirmed effect across 32 concurrent duplicate requests and no additional effects on two retries after reopening storage. A separate 3,200-read local run recorded 7.99 ms p95 and 14.42 ms p99. The scoped HTTP quota run accepted 90 reads and returned 429 on the next one. These are local fixtures and do not estimate live provider capacity.

## Before routing production traffic

1. Pin the reviewed commit and image digest. Keep the matching previous image and record the existing database, audit checkpoint and configuration identifiers. Preserve all three volumes. Never initialize an empty replacement over an existing workspace.
2. Run the checks below in a clean checkout. Open **Readiness → Verify integrity** and **Export report**. Resolve all automated blockers and review the timestamp, revision and observation window. If the revision is absent, obtain it from the deployment log. A routing probe alone cannot approve a release.
3. Restore a retrieved off-host snapshot using the separately escrowed key on an isolated host. Follow [operations](OPERATIONS.md). Verify the independently retained checksum and signing fingerprint, expected revocations and recovery duration. Keep restored credentials and provider traffic isolated.
4. Obtain independent security and privacy review. Record data retention, support contacts, ownership, allowed clients, incident response and provider acceptance. For delegated access test two unrelated accounts. Verify that private tickets and approval handles do not cross accounts.
5. Exercise representative concurrent traffic and provider failures in an isolated environment. Set capacity and latency limits from this evidence. Test alerts on readiness failure, backup age, denials, server errors and uncertain writes. Confirm the on-call responder can roll back.
6. Deploy one console replica. Test a new ChatGPT session with synthetic records and compare the provider result, card and audit trail. OAuth sessions are process-local by default. Reconnect after restart and refresh cached tools after a widget change.

### Repeatable commands

Run from the repository root with Node 24, npm, Chrome, Python 3 and Docker.

```sh
npm ci --ignore-scripts
npm run verify
npm run test:cards
python3 -B -m unittest discover -s integration/revel-booking
npm audit --omit=dev --audit-level=high
docker compose config --quiet
docker build -t anf-console:check .
```

Use `CHECK_SAMPLE=1 npm run test:console` to include the network-dependent public sample. For isolated benchmarks after building the SDK, run `node scripts/load.mjs` and `node scripts/benchmark-reads.mjs`.

Check a managed deployment from a trusted operator machine. Omit the query and ID for a console without a public directory. A query checks one page and uses public directory metadata only.

```sh
node scripts/smoke.mjs https://anf2.eh4.me Revel revel.tickets
```

### Stop and recover

Pause affected grants and external traffic on a scope leak, unverified backup, audit failure, unexplained write or duplicate provider effect. Preserve the audit chain and operation records. Reconcile outstanding submissions with the provider before retrying. For a layout regression, load a previous Card Studio version as a draft and publish it. For a binary regression, redeploy the previous compatible image with the original mounts. Never overwrite current claim records with a stale snapshot. Re-run readiness, smoke checks and the affected journey before restoring traffic.

## Release review procedure

Keep the test environment on ANF_ENVIRONMENT=test. Never promote the evaluation database or list the test directory. Use a separate deployment with new secrets, storage and production provider agreements. Follow the [provider pilot](PROVIDER-PILOT.md), [monitoring and recovery guide](OPERATIONS.md) and [session policy](MCP.md#optional-session-continuity). The external listing remains deferred pending a production decision and separate owner approval.

Export a fresh Readiness report and run `node scripts/release-review.mjs anf-readiness.json review.json` offline on the selected build. This is a record-completeness check. It performs no deployment and cannot authenticate the reviewer. Verify the original signed evidence outside ANF. The release owner must review it independently before any launch.

Create a private review.json with origin, full commit in revision, scope (read or transaction) and an evidence object. Every evidence entry needs outcome set to pass, a reviewer identifier, an ISO date and a short reference to the restricted evidence register. Do not put secrets or personal records in the file. The export must be under an hour old. Review evidence expires after 30 days.

| Evidence key | Acceptance record |
| --- | --- |
| owner | Owner rotation, second login and recovery access |
| security | Independent security review and disposition of findings |
| privacy | Data flows, storage, retention, consent and deletion review |
| support | Support, terms, escalation and accountable operator |
| isolation | Separate organizations, revoked agents and account boundaries |
| restore, escrow | Recovery time and lost updates measured on another host with separately retrieved key |
| paging, rollback | Responder acknowledges outage and recovery, previous build restored without losing writes |
| capacity | Sustained traffic, provider failures, latency and quotas measured against agreed targets |
| onboarding | Independent developer completes the pilot |
| provider | Provider signs off on scopes, contracts and actual service behavior |
| receipts, duplicates, reconciliation, reversal | Transaction scope only. Require provider-side proof for each scenario and payment settlement evidence if applicable. |
