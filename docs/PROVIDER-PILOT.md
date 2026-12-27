# Provider pilot

Use disposable data. Run `node --test console/team.test.mjs` from a Node 24 checkout after `npm ci --ignore-scripts`. This creates two temporary consoles and a simulated library API. It imports an OpenAPI operation, approves the read, saves a draft, publishes as owner, invokes the read and revokes it. It checks Arabic output, hidden fields and cross-workspace denial. No provider credentials are needed.

## Prepare one isolated workspace per organization

Use a private machine and a separate directory outside the checkout. For example, replace the example origin with your approved console host.

```sh
node scripts/workspace.mjs library https://library.example.org "$HOME/anf-library" editor=designer viewer=qa
```

The command creates a new private directory and never deploys. Move each initial key in initial-keys.json into an approved password manager and remove the temporary copy after verification. The environment file contains digests. Never commit these files. Use a unique slug, hostname, credentials, storage prefix, database and volumes per organization. Never reuse an existing Compose project. Keep independent organizations on separate trusted infrastructure where required.

Use [manual installation](INSTALL.md) with docker-compose.manual.yaml and the generated workspace.env. Supply the file with Compose --env-file and use the same project name on every run. Configure HTTPS ingress, restrict allowed API origins and verify the three empty volumes before enabling ANF_INITIALIZE=1 for the first start only. Reset it to 0 immediately. Enable owner MFA and rotate the initial key. Keep the owner key private.

ANF_CARD_TEAM is an optional JSON array of objects with id, role and digest. Use the SHA-256 hex digest of each independent random access key. The owner keeps exclusive publishing and administrative access. An editor can save a shared draft. A viewer can preview and experiment locally. Both can see every card definition and approved binding in this organization. Never give these roles to unrelated providers. Team sessions expire after 30 minutes and are canceled by owner session revocation or a restart. Remove a member from the environment and restart to suspend their access. These roles use individual keys only. Require an organizational MFA gateway for a real pilot.

## Independent operator exercise

1. Have a developer who did not build ANF start from an empty test installation. Record elapsed time, version and where assistance was needed.
2. Import a test OpenAPI document with GET /books returning a list of title, author and a private field. Publish only title and author. Approve the reviewed origin and verify the private value is absent.
3. In Card Studio, choose the read and try Summary template or Details template. Select a block and choose Show block when. Preview a missing field and a present field. The editor keeps conditional blocks selectable. Preview and live cards evaluate their conditions. Visibility is never access control.
4. Save as editor. Verify that neither viewer nor editor can publish. As owner inspect the exact draft, publish it and reload. Verify a fresh client sees the new version.
5. Grant a short-lived read key, exercise the API and verify another workspace rejects the same credential. Revoke it and verify the original workspace rejects it as well.
6. Record operator acceptance, accessibility issues and rollback results. Keep publication to public directories outside this exercise. A passing automated run cannot substitute for an independent developer.
