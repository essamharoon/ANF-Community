# ANF Community 1.0.0-rc.4

Use this release candidate for evaluation with synthetic data. The source checkout includes the console, sample applications and test suite. The npm package contains the SDK and CLI.

See [the production assessment and release procedure](PRODUCTION.md) for current source verification, deployment checks and outstanding evidence.

## Install from source

Use Node.js 24 with npm. See the [installation guide](INSTALL.md) and [protocol examples](INTEROPERABILITY.md).

```sh
npm ci --ignore-scripts
npm run community:check
npm run demo:apps
```

## Verify the SDK

From a clean checkout with dependencies installed, run the following checks.

```sh
npm run check
npm run test:channel
node --test console/test.mjs console/*.test.mjs
npm run test:chatgpt
npm run demo:protocols
npm run validate:rc
npm audit --omit=dev --audit-level=high
npm pack --ignore-scripts
node scripts/consumer.mjs anf-community-sdk-1.0.0-rc.4.tgz
```

Install the tarball from its local path with npm. Once the registry lists this exact version, you can also use `npm install --ignore-scripts @anf-community/sdk@1.0.0-rc.4`. The intended npm tag is `next`.

The console ships with an RC2 interface fallback. Undo keeps workspace data and does not reverse external actions. See [release controls](INTEROPERABILITY.md#console-releases).

## Production approval remains open

| Owner | Evidence needed before live use |
| --- | --- |
| Application owner | Confirm real issuer, consent, delegation, object ownership, revocation and boundaries with two independent tenants. Verify the intended administrator can sign in with MFA and recover access. |
| Operations | Limit ingress, configure key escrow and independent audit checkpoints. Trigger alerts for denied traffic, audit failures, storage exhaustion and uncertain writes. Verify receipt by the on-call operator. |
| Reliability | Exercise realistic payloads and sustained traffic against a representative isolated deployment. Agree latency, recovery time and recovery point targets. Test rollback and an approved off-host restore. Single-host SQLite tests do not establish multi-replica safety. |
| Security | Obtain an independent assessment, resolve findings and review signing, provenance, locked dependencies and retention. |
| Integration owners | Test a native ChatGPT session before claiming native support. Keep payment providers in sandbox until separately approved and reconciled. |

Stop traffic on a scope leak, missing evidence, duplicate effect or unexplained write. Preserve the data volume, claim records, revocations, audit checkpoints and keys. Revert to the last approved compatible image with writes disabled, verify the audit chain, reconcile uncertain requests against the backend and require an owner decision before resuming. See [Operations](OPERATIONS.md).
