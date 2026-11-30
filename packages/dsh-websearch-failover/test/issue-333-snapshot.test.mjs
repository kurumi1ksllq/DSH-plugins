// #333 review: the panel must SEE a config-disabled provider to switch it on.
//
// The first fix taught `applyRuntime` to drop `enabled:false` rows unless forced
// on — correct for scheduling, wrong for the snapshot, which is the panel's only
// data source. The row vanished from `/state`, so there was no switch to click and
// the "one-click enable" the README promises could not happen.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { makeProbeBundle } from './probe-bundle.mjs'

const probe = makeProbeBundle(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'))
const plugin = await import(`${probe.url}?v=333-snapshot`)

function makeReq(method, url, body) {
  const payload = body === undefined ? [] : [Buffer.from(JSON.stringify(body))]
  return {
    method,
    url,
    headers: { host: '127.0.0.1', origin: 'http://127.0.0.1' },
    async *[Symbol.asyncIterator]() {
      for (const chunk of payload) yield chunk
    },
  }
}

function makeRes() {
  const res = {
    statusCode: 0,
    chunks: [],
    writeHead(code) { res.statusCode = code },
    end(chunk) { if (chunk !== undefined) res.chunks.push(Buffer.from(String(chunk))) },
    get body() { return Buffer.concat(res.chunks).toString('utf8') },
  }
  return res
}

async function boot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wsf-333s-'))
  const configPath = path.join(dir, 'providers.json')
  fs.writeFileSync(configPath, JSON.stringify({
    defaults: { limit: 2, timeoutMs: 1000 },
    providers: [
      { id: 'on-by-default', kind: 'tavily', apiKey: 'k1' },
      { id: 'off-in-config', kind: 'tavily', apiKey: 'k2', enabled: false },
    ],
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
  const call = async (method, suffix, body) => {
    const res = makeRes()
    await route.handler(makeReq(method, plugin.API_BASE + suffix, body), res)
    return { status: res.statusCode, json: JSON.parse(res.body) }
  }
  return { dir, call }
}

test('a config-disabled provider stays visible and can be switched on', async () => {
  const { dir, call } = await boot()
  try {
    const before = await call('GET', '/state')
    const row = before.json.providers.find((provider) => provider.id === 'off-in-config')
    assert.ok(row, 'the panel must list the config-disabled row')
    assert.equal(row.enabled, false)

    const turnedOn = await call('POST', '/enable', { id: 'off-in-config', enabled: true })
    assert.equal(turnedOn.status, 200)
    const after = turnedOn.json.providers.find((provider) => provider.id === 'off-in-config')
    assert.equal(after.enabled, true, 'the switch must report the provider as enabled')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})