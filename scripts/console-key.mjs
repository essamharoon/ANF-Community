#!/usr/bin/env node
import {readFileSync} from 'node:fs'

if (!process.stdout.isTTY) {
  console.error('Open an interactive terminal in the console container and run anf-key.')
  process.exit(1)
}
let key
try {
  key = readFileSync('/vault/initial-console-key', 'utf8')
} catch (error) {
  if (error.code !== 'ENOENT') throw error
}
if (!/^[A-Za-z0-9]{64}$/.test(key ?? '')) {
  console.error('No initial key available. After first sign-in or for manual installations, use the key saved in your password manager.')
  process.exit(1)
}
console.error('Save your console access key privately before signing in. First sign-in deletes the vault copy. Rotate the key in Settings.')
console.log(key)
