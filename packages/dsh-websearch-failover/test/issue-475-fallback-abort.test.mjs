// Review-fix regression: the official-fallback catch rethrows ABORTED.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { makeProbeBundle } from './probe-bundle.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(here, '..')
const probe = makeProbeBundle(repoRoot)
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wsf-475r-'))
process.on('exit', () => {
  fs.rmSync(tempRoot, { recursive: true, force: true })
  probe.cleanup()
})

const configPath = path.join(tempRoot, 'providers.json')
const runtimePath = path.join(tempRoot, 'runtime.json')
const statePath = path.join(tempRoot, 'state.json')
const logPath = path.join(tempRoot, 'plugin.log')

function makeCtx() {
  const providers = []
  const officialProviders = new Map([
    ['deepseek-search-api', {
      id: 'deepseek-search-api',
      available: () => true,
      // Hangs until aborted, mirroring a real cancelled upstream call.
      search: (request, signal) => new Promise((resolve, reject) => {
        if (signal?.aborted) reject(signal.reason)
        else signal?.addEventListener('abort', () => reject(signal.reason), { once: true })
      }),
    }],
  ])
  const ctx = {
    web: {
      searchProviders: officialProviders,
      registerSearchProvider(provider) { providers.push(provider); return () => {} },
    },
    webServer: { register() { return () => {} } },
    effect(fn) { return fn() },
    on() {}, emit() {},
    logger: { info() {}, warn() {}, error() {} },
  }
  return { ctx, providers }
}

globalThis.fetch = async () => new Response(JSON.stringify({ error: 'x' }), { status: 500 })

const { ctx, providers } = makeCtx()
const plugin = await import(`${probe.url}?v=475r`)
await plugin.apply(ctx, { configPath, runtimePath, statePath, logPath })
const provider = providers[0]

test('a user cancellation during the official fallback rethrows ABORTED (not swallowed)', async () => {
  fs.writeFileSync(configPath, JSON.stringify({
    defaults: { limit: 4, timeoutMs: 5000, cooldown: { quota: 60, auth: 60, error: 20 } },
    providers: [{ id: 'tavily', kind: 'tavily', apiKey: 'k' }],
  }), 'utf8')
  fs.writeFileSync(statePath, JSON.stringify({ providers: {} }), 'utf8')
  const controller = new AbortController()
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => {
    throw Object.assign(new Error('upstream cancelled'), { code: 'ABORTED' })
  }
  try {
    const pending = provider.search({ query: 'cancel during fallback', maxResults: 2 }, controller.signal)
    controller.abort(new Error('user cancelled'))
    await assert.rejects(() => pending, (error) => error?.code === 'ABORTED')
  } finally {
    globalThis.fetch = originalFetch
  }
  const log = fs.readFileSync(logPath, 'utf8')
  assert.match(log, /fallback via deepseek-search-api failed|FAILED/, 'the attempt is visible in the log')
})
