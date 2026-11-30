// #335: a non-positive or overflowing probe timeout must fall back to the default.
//
// `Number.isFinite(options.timeoutMs) ? options.timeoutMs : 8000` accepted `0`
// (users write it meaning "no limit"), negatives and values above 2^31-1; Node
// clamps the last two to 1 ms, so the probe aborted before the request left and
// every balance refresh reported `status: 'timeout'` for a healthy provider.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { probeBalance } from '../lib/balance.mjs'

/** Answers after `delayMs`, so a 1 ms timeout loses and the 8 s default wins. */
function slowFetch(delayMs) {
  return async (_url, init = {}) => {
    const signal = init.signal
    const aborted = () => Object.assign(new Error('This operation was aborted'), { name: 'AbortError' })
    if (signal?.aborted === true) throw aborted()
    await new Promise((resolve, reject) => {
      const timer = setTimeout(resolve, delayMs)
      signal?.addEventListener?.('abort', () => {
        clearTimeout(timer)
        reject(aborted())
      }, { once: true })
    })
    return new Response(JSON.stringify({ account: { plan_usage: 1, plan_limit: 10 } }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }
}

const provider = { id: 'tavily', kind: 'tavily', apiKey: 'k' }

for (const bad of [0, -5, 2 ** 31 + 10]) {
  test(`timeoutMs ${bad} falls back instead of aborting instantly`, async () => {
    const balance = await probeBalance(provider, {
      key: 'k',
      timeoutMs: bad,
      fetchImpl: slowFetch(20),
      now: 1_000,
    })
    assert.notEqual(balance.status, 'timeout', `timeoutMs ${bad} must not time out: ${balance.detail}`)
  })
}

test('a usable timeout is still applied', async () => {
  const balance = await probeBalance(provider, {
    key: 'k',
    timeoutMs: 5,
    fetchImpl: slowFetch(40),
    now: 1_000,
  })
  assert.equal(balance.status, 'timeout', 'an explicit short timeout must still fire')
})