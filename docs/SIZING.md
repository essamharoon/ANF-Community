# ANF Community sizing and scaling

## Scope of the server test

The test targets the single-instance Community console and its embedded API at [revision 44cc217](https://github.com/essamharoon/ANF-Community/tree/44cc217e5da82cc68d5484d1d95cde05edaded59). The results describe a small, initially empty evaluation workspace. They exclude the Docker daemon, image builds, Coolify, reverse proxy, browser, external application, AI model and other services on the host.

## Measured results

**Start with 1 vCPU and 512 MiB for a small console evaluation.** This is the smallest allocation tested across a restart. The short test required verified backup readiness, sign-in, a settings change and at least ten successful authenticated console state reads. Each row uses one emulated vCPU, no swap and a fresh 5 GiB virtual disk.

| Guest RAM | Result | Peak service cgroup memory | Data, vault and snapshot space after initial reads |
| --- | --- | ---: | ---: |
| 128 MiB | No readiness within 4 minutes of host time | Unavailable | Unavailable |
| 256 MiB | Passed 10 reads | 173.8 MiB | 588 KiB |
| 512 MiB | Passed 100 reads, restart and 100 more reads with the saved setting | 174.3 MiB | 948 KiB |
| 1 GiB | Passed 10 reads | 196.6 MiB | 588 KiB |

The smallest passing guest was 256 MiB. No out-of-memory kill occurred in the passing service cgroups. The timeout alone does not establish an out-of-memory failure. Initial attempts at 256 MiB and 1 GiB exhausted a shorter readiness polling window under emulation. Both passed when allowed up to 240 polls. These are single runs with different workload lengths. The peak includes file cache and can vary with available memory. The storage column measures the three application directories only.

No full Coolify host minimum, smallest possible disk or production throughput was established. The 200 reads checked the administrator console. The agent API was tested separately below.

## How to repeat the sizing check

Use a disposable Linux guest with a single virtual CPU, swap off and a fresh 5 GiB ext4 virtual disk. Test each RAM allocation independently. The run here used QEMU 10.0.13 software emulation, Linux 6.12.117 x86-64 and a minimal BusyBox userspace. The guest ran Node.js 24.24.0 and the application files extracted from the built Docker image in a chroot as UID 1000. The Docker daemon and build ran outside the guest. The filesystem contained only the runtime files needed by the guest. The 5 GiB disk is a tested allocation, not a minimum disk requirement for a full server.

1. Build the root Dockerfile. Use the image's Node binary, runtime libraries, dependencies and `/app` directory. Mount fresh private directories at `/data`, `/vault` and `/snapshots`. Keep these mounts across a restart.
2. Put the launcher and its descendants in a fresh cgroup v2 with the memory controller enabled. Set `NODE_ENV=production`, `COOLIFY_URL=https://console.example.org` and a random, private 64-character alphanumeric `ANF_CONSOLE_ACCESS_KEY`. Run `node scripts/coolify.mjs --auto` from `/app`.
3. Use a separate loopback client outside the service cgroup. Wait for `GET /health/ready` on port 8080 and require `backupVerified: true`. Use JSON POST requests with the configured Origin. Sign in via `/admin/login`, preserve the session cookie, save a theme via `/admin/theme` and check the new headline on each sequential `/admin/state` response.
4. Capture `memory.peak` and `memory.events` in the service cgroup and allocated space with `du -sk /data /vault /snapshots`. Memory includes the supervisor, server and charged file cache. The guest OS and client also compete for the fixed guest RAM. Emulation timing is unsuitable for production latency estimates.

The console's maintenance check reports unhealthy when free space on the data filesystem drops below 64 MiB. Allow additional space for database growth, audit history, encrypted snapshots, image layers and build caches. Measure those with your actual retention settings.

## Running as a service

The default [Compose service](../docker-compose.yaml) restarts unless explicitly stopped. Run one instance. Keep the same project and the same three volumes. Before changing CPU or RAM, verify a backup and schedule a short interruption. Stop the existing writer, change its resource allocation or resize the VM, then start it again. Check both health routes, confirm `backupVerified` and verify sign-in and saved state. Revert the resource allocation if checks fail. Shrinking RAM under load can cause an out-of-memory termination.

The console uses SQLite for workspace state, sessions, permissions, agent credential digests, audit records and quota counters. There is no PostgreSQL switch in the default console. Independent replicas would disagree on state and limits. Sharing the volume over a network filesystem does not solve that problem.

For a deployment without SQLite, the [hybrid SDK](HYBRID.md) lets a host supply identity, authorization, audit and quota providers. Write operations additionally need atomic claims and single-use approvals. Scaling horizontally requires consistent policy versions, shared revocation and quota enforcement, durable audit storage, readiness checks and graceful draining. Increasing the replica count of the console is unsupported.

### Which settings control scaling?

| Decision | Current behaviour | Recommended for a multi-replica gateway |
| --- | --- | --- |
| CPU and RAM | Operator resizes a single service | Choose a tested per-replica size |
| Replica count | Keep the console at one | Let the platform scale between operator-defined minimum and maximum counts |
| Concurrent work | Embedded gateway sets `maxConcurrent` to 24 | Configure the SDK host per instance and match the platform concurrency target to load tests |
| Traffic policy | Embedded gateway uses local fixed quotas | Share a quota provider across replicas and manage tenant allowances separately from capacity |

Keep the default install free of required tuning. For an always-on gateway, keep at least one warm replica. Use an upper bound to limit compute spend and protect downstream services. A replica cap cannot guarantee a total bill. A fixed replica count offers predictable capacity but requires manual changes. An autoscaler adds or removes instances based on demand and takes time to react.

### Optional environment settings for a custom SDK host

The following example belongs in a developer's own [hybrid host module](HYBRID.md). The default console does not read these example variables. The host can read optional environment settings at startup, validate them and pass them to the SDK. Keep the policy digest and other reviewed providers in the host configuration.

```js
function positiveInteger(value, fallback) {
  if (value === undefined || value.trim() === '') return fallback
  if (!/^[1-9][0-9]*$/.test(value) || !Number.isSafeInteger(Number(value))) {
    throw new Error('Expected a positive integer')
  }
  return Number(value)
}
const maxConcurrent = positiveInteger(process.env.ANF_MAX_CONCURRENT, 24)
const readsPerAgent = positiveInteger(process.env.ANF_READS_PER_AGENT_PER_MINUTE, 90)
```

Pass `maxConcurrent` to `createHybrid` and apply `readsPerAgent` in the host's quota provider. Keep tenant and user limits in force. Invalid values should stop startup. A change needs a restart of the host. Configure minimum and maximum replicas in the hosting platform or its deployment template. Environment variables inside a running process cannot independently launch containers.

### Cost-conscious path to automatic scaling

The following is a proposed architecture. The default Compose install does not provision it.

1. Keep the administration console on one instance. Publish versioned, reviewed policies to a separate agent gateway. Serve agent requests directly from the gateway so they do not pass through the console on every call.
2. Start with read-only operations. Use one PostgreSQL database for shared grants, revocation, atomic rate limits and audit records. Bound each replica's connection pool and cap aggregate connections. Check authorization on every request and fail closed if the shared state is unavailable.
3. Keep one gateway on existing infrastructure for steady low demand. For intermittent traffic, consider managed containers with a zero minimum if cold starts are acceptable. Budget for the database, logs, network traffic and backups even at zero replicas. Add caching or a queue only when measurements show a need.
4. Before enabling more replicas, verify that an access revocation takes effect across instances, competing requests respect the same quota and a failed provider denies access. For writes, implement shared atomic claims, approval consumption and recovery from uncertain results before enabling retries.
5. Test realistic bursts, sustained load and failure recovery. Track successful calls per second, p95 and p99 latency, HTTP 429 and 503 rates, database saturation and cost per successful call. Set replica limits against both the database and downstream service capacity.

## What ten million agent calls means

| Time window | Average calls per second | Average calls per minute |
| --- | ---: | ---: |
| 30 days | 3.86 | 231.48 |
| 24 hours | 115.74 | 6,944.44 |
| 1 hour | 2,777.78 | 166,666.67 |

These are arithmetic averages. Size for bursts, upstream latency, response sizes and the distribution of tenants, agents and end users.

The [embedded gateway](../console/server.mjs) allows up to 24 concurrent operations. It applies [fixed one-minute quotas](../src/quota.ts). The first applicable limit reached wins.

| Operation | Per tenant | Per agent within tenant | Per user when present |
| --- | ---: | ---: | ---: |
| Discovery | 300 | 60 | 30 |
| Read | 600 | 90 | 60 |

The [outer HTTP guard](../console/security.mjs) also caps non-health traffic at 3,600 requests per minute per process and ordinary traffic at 360 per IP per minute. Authentication and sensitive operations have tighter limits. A larger VM cannot raise these policy ceilings.

A single agent can make at most 3,888,000 reads over 43,200 full minute buckets. Ten million reads in 30 days exceeds that ceiling. Across agents the average fits within one tenant's read quota, but ten million in a day exceeds it. A quota is an upper bound, not a throughput guarantee. No ten-million-call load test was performed.

## Reproduce the read quota check

From a checkout with Node.js 24, run `npm ci` and `node scripts/benchmark-reads.mjs`. The script starts an isolated loopback console, imports a sample OpenAPI operation, approves it, issues a temporary agent key and invokes it sequentially within one quota minute. It verifies the result of each successful read and removes the temporary workspace. The upstream is an in-process fixture. This separate test ran on the native Linux host with Node.js 24.22.3 pinned to one logical CPU. It returned 90 successful reads followed by HTTP 429 on request 91. It measures quota enforcement and does not establish maximum throughput.
