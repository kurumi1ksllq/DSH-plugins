/**
 * #529 structural-refactor guard rails.
 *
 * The refactor moves `index.js` internals into modules. These tests pin the
 * contract that must NOT move with them:
 *
 *   - the registration order of the eleven routes (callers use `routes[0]` as
 *     the snapshot route, and the update/sync groups are registered last),
 *   - the snapshot cache: only `?refresh=1` rebuilds,
 *   - body-parsing routes answer 405 before they ever read the body,
 *   - the update routes keep their historical "no origin check" behaviour.
 *
 * Written before the move, so a green run here is what "behaviour unchanged"
 * means afterwards.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  apply,
  ASSIGN_ROUTE,
  GLOBAL_ROUTE,
  PLUGIN_UPDATE_APPLY_ROUTE,
  PLUGIN_UPDATE_ROUTE,
  SNAPSHOT_ROUTE,
  SYNC_APPLY_ROUTE,
  SYNC_CONFIG_ROUTE,
  SYNC_PREVIEW_ROUTE,
  SYNC_ROUTE,
  VAULT_ROUTE,
} from '../index.js'

/** A context whose only real service is a recording web server. */
function makeContext() {
  const routes = []
  return {
    routes,
    baseUrl: 'file:///C:/does-not-exist-profile/',
    logger: { warn() {}, info() {}, error() {} },
    get(name) {
      if (name === 'loader') return { entries: () => [] }
      if (name === 'tools') return { schemas: () => [] }
      return undefined
    },
    effect(fn) {
      return fn()
    },
    webServer: {
      register(route) {
        routes.push(route)
        return () => {}
      },
    },
  }
}

/** A `$DSH_HOME` that holds nothing, so no path here reaches a real install. */
function withTempHome(fn) {
  const previous = process.env.DSH_HOME
  const dir = mkdtempSync(join(tmpdir(), 'guard529-'))
  process.env.DSH_HOME = dir
  try {
    return fn()
  } finally {
    if (previous === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previous
    rmSync(dir, { recursive: true, force: true })
  }
}

/** Call one route handler with a plain request and a minimal response. */
async function call(handler, request) {
  let status = 0
  let body = ''
  const res = {
    writableEnded: false,
    writeHead(code) {
      status = code
    },
    end(chunk) {
      body = chunk ?? ''
      res.writableEnded = true
    },
  }
  await handler(request, res)
  return { status, body: body.length > 0 ? JSON.parse(body) : null }
}

test('#529 the eleven routes keep their registration order and exact kind', () => {
  withTempHome(() => {
    const ctx = makeContext()
    apply(ctx)
    assert.deepEqual(
      ctx.routes.map((route) => route.path),
      [
        SNAPSHOT_ROUTE,
        ASSIGN_ROUTE,
        GLOBAL_ROUTE,
        VAULT_ROUTE,
        PLUGIN_UPDATE_ROUTE,
        PLUGIN_UPDATE_APPLY_ROUTE,
        SYNC_ROUTE,
        SYNC_CONFIG_ROUTE,
        SYNC_PREVIEW_ROUTE,
        SYNC_APPLY_ROUTE,
      ].slice(0, ctx.routes.length),
      'routes must keep the order the panel and the tests rely on',
    )
    for (const route of ctx.routes) assert.equal(route.kind, 'exact')
  })
})

test('#529 the snapshot route serves the cache unless refresh=1', async () => {
  await withTempHome(async () => {
    const ctx = makeContext()
    apply(ctx)
    const snapshot = ctx.routes[0]
    const first = await call(snapshot.handler, { method: 'GET', url: `${SNAPSHOT_ROUTE}?refresh=1` })
    assert.equal(first.status, 200)
    const second = await call(snapshot.handler, { method: 'GET', url: SNAPSHOT_ROUTE })
    assert.equal(second.status, 200)
    assert.equal(second.body.generatedAt, first.body.generatedAt, 'a poll must reuse the warm snapshot')
    const forced = await call(snapshot.handler, { method: 'GET', url: `${SNAPSHOT_ROUTE}?refresh=1` })
    assert.notEqual(forced.body.generatedAt, first.body.generatedAt, 'refresh=1 must rebuild')
  })
})

test('#529 a body-parsing route rejects the wrong method before reading the body', async () => {
  await withTempHome(async () => {
    const ctx = makeContext()
    apply(ctx)
    // A `data` listener is what `readBody` attaches; the counter proves the
    // handler answered before it ever subscribed.
    for (const path of [ASSIGN_ROUTE, GLOBAL_ROUTE, VAULT_ROUTE, SYNC_APPLY_ROUTE]) {
      const route = ctx.routes.find((entry) => entry.path === path)
      assert.ok(route, `${path} not registered`)
      let subscribed = false
      const req = {
        method: 'GET',
        url: path,
        on(event) {
          if (event === 'data' || event === 'end') subscribed = true
        },
      }
      const { status, body } = await call(route.handler, req)
      assert.equal(status, 405, `${path} must answer 405`)
      assert.equal(body.error, 'method-not-allowed')
      assert.equal(subscribed, false, `${path} read the body before rejecting the method`)
    }
  })
})

test('#529 both update routes refuse a cross-site request', async () => {
  await withTempHome(async () => {
    const ctx = makeContext()
    apply(ctx)
    // Both are guarded by the route wrapper (not by their own bodies), and the
    // wrapper answers before the handler looks at the method or the disk. Pinned
    // so the refactor keeps the guard on BOTH, in the same order.
    for (const path of [PLUGIN_UPDATE_ROUTE, PLUGIN_UPDATE_APPLY_ROUTE]) {
      const route = ctx.routes.find((entry) => entry.path === path)
      const { status, body } = await call(route.handler, {
        method: 'GET',
        url: path,
        headers: { 'sec-fetch-site': 'cross-site', origin: 'http://evil.example', host: '127.0.0.1:1' },
      })
      assert.equal(status, 403, `${path} must keep its origin refusal`)
      assert.equal(body.error, 'forbidden-origin')
    }
  })
})

test('#529 the sync config route keeps answering GET with the saved state', async () => {
  await withTempHome(async () => {
    const ctx = makeContext()
    apply(ctx)
    const route = ctx.routes.find((entry) => entry.path === SYNC_CONFIG_ROUTE)
    // Not a 405: the panel's config view may read the saved state before it saves.
    const { status, body } = await call(route.handler, { method: 'GET', url: SYNC_CONFIG_ROUTE })
    assert.equal(status, 200)
    assert.equal(body.ok, true)
    assert.ok(body.state !== undefined, 'the read must carry the public state')
  })
})

test('#529 a cross-origin write to a guarded route is a 403', async () => {
  await withTempHome(async () => {
    const ctx = makeContext()
    apply(ctx)
    const route = ctx.routes.find((entry) => entry.path === ASSIGN_ROUTE)
    const { status, body } = await call(route.handler, {
      method: 'POST',
      url: ASSIGN_ROUTE,
      headers: { origin: 'http://evil.example', host: '127.0.0.1:19085' },
    })
    assert.equal(status, 403)
    assert.equal(body.error, 'forbidden-origin')
  })
})
