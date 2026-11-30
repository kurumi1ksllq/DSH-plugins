// #330: a basic-auth instance needs no API key, so no key may be demanded.
//
// `search` resolved a key BEFORE the adapter ran, unconditionally. A SearXNG
// provider configured with `auth: { type: 'basic', usernameEnv, passwordEnv }`
// and no key fields therefore failed with KEY_MISSING, was classified as an auth
// failure and cooled down for 86400 s — a healthy local instance disabled for a
// day, with an error message about a key it never uses.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { loadConfig, probeAll, search } from '../lib/core.mjs'

const realFetch = globalThis.fetch

function withSearxng(doc, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wsf-330-'))
  const configPath = path.join(dir, 'providers.json')
  fs.writeFileSync(configPath, JSON.stringify(doc), 'utf8')
  const seen = []
  globalThis.fetch = async (url, init = {}) => {
    seen.push({ url: String(url), headers: init.headers ?? {} })
    return new Response(JSON.stringify({ results: [{ title: 'S', url: 'https://s.example/1', content: 'hit' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }
  process.env.SX_USER = 'alice'
  process.env.SX_PASS = 'hunter2'
  return Promise.resolve(fn({ dir, configPath, seen })).finally(() => {
    globalThis.fetch = realFetch
    delete process.env.SX_USER
    delete process.env.SX_PASS
    fs.rmSync(dir, { recursive: true, force: true })
  })
}

const basicProvider = {
  id: 'sx',
  kind: 'searxng',
  endpoint: 'https://sx.test/search',
  auth: { type: 'basic', usernameEnv: 'SX_USER', passwordEnv: 'SX_PASS' },
}

test('a basic-auth provider is searched without any API key field', async () => {
  await withSearxng({ defaults: { limit: 3, timeoutMs: 1000 }, providers: [basicProvider] }, async ({ configPath, seen, dir }) => {
    const config = loadConfig(configPath)
    const statePath = path.join(dir, 'state.json')
    const result = await search({ query: 'hello', limit: 2, config, statePath })
    assert.equal(result.provider, 'sx')
    assert.equal(result.sources.length, 1)
    assert.match(seen[0].headers.authorization, /^Basic /, 'the Basic credential must be sent')
    assert.equal(fs.existsSync(statePath), false, 'a healthy provider must not be put on cooldown')
  })
})

test('probeAll also runs a basic-auth provider without a key', async () => {
  await withSearxng({ defaults: { limit: 3, timeoutMs: 1000 }, providers: [basicProvider] }, async ({ configPath }) => {
    const config = loadConfig(configPath)
    const results = await probeAll({ config })
    assert.equal(results[0].ok, true)
  })
})

test('the panel reports a basic-auth provider as configured only when its envs resolve', async () => {
  const { makeProbeBundle } = await import('./probe-bundle.mjs')
  const path = await import('node:path')
  const { fileURLToPath } = await import('node:url')
  const plugin = await import(`${makeProbeBundle(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')).url}?v=330b`)

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wsf-330b-'))
  try {
    const configPath = path.join(dir, 'providers.json')
    fs.writeFileSync(configPath, JSON.stringify({
      defaults: { limit: 2, timeoutMs: 1000 },
      providers: [basicProvider],
    }), 'utf8')
    const routes = []
    await plugin.apply({
      web: { registerSearchProvider: () => () => {} },
      webServer: { register(route) { routes.push(route); return () => {} } },
      effect(fn) { return fn() },
      on() {},
      emit() {},
      logger: { info() {}, warn() {}, error() {} },
    }, {
      configPath,
      runtimePath: path.join(dir, 'runtime.json'),
      statePath: path.join(dir, 'state.json'),
      logPath: path.join(dir, 'plugin.log'),
    })
    const route = routes.find((entry) => entry.path === plugin.API_BASE)
    const state = async () => {
      const res = {
        statusCode: 0,
        chunks: [],
        writeHead() {},
        end(chunk) { if (chunk !== undefined) res.chunks.push(Buffer.from(String(chunk))) },
        get body() { return Buffer.concat(res.chunks).toString('utf8') },
      }
      await route.handler({ method: 'GET', url: `${plugin.API_BASE}/state`, headers: {}, async *[Symbol.asyncIterator]() {} }, res)
      return JSON.parse(res.body)
    }

    process.env.SX_USER = 'alice'
    process.env.SX_PASS = 'hunter2'
    assert.equal((await state()).providers[0].keyPresent, true)

    delete process.env.SX_USER
    delete process.env.SX_PASS
    assert.equal((await state()).providers[0].keyPresent, false, 'a missing basic credential must not look configured')
  } finally {
    delete process.env.SX_USER
    delete process.env.SX_PASS
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
