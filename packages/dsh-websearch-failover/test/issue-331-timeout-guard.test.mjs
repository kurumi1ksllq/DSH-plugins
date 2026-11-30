// #331: a non-positive configured timeout must fall back, not abort instantly.
//
// `timeoutMs: 0` (a common way to write "no limit") or a negative value reached
// `setTimeout` unchanged, so the fetch was aborted before it was sent: the
// provider looked like a TRANSPORT failure, got a 60 s error cooldown, and the
// next provider was tried. The config gave no hint at all. The caller-side
// timeout already had a `> 0` guard; the configured ones did not.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { loadConfig, probeAll, search } from '../lib/core.mjs'

const realFetch = globalThis.fetch

function stubFetch(delayMs = 5) {
  globalThis.fetch = async (url, init = {}) => {
    const signal = init.signal
    // Behave like real fetch: an aborted request rejects instead of resolving.
    const aborted = () => Object.assign(new Error('This operation was aborted'), { name: 'AbortError' })
    if (signal?.aborted === true) throw aborted()
    // Answer after 5 ms: an instant abort (timeout 0) still loses the race.
    await new Promise((resolve, reject) => {
      const timer = setTimeout(resolve, delayMs)
      signal?.addEventListener?.('abort', () => {
        clearTimeout(timer)
        reject(aborted())
      }, { once: true })
    })
    return new Response(JSON.stringify({
      results: [{ title: 'T', url: 'https://t.example/1', content: 'hit' }],
    }), { status: 200, headers: { 'content-type': 'application/json' } })
  }
}

function withConfig(doc, fn, delayMs = 5) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wsf-331-'))
  const configPath = path.join(dir, 'providers.json')
  fs.writeFileSync(configPath, JSON.stringify(doc), 'utf8')
  stubFetch(delayMs)
  return Promise.resolve(fn({ dir, configPath, statePath: path.join(dir, 'state.json') }))
    .finally(() => {
      globalThis.fetch = realFetch
      fs.rmSync(dir, { recursive: true, force: true })
    })
}

const provider = (extra = {}) => ({ id: 'tavily', kind: 'tavily', apiKey: 'k-tavily', ...extra })

test('a provider row with timeoutMs: 0 falls back to the default', async () => {
  await withConfig({ defaults: { timeoutMs: 5000 }, providers: [provider({ timeoutMs: 0 })] }, async ({ configPath, statePath }) => {
    const config = loadConfig(configPath)
    const result = await search({ query: 'x', limit: 2, config, statePath })
    assert.equal(result.provider, 'tavily')
    assert.equal(result.sources.length, 1)
  })
})

test('a negative provider timeout falls back to the default', async () => {
  await withConfig({ defaults: { timeoutMs: 5000 }, providers: [provider({ timeoutMs: -5 })] }, async ({ configPath, statePath }) => {
    const config = loadConfig(configPath)
    const result = await search({ query: 'x', limit: 2, config, statePath })
    assert.equal(result.provider, 'tavily')
  })
})

test('a non-positive defaults.timeoutMs falls back to the built-in default', async () => {
  await withConfig({ defaults: { timeoutMs: 0 }, providers: [provider()] }, async ({ configPath, statePath }) => {
    const config = loadConfig(configPath)
    const result = await search({ query: 'x', limit: 2, config, statePath })
    assert.equal(result.provider, 'tavily')
  })
})

test('probeAll applies the same fallback', async () => {
  await withConfig({ defaults: { timeoutMs: 0 }, providers: [provider({ timeoutMs: 0 })] }, async ({ configPath }) => {
    const config = loadConfig(configPath)
    const results = await probeAll({ config })
    assert.equal(results.length, 1)
    assert.equal(results[0].ok, true, 'the probe must reach the provider')
  })
})

// The two tests below prove WHICH level the timeout came from: a fallback that
// skipped a level (or fell straight through to the built-in 15000) would answer
// in time and these rejections would not happen.

test('the provider row timeout is the level actually applied', async () => {
  await withConfig(
    { defaults: { timeoutMs: 5000 }, providers: [provider({ timeoutMs: 300 })] },
    async ({ configPath, statePath }) => {
      const config = loadConfig(configPath)
      await assert.rejects(
        () => search({ query: 'x', limit: 2, config, statePath }),
        (error) => error.code === 'ALL_FAILED',
        'a 300 ms row timeout must abort a 400 ms response (not the 5000 ms default)',
      )
    },
    400,
  )
})

test('defaults.timeoutMs is the level applied when the row has none', async () => {
  await withConfig(
    { defaults: { timeoutMs: 300 }, providers: [provider()] },
    async ({ configPath, statePath }) => {
      const config = loadConfig(configPath)
      await assert.rejects(
        () => search({ query: 'x', limit: 2, config, statePath }),
        (error) => error.code === 'ALL_FAILED',
        'a 300 ms default must abort a 400 ms response (not the built-in 15000)',
      )
    },
    400,
  )
})

test('a positive caller timeout outranks the provider row', async () => {
  await withConfig(
    { defaults: { timeoutMs: 5000 }, providers: [provider({ timeoutMs: 5000 })] },
    async ({ configPath, statePath }) => {
      const config = loadConfig(configPath)
      await assert.rejects(
        () => search({ query: 'x', limit: 2, config, statePath, timeoutMs: 1 }),
        (error) => error.code === 'ALL_FAILED',
        'a 1 ms caller timeout must win over the 5000 ms row/default',
      )
    },
    400,
  )
})
