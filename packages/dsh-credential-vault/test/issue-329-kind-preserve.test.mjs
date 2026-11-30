// #329: a partial update that does not mention `kind` must keep the stored kind.
//
// The API documents "Only forward metadata the request actually mentioned", and
// `store.update` implements that for every field (`kind === undefined` keeps the
// previous value). The route used to normalise an absent `kind` to `'other'`, so
// that branch was unreachable: a keep-secret edit silently rewrote an `api-key`
// entry as `other`.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { createApiHandler, API_BASE } from '../lib/api.mjs'
import { createVaultStore } from '../lib/vault-store.js'

const sameOriginHeaders = { host: '127.0.0.1:10100', origin: 'http://127.0.0.1:10100' }

function makeReq(method, url, body, headers = {}) {
  const encoder = new TextEncoder()
  const stream = body === undefined
    ? null
    : new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode(JSON.stringify(body)))
          controller.close()
        },
      })
  return {
    method,
    url,
    headers,
    async *[Symbol.asyncIterator]() {
      if (stream !== null) for await (const chunk of stream) yield chunk
    },
  }
}

function makeRes() {
  const res = { statusCode: 0, headers: {}, body: '' }
  res.writeHead = (status, headers) => {
    res.statusCode = status
    res.headers = headers
  }
  res.end = (text) => {
    res.body += text
  }
  return res
}

async function call(handler, method, url, body) {
  const res = makeRes()
  await handler(makeReq(method, url, body, method === 'GET' ? {} : sameOriginHeaders), res)
  return { status: res.statusCode, json: JSON.parse(res.body || '{}') }
}

function withVault(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'vault-329-'))
  return Promise.resolve(fn(createApiHandler({ store: createVaultStore(dir) })))
    .finally(() => rmSync(dir, { recursive: true, force: true }))
}

async function kindOf(handler, name) {
  const entry = await call(handler, 'GET', `${API_BASE}/entry?name=${encodeURIComponent(name)}`)
  assert.equal(entry.status, 200)
  return entry.json.entry.kind
}

test('a keep-secret edit that omits kind keeps the stored kind', async () => {
  await withVault(async (handler) => {
    const created = await call(handler, 'POST', `${API_BASE}/set`, { name: 'y', kind: 'api-key', secret: 's3cret-value' })
    assert.equal(created.status, 200)
    assert.equal(await kindOf(handler, 'y'), 'api-key')

    const edited = await call(handler, 'POST', `${API_BASE}/set`, { name: 'y', secret: '', service: 'Example' })
    assert.equal(edited.status, 200)
    assert.equal(await kindOf(handler, 'y'), 'api-key', 'omitting kind must not rewrite it to "other"')
  })
})

test('an explicit kind still replaces the stored one', async () => {
  await withVault(async (handler) => {
    await call(handler, 'POST', `${API_BASE}/set`, { name: 'z', kind: 'api-key', secret: 's3cret-value' })
    const edited = await call(handler, 'POST', `${API_BASE}/set`, { name: 'z', kind: 'token', secret: '' })
    assert.equal(edited.status, 200)
    assert.equal(await kindOf(handler, 'z'), 'token')
  })
})

test('an explicit unknown kind is still refused with invalid-kind', async () => {
  await withVault(async (handler) => {
    await call(handler, 'POST', `${API_BASE}/set`, { name: 'w', kind: 'api-key', secret: 's3cret-value' })
    const refused = await call(handler, 'POST', `${API_BASE}/set`, { name: 'w', kind: 'not-a-kind', secret: '' })
    assert.equal(refused.status, 400)
    assert.equal(refused.json.error, 'invalid-kind')
    assert.equal(await kindOf(handler, 'w'), 'api-key')
  })
})
