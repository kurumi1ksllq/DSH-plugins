// #475: the bundle ships its own wiring — install = active, uninstall = revert.
//
// Two layers, tested through the package's public behavior:
//
//   1. cordis.patch.yml carries the `web` row override (searchProvider +
//      fetchProvider). Bundle patch layer order makes: install = wiring on,
//      uninstall = wiring gone (host falls back to its route default search).
//   2. The provider declares availability (available() true by default) and
//      hands the search to the host's default DeepSeek provider when its own
//      engine cannot serve (missing/unusable providers.json, all cooling down).
//
// A test only proves the contract when breaking the wiring breaks the test:
//   - remove `searchProvider` from the yml → layer-1 test must go red;
//   - revert available() to a real check → the host refuses the configured id
//     outright (WEB_PROVIDER_CONFIGURED_UNAVAILABLE) and search() never runs —
//     the fallback tests must go red.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { makeProbeBundle } from './probe-bundle.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(here, '..')

// ---------------------------------------------------------------- layer 1: yml

test('the bundle patch selects websearch-failover as the search provider', () => {
  const raw = fs.readFileSync(path.join(repoRoot, 'cordis.patch.yml'), 'utf8')
  // This bundle's yml is a flat list of maps whose scalar values are quoted
  // strings — deliberately no `!!js` expressions, so a tiny reader is part of
  // the contract (adding js-expressions here would break this test).
  const entries = parsePatchEntries(raw)
  assert.ok(raw.includes('- id: websearch-failover'), 'the bundle host row insert must stay')
  const webRow = entries.find((entry) => entry.id === 'web')
  assert.ok(webRow, 'the patch must override the web row')
  assert.equal(webRow.config?.searchProvider, 'websearch-failover', 'the search provider must be selected by the bundle itself')
  assert.equal(webRow.config?.fetchProvider, 'http', 'fetchProvider must be restated because a patch replaces whole config')
})

test('removing the searchProvider line from the yml removes the wiring (reverse-verifiable)', () => {
  const raw = fs.readFileSync(path.join(repoRoot, 'cordis.patch.yml'), 'utf8')
  const stripped = raw.replace(/^\s*searchProvider:.*$/m, '')
  const entries = parsePatchEntries(stripped)
  const webRow = entries.find((entry) => entry.id === 'web')
  assert.equal(webRow?.config?.searchProvider, undefined, 'the wiring must come from exactly this line')
})

// ---------------------------------------------------------------- layer 2: fallback

const probe = makeProbeBundle(repoRoot)
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wsf-475-'))
process.on('exit', () => {
  fs.rmSync(tempRoot, { recursive: true, force: true })
  probe.cleanup()
})

const configPath = path.join(tempRoot, 'providers.json')
const runtimePath = path.join(tempRoot, 'runtime.json')
const statePath = path.join(tempRoot, 'state.json')
const logPath = path.join(tempRoot, 'plugin.log')

/** Fake official providers standing in for the host's search-provider registry. */
const OFFICIAL = {
  'deepseek-official': { url: 'https://messages.example/1' },
  'deepseek-search-api': { url: 'https://official.example/1' },
}

function makeCtx() {
  const providers = []
  const officialProviders = new Map(
    Object.entries(OFFICIAL).map(([id, row]) => [
      id,
      {
        id,
        available: () => true,
        search: async () => ({ sources: [{ title: 'official', url: row.url }], truncated: false }),
      },
    ]),
  )
  const ctx = {
    web: {
      searchProviders: officialProviders,
      registerSearchProvider(provider) {
        providers.push(provider)
        return () => {}
      },
    },
    webServer: { register() { return () => {} } },
    effect(fn) { return fn() },
    on() {},
    emit() {},
    logger: { info() {}, warn() {}, error() {} },
  }
  return { ctx, providers }
}

const calls = []
globalThis.fetch = async (url) => {
  calls.push(String(url))
  if (String(url).includes('api.tavily.com')) {
    return new Response(JSON.stringify({ results: [{ title: 'T', url: 'https://t.example/1', content: 'hit' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }
  return new Response(JSON.stringify({ error: 'unexpected host' }), { status: 500 })
}

const { ctx, providers } = makeCtx()
const plugin = await import(`${probe.url}?v=475a`)
await plugin.apply(ctx, { configPath, runtimePath, statePath, logPath })
const provider = providers[0]

const CONFIG_OK = {
  defaults: { limit: 4, timeoutMs: 5000, cooldown: { quota: 60, auth: 60, error: 20 } },
  providers: [{ id: 'tavily', kind: 'tavily', apiKey: 'k-tavily' }],
}

test('available() declares usable even without config (declared availability)', () => {
  fs.rmSync(configPath, { force: true })
  assert.equal(provider.available(), true, 'declared availability lets the host reach our fallback')
})

test('missing config falls through to the official Search API and flags fallback', async () => {
  fs.rmSync(configPath, { force: true })
  calls.length = 0
  const result = await provider.search({ query: 'who is online', maxResults: 4 })
  assert.equal(result.fallback, true)
  assert.equal(result.provider, 'deepseek-search-api')
  assert.equal(result.sources[0].url, OFFICIAL['deepseek-search-api'].url)
})

test('a DeepSeek model route hands the search to the official Messages provider', async () => {
  fs.rmSync(configPath, { force: true })
  calls.length = 0
  const result = await provider.search({ query: 'route check', maxResults: 4, llmProvider: 'deepseek-official' })
  assert.equal(result.fallback, true)
  assert.equal(result.provider, 'deepseek-official')
  assert.equal(result.sources[0].url, OFFICIAL['deepseek-official'].url)
})

test('a caller mistake (empty query) still surfaces as BAD_QUERY, not a fallback', async () => {
  fs.rmSync(configPath, { force: true })
  calls.length = 0
  await assert.rejects(
    () => provider.search({ query: '', maxResults: 4 }),
    (error) => error?.code === 'BAD_QUERY',
  )
})

test('an ABORTED cancellation still surfaces — cancellation is never retried anywhere', async () => {
  fs.writeFileSync(configPath, JSON.stringify(CONFIG_OK), 'utf8')
  fs.writeFileSync(statePath, JSON.stringify({ providers: {} }), 'utf8')
  const controller = new AbortController()
  const originalFetch = globalThis.fetch
  globalThis.fetch = (url, init = {}) => new Promise((resolve, reject) => {
    const signal = init.signal
    if (signal?.aborted === true) reject(signal.reason)
    else signal?.addEventListener('abort', () => reject(signal.reason), { once: true })
  })
  try {
    const pending = provider.search({ query: 'hang', maxResults: 2 }, controller.signal)
    controller.abort(new Error('user cancelled'))
    await assert.rejects(() => pending, (error) => error?.code === 'ABORTED')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('with config restored, the normal failover path wins and no fallback fires', async () => {
  fs.writeFileSync(configPath, JSON.stringify(CONFIG_OK), 'utf8')
  fs.writeFileSync(statePath, JSON.stringify({ providers: {} }), 'utf8')
  calls.length = 0
  const result = await provider.search({ query: 'normal path', maxResults: 4 })
  assert.equal(result.fallback, undefined, 'the normal path must not be flagged as a fallback')
  assert.equal(result.sources[0].url, 'https://t.example/1')
  assert.ok(calls.some((url) => url.includes('api.tavily.com')), 'the normal path must call the own provider, not an official endpoint')
})

test('all own providers cooling down still answers via the official provider', async () => {
  fs.writeFileSync(configPath, JSON.stringify(CONFIG_OK), 'utf8')
  fs.writeFileSync(statePath, JSON.stringify({
    providers: { tavily: { until: Date.now() + 60_000, reason: 'quota' } },
  }), 'utf8')
  calls.length = 0
  const result = await provider.search({ query: 'cooling down', maxResults: 4 })
  assert.equal(result.fallback, true)
  assert.equal(result.provider, 'deepseek-search-api')
})

test('official providers all unavailable bubbles the original engine error (#476)', async () => {
  fs.rmSync(configPath, { force: true }) // own engine throws CONFIG_EMPTY
  const saved = []
  for (const [, official] of ctx.web.searchProviders) {
    saved.push({ official, available: official.available })
    official.available = () => false
  }
  calls.length = 0
  try {
    await assert.rejects(
      () => provider.search({ query: 'no official', maxResults: 4 }),
      (error) => error?.code === 'CONFIG_MISSING',
      'when no official provider can serve, the original engine error must bubble',
    )
  } finally {
    for (const { official, available } of saved) official.available = available
  }
})

test('an official provider that throws falls through to the next candidate (#476)', async () => {
  fs.rmSync(configPath, { force: true }) // own engine throws CONFIG_EMPTY
  const saved = []
  for (const [, official] of ctx.web.searchProviders) {
    saved.push({ official, search: official.search })
  }
  // Non-deepseek route: candidates are deepseek-search-api first, then
  // deepseek-official. Make the first throw; the second must still serve.
  ctx.web.searchProviders.get('deepseek-search-api').search = async () => {
    throw new Error('official api exploded')
  }
  calls.length = 0
  try {
    const result = await provider.search({ query: 'throw then fallback', maxResults: 4 })
    assert.equal(result.fallback, true)
    assert.equal(result.provider, 'deepseek-official', 'the throw must fall through to the next candidate')
  } finally {
    for (const { official, search } of saved) official.search = search
  }
})

// ---------------------------------------------------------------- helpers

/** Minimal reader for this bundle's flat patch list (no js-expressions by contract). */
function parsePatchEntries(raw) {
  const entries = []
  let current = null
  let nestedConfig = false
  for (const line of raw.split(/\r?\n/)) {
    const idMatch = /^- id:\s*(.+?)\s*$/.exec(line)
    const keyMatch = /^(\s{2,})([A-Za-z_][\w.]*):\s*(.*)$/.exec(line)
    if (idMatch) {
      nestedConfig = false
      current = { id: idMatch[1].trim().replace(/^['"]|['"]$/g, ''), config: undefined }
      entries.push(current)
      continue
    }
    if (!current) continue
    if (/^\s+config:\s*$/.test(line)) {
      current.config = {}
      nestedConfig = true
      continue
    }
    if (nestedConfig && keyMatch && keyMatch[1].length >= 4) {
      const value = keyMatch[3].trim().replace(/^['"]|['"]$/g, '')
      current.config[keyMatch[2]] = value === '' ? undefined : value
    }
  }
  return entries
}
