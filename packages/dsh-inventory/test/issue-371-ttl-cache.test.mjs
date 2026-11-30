// #371: the remote TTL cache must be keyed by the repository it describes.
//
// `remoteCache` was written by every successful read but only read when a caller
// passed `ttlMs` — and no production caller did, so the panel re-fetched the
// whole remote on every poll. Turning the TTL on then exposed the second half:
// the cache had no repository key, so switching repo/ref/path within the window
// served the previous repository's rows.

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { invalidateRemoteCache, syncStatus } from '../lib/sync-service.js'
import { STATE_DEFAULTS } from '../lib/sync-state.js'
import { randomUUID } from 'node:crypto'

/** The remote cache is module-level; a unique repo keeps tests independent. */
const repoUrl = (name) => `http://127.0.0.1:9/${randomUUID()}/${name}/manifest.json`

const MANIFEST = JSON.stringify({ manifestVersion: 1, generatedAt: 5, repo: '', ref: 'main', plugins: [], mcp: [], skills: [] })
const scratch = []
after(() => {
  for (const dir of scratch) {
    try { rmSync(dir, { recursive: true, force: true }) } catch { /* held handle */ }
  }
})

function env() {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-371-'))
  scratch.push(dir)
  return { DSH_HOME: dir }
}

function countingFetch(counter, manifest = MANIFEST) {
  return async () => {
    counter.calls += 1
    return { ok: true, status: 200, headers: { get: () => null }, text: async () => manifest }
  }
}

const ONE_PLUGIN = JSON.stringify({
  manifestVersion: 1,
  generatedAt: 5,
  repo: '',
  ref: 'main',
  plugins: [{ kind: 'plugin', name: 'ghost-plugin', version: '1.0.0', source: 'npm' }],
  mcp: [],
  skills: [],
})

test('the same repository within the TTL reuses the cache', async () => {
  const counter = { calls: 0 }
  const state = { ...STATE_DEFAULTS, mode: 'http', repo: repoUrl('a') }
  const options = { fetchImpl: countingFetch(counter), ttlMs: 60_000, now: () => 1_000, env: env() }
  const first = await syncStatus({ snapshot: {}, state, options })
  assert.equal(first.fromCache, undefined)
  const second = await syncStatus({ snapshot: {}, state, options })
  assert.equal(counter.calls, 1, 'the second read must be served from cache')
  assert.equal(second.fromCache, true)
})

test('switching the repository invalidates the cache even within the TTL', async () => {
  const counter = { calls: 0 }
  const options = { fetchImpl: countingFetch(counter), ttlMs: 60_000, env: env() }
  const a = { ...STATE_DEFAULTS, mode: 'http', repo: repoUrl('a') }
  const b = { ...STATE_DEFAULTS, mode: 'http', repo: repoUrl('b') }

  await syncStatus({ snapshot: {}, state: a, options: { ...options, now: () => 1_000 } })
  assert.equal(counter.calls, 1)
  const switched = await syncStatus({ snapshot: {}, state: b, options: { ...options, now: () => 2_000 } })
  assert.equal(counter.calls, 2, 'a different repository must not be served from the cache')
  assert.equal(switched.fromCache, undefined)
})

test('a cached manifest is re-diffed against the CURRENT snapshot', async () => {
  // #371 review: `rows` describe THIS machine, not the remote. Serving the ones
  // computed at fetch time made a just-installed entry stay `missing` for the
  // whole TTL.
  const counter = { calls: 0 }
  const state = { ...STATE_DEFAULTS, mode: 'http', repo: repoUrl('rows') }
  const options = { fetchImpl: countingFetch(counter, ONE_PLUGIN), ttlMs: 60_000, env: env() }
  const caps = { platform: 'linux', hasCommand: () => false, gpu: false }

  const before = await syncStatus({
    snapshot: { packages: [], mcp: [], skills: [] },
    state,
    options: { ...options, capabilities: caps, now: () => 1_000 },
  })
  assert.equal(before.rows[0].status, 'missing')

  const after = await syncStatus({
    snapshot: { packages: [{ name: 'ghost-plugin', version: '1.0.0', enabled: true }], mcp: [], skills: [] },
    state,
    options: { ...options, capabilities: caps, now: () => 2_000 },
  })
  assert.equal(counter.calls, 1, 'the manifest itself is still cached')
  assert.equal(after.fromCache, true)
  assert.equal(after.rows[0].status, 'current', 'the cached rows were served instead of re-diffing')
})

test('invalidating the remote cache forces the next read to refetch', async () => {
  const counter = { calls: 0 }
  const state = { ...STATE_DEFAULTS, mode: 'http', repo: repoUrl('invalidate') }
  const options = { fetchImpl: countingFetch(counter), ttlMs: 60_000, env: env() }
  await syncStatus({ snapshot: {}, state, options: { ...options, now: () => 1_000 } })
  assert.equal(counter.calls, 1)
  invalidateRemoteCache()
  await syncStatus({ snapshot: {}, state, options: { ...options, now: () => 1_100 } })
  assert.equal(counter.calls, 2, 'the install path must be able to drop the cache')
})
