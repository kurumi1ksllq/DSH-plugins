// #384: the `sk-` rule needs a left boundary.
//
// `/sk-[A-Za-z0-9-]{16,}/` matched the `sk-` inside an ordinary word, so any
// plugin/MCP name containing `desk-`, `task-` or `risk-` was eaten from the
// `sk-` to the end of the token: `dsh-desk-notification-helper` became
// `dsh-de<REDACTED>`. That corrupted value goes straight into the published
// manifest, and `scanForSecrets` reported a "key will be removed" over a
// document that held no key at all.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { REDACTED, redactString, scanForSecrets } from '../lib/redact.js'

const ORDINARY = [
  'desk-notification-service',
  'task-manager-configuration',
  'risk-assessment-methodology',
  'dsh-desk-notification-helper',
]

test('ordinary identifiers containing sk- are left alone', () => {
  for (const value of ORDINARY) {
    assert.equal(redactString(value), value, `${value} must not be rewritten`)
    assert.deepEqual(scanForSecrets({ name: value }), [], `${value} must not be reported as a secret`)
  }
})

test('a real sk- key is still redacted at a token boundary', () => {
  const key = 'sk-abcdefghijklmnop1234'
  assert.equal(redactString(key), REDACTED, 'a key at the start of the string')
  assert.equal(redactString(`--key=${key}`), `--key=${REDACTED}`, 'a key after `=`')
  assert.equal(redactString(`"${key}"`), `"${REDACTED}"`, 'a key inside quotes')
  assert.equal(scanForSecrets({ apiKey: key }).length, 1, 'the scanner still reports it')
})
