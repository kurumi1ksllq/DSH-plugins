// #386: the shorthand pass/pwd/passcode keys are passwords too.
//
// SECRET_KEYS already lists `password`, `passwd` and `passphrase`, but not the
// two-letter-to-five-letter spellings real MCP/plugin configs use: `pass`,
// `pwd`, `passcode`. Their short values are not token-shaped either, so they
// stayed verbatim in the published manifest while `scanForSecrets` reported
// nothing.
//
// `pass` also doubles as a status word (`pass: true` in test-result JSON), so
// the keyed rule only replaces a non-empty STRING for these three names: a
// boolean or a number is not a credential and stays readable.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { REDACTED, redactValue, scanForSecrets } from '../lib/redact.js'

test('pass / pwd / passcode values are redacted', () => {
  const out = redactValue({ pass: 's3cr3t!', pwd: 'hunter2', passcode: '4821' })
  assert.deepEqual(out, { pass: REDACTED, pwd: REDACTED, passcode: REDACTED })
})

test('the scanner reports them, so the panel is not told "nothing to redact"', () => {
  const found = scanForSecrets({ pass: 's3cr3t!', pwd: 'hunter2' })
  assert.deepEqual(found.map((hit) => hit.path), ['pass', 'pwd'])
  for (const hit of found) {
    assert.ok(!hit.preview.includes('s3cr3t') && !hit.preview.includes('hunter2'))
  }
})

test('a boolean or numeric `pass` stays readable (status word, not a credential)', () => {
  const out = redactValue({ pass: true, tests: { pass: 12, fail: 1 } })
  assert.equal(out.pass, true)
  assert.equal(out.tests.pass, 12)
  assert.deepEqual(scanForSecrets({ pass: true }), [])
})

test('a numeric pwd / passcode is still a credential', () => {
  // `passcode: 4821` is the commonest way to write one, and `pwd` is never a
  // status word: only `pass` gets the string-only exception (#386 review).
  const out = redactValue({ pwd: 4821, passcode: 4821 })
  assert.deepEqual(out, { pwd: REDACTED, passcode: REDACTED })
  assert.equal(scanForSecrets({ passcode: 4821 }).length, 1)
})

test('the existing password spellings keep working', () => {
  const out = redactValue({ password: 'a', passwd: 'b', passphrase: 'c' })
  assert.deepEqual(out, { password: REDACTED, passwd: REDACTED, passphrase: REDACTED })
})
test('compound spellings (db_pass, admin-pwd) are redacted too', () => {
  // The key table trims one trailing word; that trim is lossy for compounds, so
  // the trailing segment is also a candidate (#386 review).
  const out = redactValue({ db_pass: 'hunter2', 'admin-pwd': 's3cr3t!' })
  assert.deepEqual(out, { db_pass: REDACTED, 'admin-pwd': REDACTED })
  assert.equal(scanForSecrets({ db_pass: 'hunter2' }).length, 1)
})

test('a camelCase spelling is still not covered (documented limitation)', () => {
  // `dbPass` lowercases to `dbpass`, which has no separator to split on. Named
  // in the spec as a known gap rather than silently assumed working.
  assert.equal(redactValue({ dbPass: 'hunter2' }).dbPass, 'hunter2')
})
