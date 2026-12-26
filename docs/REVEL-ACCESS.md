# Account access in the Revel connector

Public events are anonymous upstream reads. Agent credentials and published capabilities are still required for MCP. Each fan links a separate account. No owner credential may back a shared Revel workflow. Disable any retired credentials, revoke obsolete grants, refresh the gateway revision and reconnect after updating.

| ANF_REVEL_MODE | Account linking |
| --- | --- |
| public | Disabled |
| verified (default) | Requires a reviewed manual client, exact HTTPS callback, provider approval and fan consent |
| private | Also requires explicit client ID approval by the provider |

Managed consoles require owner MFA for personal account access. Removing MFA suspends fan access. Set ANF_REVEL_CLIENT_ID to the public registration ID. Link only the dashboards that the provider has approved. A mismatched mode, absent registration or unavailable policy service keeps personal reads off. Use AI Connect → Explore services → Check Revel OAuth before linking. The check confirms the registration only. It does not validate individual consent.

## Provider contract

Stock Revel does not implement this extension. Install provider enforcement first. The connector requires GET /api/anf/access?client=CLIENT_ID at the approved Revel API origin. The request carries no bearer. Serve a non-cacheable JSON decision over HTTPS, for example

```json
{"version":2,"client":"reviewed-client","callback":"https://console.example.org/oauth/revel/callback","mode":"verified","verified":true,"allowed":true,"dashboards":["tickets"]}
```

The allowed dashboard keys are tickets, invitations, rsvps and invoices. Return only approved keys. A negative response can contain just version 2 and verified false. ANF rechecks the decision before redirect, code exchange and each personal read. It also checks the agent and the set selected at consent.

The provider must independently require an active staff-reviewed registration and the exact redirect URI, enforce PKCE S256 and consent, and restrict the token to approved dashboard GET requests at its own audience. Reject other account routes and offline grants. Stock me:read is broader than the selected tools. Never emulate approval with a static JSON response. Leave unrelated identity-only apps on the normal provider policy. Revoke grants when changing the registered owner, domain or access list.

The provider controls its own registrations. Community code alone cannot establish the integrity of another deployment or override an upstream grant. Keep deployment secrets and policy allowlists outside source control.
