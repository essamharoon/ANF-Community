# Install ANF Community with a coding agent

Use this checklist in an authorized checkout of [essamharoon/ANF-Community](https://github.com/essamharoon/ANF-Community). The local installation is isolated from staging. [Screenshots and manual setup](INSTALL.md) cover the interactive steps.

## Copy this task into your coding agent

> Set up ANF Community locally for development. Follow the repository instructions and docs/AI-INSTALL.md. Verify the Node version and the lockfile, install the locked dependencies, and run the noninteractive installation check. Report the checkout revision and the check result. Preserve any existing workspace. Keep all tokens and owner credentials out of chat, screenshots and logs. Leave first sign-in and MFA enrollment to me. Do not publish permissions, call external business APIs, or deploy anything.

## Automated steps

1. Use an existing trusted checkout if available. Otherwise clone the repository with the operator's existing Git credentials. If unavailable, report that repository access is required. Never ask for a token in chat.
2. Work in the repository root. Confirm `package.json` identifies `@anf-community/sdk`, `package-lock.json` is present, and the Node major version is 24. Use a private, disposable checkout for an independent install. `npm ci` replaces the dependency directory.
3. Run each command in order. Stop and report the first failed step with sensitive values redacted.

```sh
git rev-parse HEAD
node --version
npm --version
node -e "if(process.versions.node.split('.')[0]!=='24'||require('./package.json').name!=='@anf-community/sdk')process.exit(1)"
npm ci --ignore-scripts
npm run community:check
```

The check starts a temporary loopback server on an available port. It verifies readiness, anonymous denial, owner login, an empty capability list, signed evidence and logout. It deletes only its own temporary directory. Exit code 0 and `ANF Community check passed` are the success criteria. This check does not open a browser, require an API key or exercise a real upstream.

For a contributor checkout, also run `npm run check`, `npm run demo`, `npm run demo:protocols` and `node --test console/test.mjs console/*.test.mjs` in a shell that expands globs. Use CI for the Linux browser, Docker and recovery checks.

## Human handoff

Give the operator the working directory and the command `npm run community`. The operator runs this command in a private interactive terminal and saves the key directly to a password manager. The local URL is [http://localhost:8080](http://localhost:8080). The default workspace is `~/.anf/community`. Never print or upload this directory. Reuse the same directory on restart.

Return a short result with the Git revision, Node version, install status, smoke-test status, any skipped checks and the local launch command. State clearly if only the disposable check ran. Do not report a running service unless its process actually remains running.
