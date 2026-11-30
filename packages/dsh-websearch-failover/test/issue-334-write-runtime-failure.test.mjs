// #334: a failed runtime.json write must not look like success.
//
// `writeRuntime` swallowed every error into `false`, and the panel-facing
// mutations (reorder / enable / stats reset) ignored the return value: the API
// answered 200, the log said "order -> …", and the panel rendered the new state —
// which existed only in memory. After a restart the change was gone.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { makeProbeBundle } from './probe-bundle.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const probe = makeProbeBundle(path.resolve(here, '..'))
const plugin = await import(`${probe.url}?v=334`)

function makeReq(method, url, body) {
  const payload = body === undefined ? [] : [Buffer.from(JSON.stringify(body))]
  return {
    method,
    url,
    headers: { host: '127.0.0.1' },
    async *[Symbol.asyncIterator]() {
      for (const chunk of payload) yield chunk
    },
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

/** Boot the plugin with runtime.json under a path that cannot be created. */
async function bootUnwritable() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wsf-334-'))
  const blocker = path.join(dir, 'blocked')
  fs.writeFileSync(blocker, 'not a directory', 'utf8')
  const routes = []
  await plugin.apply({
    web: { registerSearchProvider: () => () => {} },
    webServer: { register(route) { routes.push(route); return () => {} } },
    effect(fn) { return fn() },
    on() {},
    emit() {},
    logger: { info() {}, warn() {}, error() {} },
  }, {
    configPath: path.join(dir, 'providers.json'),
    runtimePath: path.join(blocker, 'runtime.json'),
    statePath: path.join(dir, 'state.json'),
    logPath: path.join(dir, 'plugin.log'),
  })
  fs.writeFileSync(path.join(dir, 'providers.json'), JSON.stringify({
    defaults: { limit: 2, timeoutMs: 1000 },
    providers: [{ id: 'a', kind: 'tavily', apiKey: 'k-a' }],
  }), 'utf8')
  const route = routes.find((entry) => entry.path === plugin.API_BASE)
  const post = async (suffix, body) => {
    const res = makeRes()
    await route.handler(makeReq('POST', plugin.API_BASE + suffix, body), res)
    return { status: res.statusCode, json: JSON.parse(res.body) }
  }
  return { dir, post }
}

test('a failed state write is reported, not answered with 200', async () => {
  const { dir, post } = await bootUnwritable()
  try {
    for (const [suffix, body] of [
      ['/order', { order: ['a'] }],
      ['/enable', { id: 'a', enabled: false }],
      ['/stats/reset', {}],
    ]) {
      const answer = await post(suffix, body)
      assert.equal(answer.status, 500, `${suffix} must fail when runtime.json cannot be written`)
      assert.equal(answer.json.error, 'state-write-failed', `${suffix} must name the failure`)
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
