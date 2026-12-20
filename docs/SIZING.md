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

## Scaling reads managed by the console

Use [combined Compose](SYNC.md) for a single SQLite console and stateless gateway workers sharing PostgreSQL. The console benchmark excludes gateway workers and PostgreSQL. Budget separately for each worker and its connection pool. Load test the published reads with representative response sizes, database latency and peak traffic.

## Configuring the standalone gateway

For an API without local persistence, deploy the [PostgreSQL gateway](GATEWAY.md) separately. Its agent credentials and reviewed host module are independent of the console. The sizing figures above do not include PostgreSQL or additional gateway workers.

| Decision | Console | Standalone gateway |
| --- | --- | --- |
| Capacity | Resize one service | Set concurrency with `ANF_MAX_CONCURRENT` and budget RAM for workers |
| Scale up and down | One instance | Enable `ANF_AUTOSCALING=true` with PostgreSQL. Bound the count using `ANF_MIN_REPLICAS` and `ANF_MAX_REPLICAS`. |
| Traffic policy | Embedded fixed quotas | Use shared PostgreSQL quotas such as `ANF_READS_PER_AGENT_PER_MINUTE` |
| Across machines | Unsupported | Deploy a stateless instance per container with the [Cloud Run renderer](GATEWAY.md#scale-across-machines-with-cloud-run) |

For steady low demand, start with one process on existing infrastructure. Local scaling adds workers within the same container. For intermittent traffic, Cloud Run can scale containers to zero if cold starts are acceptable. Budget for the database, logs, network traffic, backups and deployment overlap. Test sustained traffic with your own upstream services. Monitor successful calls per second, p95 and p99 latency, HTTP 429 and 503 rates, database saturation and cost per successful call.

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

In the console only, the [outer HTTP guard](../console/security.mjs) also caps non-health traffic at 3,600 requests per minute per process and ordinary traffic at 360 per IP per minute. Authentication and sensitive operations have tighter limits. A larger VM cannot raise these policy ceilings.

A single agent can make at most 3,888,000 reads over 43,200 full minute buckets. Ten million reads in 30 days exceeds that ceiling. Across agents the average fits within one tenant's read quota, but ten million in a day exceeds it. A quota is an upper bound, not a throughput guarantee. No ten-million-call load test was performed.

## Reproduce the read quota check

From a checkout with Node.js 24, run `npm ci` and `node scripts/benchmark-reads.mjs`. The script starts an isolated loopback console, imports a sample OpenAPI operation, approves it, issues a temporary agent key and invokes it sequentially within one quota minute. It verifies the result of each successful read and removes the temporary workspace. The upstream is an in-process fixture. This separate test ran on the native Linux host with Node.js 24.22.3 pinned to one logical CPU. It returned 90 successful reads followed by HTTP 429 on request 91. It measures quota enforcement and does not establish maximum throughput.
