// Run privately on the operator's computer, never during a build or deployment.
import {randomBytes, createHash} from 'node:crypto'

const [origin, option, ...extra] = process.argv.slice(2)
if (!origin?.startsWith('https://') || !URL.canParse(origin) ||
    new URL(origin).origin !== origin || extra.length ||
    (option !== undefined && option !== '--revel')) {
  console.error('Usage: node scripts/setup-coolify.mjs https://console.example.org [--revel]\nUse the exact HTTPS origin without a path or trailing slash.')
  process.exit(1)
}
const key = randomBytes(32).toString('hex')
const digest = createHash('sha256').update(key).digest('hex')
console.error('Save this owner key privately in your password manager. Keep it out of Coolify and GitHub.')
console.error(key)
console.error('\nNew empty volumes only. Paste these four lines into Coolify, then disable ANF_INITIALIZE after first successful boot.')
console.log(`ANF_CONSOLE_ORIGIN=${origin}
ADMIN_DIGEST=${digest}
ANF_INITIALIZE=1
ANF_REVEL=${option === '--revel' ? '1' : '0'}`)
