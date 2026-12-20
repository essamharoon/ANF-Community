# ANF and ContextForge local integration

Run from the repository root with Node 24, Python 3.12 and uv.

```sh
npm ci
npm run check
uv venv --python 3.12 .venv
uv pip install --python .venv/bin/python mcp-contextforge-gateway==1.1.3
.venv/bin/python integration/contextforge.py
```

The IBM ContextForge package runs separately under uvicorn. No upstream source is bundled. The script creates a temporary SQLite database and a short-lived local administrator token to register and exercise the gateway. Only this disposable process allows localhost upstreams. Both servers bind to IPv4 loopback. Use synthetic data only.

The test sends JSON-RPC tools/call to ContextForge, which calls ANF over MCP Streamable HTTP with a separate random bearer token. ANF binds that token to a fixed reader in examples/contextforge.ts. Only booking.listSlots is advertised. The gateway normalizes this to anf-booking-listslots. The fixture returns t1-slot-1 for 2026-12-18 and rejects a malformed date.

The direct test in test/http.test.ts also attempts a forged writer credential and checks denial, audit and zero bookings. Gateway discovery filtering and ANF authorization are separate checks. This demo does not propagate individual user identities, validate production RBAC, enable real bookings or measure integration effort.
