// #324: the CLI import must apply the same ttlSeconds rule as the HTTP API.
//
// `validateIncomingEntries` is documented as "the SAME rules the HTTP API
// applies", but it never looked at ttlSeconds. An import carrying `0`, a
// negative or a fractional TTL landed it in vault.json, and `use` then silently
// widened that credential to the default grant window (`Number.isFinite(v) && v > 0`
// fails for 0/negative), with no error anywhere.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

import { validateIncomingEntries } from '../lib/merge.mjs'

const base = (overrides = {}) => ({
  id: randomUUID(),
  name: 'ttl-entry',
  secret: 's3cret-value',
  kind: 'api-key',
  service: null,
  aliases: [],
  username: null,
  url: null,
  note: null,
  ...overrides,
})

test('a non-positive or fractional ttlSeconds is refused', () => {
  for (const bad of [0, -5, 1.5, '60']) {
    assert.throws(
      () => validateIncomingEntries([base({ ttlSeconds: bad })]),
      /ttlSeconds/,
      `ttlSeconds ${JSON.stringify(bad)} must be refused like the API refuses it`,
    )
  }
})

test('a positive integer, null and an omitted TTL are accepted', () => {
  assert.doesNotThrow(() => validateIncomingEntries([base({ ttlSeconds: 600 })]))
  assert.doesNotThrow(() => validateIncomingEntries([base({ ttlSeconds: null })]))
  assert.doesNotThrow(() => validateIncomingEntries([base()]))
})
