// #336: a `keyOptional` provider must still be able to probe its balance.
//
// `probeBalance` returned `key-missing` for every empty key before it even read
// the balance spec. A keyless local instance (SearXNG with `keyOptional: true`)
// therefore never called its own balance endpoint — the panel showed "未配置密钥"
// for a provider it had just successfully searched with.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { probeBalance } from '../lib/balance.mjs'

// The tavily built-in spec maps `usedPath`/`totalPath`, so a plain JSON body is
// enough to reach `status: 'ok'`: what matters here is that the empty key does
// not stop the probe.
const provider = { id: 'local-search', kind: 'tavily', keyOptional: true }

function countingFetch(counter) {
  return async (url) => {
    counter.urls.push(String(url))
    return new Response(JSON.stringify({ account: { plan_usage: 3, plan_limit: 10 } }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }
}

test('an empty key with keyOptional still probes', async () => {
  const counter = { urls: [] }
  const balance = await probeBalance(provider, { key: '', fetchImpl: countingFetch(counter), now: 1_000 })
  assert.equal(counter.urls.length, 1, 'the balance endpoint must be called')
  assert.equal(balance.status, 'ok', `the probe must succeed with an empty key: ${balance.detail}`)
  assert.equal(balance.remaining, 7, 'total 10 - used 3')
})

test('a provider without keyOptional still reports key-missing', async () => {
  const counter = { urls: [] }
  const required = { ...provider, keyOptional: false }
  const balance = await probeBalance(required, { key: '', fetchImpl: countingFetch(counter), now: 1_000 })
  assert.equal(counter.urls.length, 0)
  assert.equal(balance.status, 'unknown')
  assert.equal(balance.detail, 'key-missing')
})