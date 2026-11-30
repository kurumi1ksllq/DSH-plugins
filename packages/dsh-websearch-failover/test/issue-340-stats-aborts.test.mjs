// #340: the snapshot must expose `aborts`, not just write it to runtime.json.
//
// `recordResult(..., 'aborted')` deliberately counts an aborted attempt in its
// own `aborts` bucket instead of `failures` (T4.web ABORTED). But `statsOf` rebuilt
// the panel's stats without that field, so the snapshot showed "1 call, 0
// successes, 0 failures" — the three numbers could never add up, and the counter
// the search path maintains was write-only.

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
const plugin = await import(`${probe.url}?v=340`)

function makeReq(method, url) {
  return {
    method,
    url,
    headers: {},
    async *[Symbol.asyncIterator]() {},
  }
}

function makeRes() {
  const res = {
    statusCode: 0,
    headers: {},
    chunks: [],
    writeHead(code, headers) {
      res.statusCode = code
      Object.assign(res.headers, headers ?? {})
      return res
    },
    end(chunk) {
      if (chunk !== undefined) res.chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)))
      return res
    },
    get body() {
      return Buffer.concat(res.chunks).toString('utf8')
    },
  }
  return res
}

function makeCtx(routes) {
  return {
    web: { registerSearchProvider: () => () => {} },
    webServer: {
      register(route) {
        routes.push(route)
        return () => {}
      },
    },
    effect(fn) {
      return fn()
    },
    on() {},
    emit() {},
    logger: { info() {}, warn() {}, error() {} },
  }
}

test('the state snapshot carries the aborted-attempt counter', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wsf-340-'))
  try {
    const configPath = path.join(dir, 'providers.json')
    const runtimePath = path.join(dir, 'runtime.json')
    fs.writeFileSync(configPath, JSON.stringify({
      defaults: { limit: 4, timeoutMs: 5000 },
      providers: [{ id: 'tavily', kind: 'tavily', apiKey: 'k-tavily' }],
    }), 'utf8')
    fs.writeFileSync(runtimePath, JSON.stringify({
      stats: {
        tavily: {
          calls: 1,
          successes: 0,
          failures: 0,
          aborts: 1,
          lastUsedAt: '2026-11-30T05:00:00.000Z',
          lastOutcome: 'aborted',
          lastError: null,
        },
      },
    }), 'utf8')

    const routes = []
    await plugin.apply(makeCtx(routes), {
      configPath,
      runtimePath,
      statePath: path.join(dir, 'state.json'),
      logPath: path.join(dir, 'plugin.log'),
    })
    const route = routes.find((entry) => entry.path === plugin.API_BASE)
    assert.ok(route, 'the state route must be registered')

    const res = makeRes()
    await route.handler(makeReq('GET', `${plugin.API_BASE}/state`), res)
    assert.equal(res.statusCode, 200)
    const body = JSON.parse(res.body)
    const stats = body.providers.find((provider) => provider.id === 'tavily').stats
    assert.equal(stats.aborts, 1, 'the snapshot must carry aborts')
    assert.equal(stats.calls, stats.successes + stats.failures + stats.aborts, 'calls must be accountable')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('a runtime record without aborts reports zero, not undefined', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wsf-340b-'))
  try {
    const configPath = path.join(dir, 'providers.json')
    const runtimePath = path.join(dir, 'runtime.json')
    fs.writeFileSync(configPath, JSON.stringify({
      defaults: { limit: 4, timeoutMs: 5000 },
      providers: [{ id: 'tavily', kind: 'tavily', apiKey: 'k-tavily' }],
    }), 'utf8')
    // An older runtime.json predates the aborts counter.
    fs.writeFileSync(runtimePath, JSON.stringify({
      stats: { tavily: { calls: 2, successes: 2, failures: 0, lastUsedAt: '2026-11-01T00:00:00.000Z', lastOutcome: 'ok' } },
    }), 'utf8')

    const routes = []
    await plugin.apply(makeCtx(routes), {
      configPath,
      runtimePath,
      statePath: path.join(dir, 'state.json'),
      logPath: path.join(dir, 'plugin.log'),
    })
    const res = makeRes()
    await routes.find((entry) => entry.path === plugin.API_BASE)
      .handler(makeReq('GET', `${plugin.API_BASE}/state`), res)
    const stats = JSON.parse(res.body).providers.find((provider) => provider.id === 'tavily').stats
    assert.equal(stats.aborts, 0, 'a missing counter defaults to 0')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
