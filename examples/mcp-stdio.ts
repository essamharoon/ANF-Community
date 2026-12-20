import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createMcpServer } from '../src/protocols/mcp.ts';
import { fixture } from './booking.ts';
// Explicit local demo, always read-only; no remote identity or write credential.
const f=fixture();
await createMcpServer(f.runtime,'reader').connect(new StdioServerTransport());
