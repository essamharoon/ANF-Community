import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {consoleOrigin} from '../scripts/coolify-origin.mjs'
import {initialKey} from '../scripts/initial-key.mjs'

const origin = 'https://console.example.org'
test('Coolify routes use the browser origin', () => {
  for (const suffix of ['', '/', ':8080', ':8080/']) {
    assert.equal(consoleOrigin({COOLIFY_URL:origin + suffix}), origin)
  }
  assert.equal(consoleOrigin({COOLIFY_URL:origin, ANF_CONSOLE_ORIGIN:'https://custom.example.org:8080'}), 'https://custom.example.org:8080')
})
test('never accept HTTP, ambiguous origins, credentials or paths', () => {
  for (const value of [undefined, '', 'http://example.org', origin + ',https://other.example.org',
      'https://user@example.org', origin + '/path', origin + '?a', origin + '#', 'bad']) {
    assert.throws(() => consoleOrigin({COOLIFY_URL:value}), /HTTPS/)
  }
  assert.throws(() => consoleOrigin({COOLIFY_URL:origin, ANF_CONSOLE_ORIGIN:'http://bad.example.org'}), /HTTPS/)
})
test('setup supports automatic and explicit origins', () => {
  for (const args of [[], ['--revel'], [origin], [origin,'--revel']]) {
    const result = spawnSync(process.execPath, ['scripts/setup-coolify.mjs', ...args], {encoding:'utf8'})
    assert.equal(result.status, 0)
    assert.equal(result.stdout.startsWith('ANF_CONSOLE_ORIGIN=' + origin), args.includes(origin))
    assert.ok(result.stdout.includes('ANF_REVEL=' + Number(args.includes('--revel'))))
    assert.ok(/^ADMIN_DIGEST=[0-9a-f]{64}$/m.test(result.stdout))
  }
})

test('preserve Coolify password case and reject unresolved or invalid values', () => {
  const generated = '4aZp'.repeat(16)
  assert.equal(initialKey(generated), generated)
  for (const value of ['short', '${SERVICE_PASSWORD_64_ANFCONSOLE}', generated+' ', 'a'.repeat(63)+'!']) {
    assert.throws(() => initialKey(value), /64-character/)
  }
})
test('absent and empty Coolify secrets receive independent private fallback keys', () => {
  const a = initialKey(), b = initialKey('')
  assert.match(a, /^[a-f0-9]{64}$/)
  assert.match(b, /^[a-f0-9]{64}$/)
  assert.notEqual(a, b)
})
