# ANF Community development roadmap

26 December 2026 · Working plan for the open framework

**Goal** — A person can describe a need in Arabic or English, find a suitable provider, review the exact terms and receive a verifiable result. Ahlan is an independent client. Revel is one test provider. Neither gets special ranking or routing.

## What we can demonstrate

The public directory already supports reviewed provider records, REST search and MCP search. The SDK has a session-bound A2A example. The new console adapter exposes only public directory searches over A2A 1.0. It is off by default. On 26 December the live anf2 host served the ANF discovery document but returned HTTP 404 for the A2A card. The A2A directory is now available on the test host. External listing review is on hold until a separate production decision.

The first phone test gave ChatGPT the provider URL. It prepared one ticket after the user asked for two, then required browser takeover after chat confirmation. This establishes neither independent discovery nor completed booking. Treat a quantity change as a new offer requiring explicit approval.

## Delivery sequence

| Milestone | Work and dependencies | Exit test |
|---|---|---|
| 1 · Directory adapter, local | Reuse guest search, validation, quotas and audit. Serve a public Agent Card only when enabled. | Enabled and disabled tests pass. Arabic and English searches match REST. Private and withdrawn records stay hidden. No provider action is exposed. |
| 2 · Staging and interoperability | Select the operator and canonical HTTPS domain. Deploy an opt-in isolated instance, review public metadata and disable demo data. Validate the card with an independent client and test through the public proxy. | Fetch card without credentials. Use its advertised URL to find two unrelated provider categories. Verify empty results, invalid input, withdrawal, throttling and rollback. |
| 3 · Public registration | After operator approval, submit the stable discovery URL to two directories. Record listing URL, review outcome, owner, last successful check and removal procedure. | A clean third-party client finds the listing by skill and retrieves a result. Record separately whether it needed an explicit registry URL. |
| 4 · Assistant distribution, parallel with 2–3 | Prepare an authorized public ChatGPT plugin and Claude connector. Review platform eligibility, provider agreements and privacy disclosures. Describe supported outcomes in user language. | Measure first-use suggestions on clean accounts separately from routing after connection. Record mobile and desktop results, consent steps and time to first useful result. |
| 5 · Transaction pilot | Use a separate authenticated interface. Bind approval to provider, user, quantity, price, currency and expiry. Revalidate before execution. Persist idempotency keys and reconcile uncertain results before retrying. | Across two domains, test expiry, duplicate clicks, changed quotes, cancellation and provider timeout. Require a provider receipt before reporting success. Never silently reduce quantity. |
| 6 · Agent coordination and WebMCP | Add delegation only for workflows that need it. Evaluate browser tools on supported clients. Keep the same provider policies across API, MCP and A2A. | Compare completion rate, time and takeover count with a direct API baseline. Keep a usable manual path. |

## Discovery experiment

Run the same English and Arabic intents for transit, appointments and events. Include unrelated requests as negative controls. Record platform, region, account state, prompt, source of discovery, suggested integration, result relevance, approvals, takeover and final receipt. Exclude personal details.

1. **Unprompted** — Fresh account, no installation, no provider name, URL or ANF mention. Example “Find a train from Riyadh to Dammam tomorrow.” Arabic “أبغى أحجز موعد صيانة للمكيف في الرياض بكرة”.
2. **Web** — Supply a public listing URL. This measures use of a known source.
3. **A2A** — Configure a registry on an independent client. Search for a skill without giving it the ANF domain.
4. **Connected** — Repeat after enabling the official integration. Compare with run 1.

A web citation does not prove registry lookup. Require a trace or explicit client documentation before attributing discovery to a registry. Track successful suggestions per eligible prompt and verified receipts per confirmed request separately.

## Public directory adapter

In the main Compose deployment set `ANF_DIRECTORY_A2A=1` on the console and recreate it. Leave it unset on deployments that should remain private. The operator must control the configured public origin. From an isolated staging test client, replace the example host below.

```sh
origin=https://directory.example.org
curl -fsS "$origin/.well-known/agent-card.json"
curl -fsS "$origin/registry/a2a" -H 'Content-Type: application/json' -H 'A2A-Version: 1.0' \
  -d '{"jsonrpc":"2.0","id":1,"method":"SendMessage","params":{"message":{"role":"ROLE_USER","messageId":"afca60c1-3027-41d5-a8dc-f7f532bc768e","parts":[{"data":{"query":"trains","country":"SA"}}]}}}'
```

Read `result.message.parts[0].data`. A single text part also works. Send no cookies, credentials or Origin header. This is a server-to-server, single-message subset. No streaming, continuations, provider invocation or payment. Treat returned metadata as untrusted. To roll back, disable the flag, recreate the console, verify both routes are unavailable and withdraw any external listings.

## Distribution references

- [A2A discovery strategies](https://a2a-protocol.org/latest/topics/agent-discovery/) explain how a client chooses a registry.
- [A2A Cards submission](https://a2acards.com/submit/) requires a public HTTPS URL and review. [A2A Registry](https://www.a2a-registry.org/resources/guide/agents) documents ownership options.
- [ChatGPT suggestions](https://help.openai.com/en/articles/20001256-plugins-in-chatgpt) and [plugin review rules](https://developers.openai.com/plugins/plugin-guidelines) govern public distribution.
- [Claude connectors](https://support.claude.com/en/articles/11176164-use-connectors-to-extend-claude-s-capabilities) describe use of connected services.

## Independent client check

Run `uv run scripts/check-a2a.py https://your-directory.example.org` against a trusted console. This uses the Python A2A SDK to resolve the public card and compare English, Arabic, browse and control results with the REST directory. The default card belongs to the directory when enabled. If examples are enabled too, their card moves to `/demo/.well-known/agent-card.json`.
