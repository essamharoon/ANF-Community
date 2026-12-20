// Run privately on the operator's computer, never during a build or deployment.
import {randomBytes, createHash} from 'node:crypto'

const args = process.argv.slice(2)
const revel = args.at(-1) === '--revel'
if (revel) args.pop()
const [origin] = args
if (args.length > 1 || (origin !== undefined && (!origin.startsWith('https://') || !URL.canParse(origin) ||
    new URL(origin).origin !== origin))) {
  console.error('Usage: node scripts/setup-coolify.mjs [https://console.example.org] [--revel]\nUse the exact HTTPS origin without a path or trailing slash.')
  process.exit(1)
}
const key = randomBytes(32).toString('hex')
const digest = createHash('sha256').update(key).digest('hex')
console.error('Save this owner key privately in your password manager. Keep it out of Coolify and GitHub.')
console.error(key)
console.error('\nNew empty volumes only. Paste the following lines into Coolify, then disable ANF_INITIALIZE after first successful boot.')
if (origin) console.log(`ANF_CONSOLE_ORIGIN=${origin}`)
console.log(`ADMIN_DIGEST=${digest}
ANF_INITIALIZE=1
ANF_REVEL=${revel ? '1' : '0'}`)
