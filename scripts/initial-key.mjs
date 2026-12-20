import {randomBytes} from 'node:crypto'

// Coolify generates a 64-character alphanumeric password. Plain Compose
// substitutes an empty string when its generator is unavailable.
export function initialKey(value) {
  if (value === undefined || value === '') return randomBytes(32).toString('hex')
  if (!/^[A-Za-z0-9]{64}$/.test(value))
    throw Error('Expected a generated 64-character alphanumeric console key. Check SERVICE_PASSWORD_64_ANFCONSOLE in Coolify.')
  return value
}
