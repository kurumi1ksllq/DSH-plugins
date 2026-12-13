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

test('#529 the ten routes keep their registration order and exact kind', () => {
  withTempHome(() => {
    const ctx = makeContext()
    apply(ctx)
    // The full list, not a prefix: a dropped tail route must fail here.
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
      ],
      'routes must keep the order the panel and the tests rely on',
    )
    assert.equal(ctx.routes.length, 10, 'exactly ten surfaces')
    for (const route of ctx.routes) assert.equal(route.kind, 'exact')
  })
})

test('#529 the snapshot route serves the cache unless refresh=1', async () => {
  await withTempHome(async () => {
    const ctx = makeContext()
    apply(ctx)
    // Rebuilding is observable without a clock: the snapshot reports how many
    // times it was built (the counter lives in the module, so a rebuild after
    // `refresh=1` is the only way it moves).
    const snapshot = ctx.routes[0]
    const first = await call(snapshot.handler, { method: 'GET', url: `${SNAPSHOT_ROUTE}?refresh=1` })
    assert.equal(first.status, 200)
    const builtAfterFirst = first.body.buildCount
    const second = await call(snapshot.handler, { method: 'GET', url: SNAPSHOT_ROUTE })
    assert.equal(second.status, 200)
    assert.equal(second.body.buildCount, builtAfterFirst, 'a poll must reuse the warm snapshot')
    assert.equal(second.body.generatedAt, first.body.generatedAt)
    const forced = await call(snapshot.handler, { method: 'GET', url: `${SNAPSHOT_ROUTE}?refresh=1` })
    assert.equal(forced.body.buildCount, builtAfterFirst + 1, 'refresh=1 must rebuild exactly once')
  })
})

test('#529 a body-parsing route rejects the wrong method before reading the body', async () => {
  await withTempHome(async () => {
    const ctx = makeContext()
    apply(ctx)
    // `readBody` can subscribe through `on()` OR by iterating the request, so
    // both handshakes are counted: a handler that read the body first shows up
    // whichever way the reader asks for it.
    for (const path of [ASSIGN_ROUTE, GLOBAL_ROUTE, VAULT_ROUTE, SYNC_APPLY_ROUTE]) {
      const route = ctx.routes.find((entry) => entry.path === path)
      assert.ok(route, `${path} not registered`)
      let touched = false
      const req = {
        method: 'GET',
        url: path,
        on() {
          touched = true
        },
        get [Symbol.asyncIterator]() {
          touched = true
          return async function* empty() {}
        },
      }
      const { status, body } = await call(route.handler, req)
      assert.equal(status, 405, `${path} must answer 405`)
      assert.equal(body.error, 'method-not-allowed')
      assert.equal(touched, false, `${path} reached for the body before rejecting the method`)
    }
  })
})

test('#529 an absent body is a 400 on routes that need fields, and a default on sync', async () => {
  await withTempHome(async () => {
    const ctx = makeContext()
    apply(ctx)
    const postEmpty = async (path) => {
      const emitter = new EventEmitter()
      const req = { method: 'POST', url: path, on: (event, fn) => emitter.on(event, fn), destroy() {} }
      const pending = call(ctx.routes.find((entry) => entry.path === path).handler, req)
      // `readBody` resolves on 'end', which a real socket emits once with no data.
      emitter.emit('end')
      return pending
    }
    // assign/global/vault need fields: an absent body is the same 400 main gave
    // (`请求体无法解析：Unexpected end of JSON input`), not a silent `null`.
    for (const path of [ASSIGN_ROUTE, GLOBAL_ROUTE, VAULT_ROUTE]) {
      const { status, body } = await postEmpty(path)
      assert.equal(status, 400, `${path} must reject an absent body`)
      assert.match(body.error, /^请求体无法解析：/, `${path} must keep main's prefix, got ${body.error}`)
    }
    // sync/config and sync/apply treat "no body" as "no fields to change", so
    // they must reach the HANDLER — a parse-level 400 here would be the bug.
    for (const path of [SYNC_CONFIG_ROUTE, SYNC_APPLY_ROUTE]) {
      const { status, body } = await postEmpty(path)
      assert.doesNotMatch(
        String(body?.error),
        /请求体/,
        `${path} must not fail while parsing an absent body, got ${status} ${JSON.stringify(body)}`,
      )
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

test('#529 a normal guarded route answers 405 before it looks at the origin', async () => {
  await withTempHome(async () => {
    const ctx = makeContext()
    apply(ctx)
    // main's order for every route except the two update ones: the method check
    // comes FIRST, so a cross-site GET is a 405, not a 403. Flipping guard order
    // on one of these silently changes what the panel sees.
    const emitter = new EventEmitter()
    const { status, body } = await call(ctx.routes.find((entry) => entry.path === ASSIGN_ROUTE).handler, {
      method: 'GET',
      url: ASSIGN_ROUTE,
      headers: { origin: 'http://evil.example', host: '127.0.0.1:19085' },
      on: (event, fn) => emitter.on(event, fn),
      destroy() {},
    })
    assert.equal(status, 405, 'the method check must answer first on a non-update route')
    assert.equal(body.error, 'method-not-allowed')
  })
})

test('#529 a parse failure keeps the wording each route shipped with', async () => {
  await withTempHome(async () => {
    const ctx = makeContext()
    apply(ctx)
    const postText = async (path, text) => {
      const emitter = new EventEmitter()
      const req = { method: 'POST', url: path, on: (event, fn) => emitter.on(event, fn), destroy() {} }
      const pending = call(ctx.routes.find((entry) => entry.path === path).handler, req)
      emitter.emit('data', Buffer.from(text))
      emitter.emit('end')
      return pending
    }
    // The write routes prefixed the parser's complaint; the sync routes answered
    // with one literal sentence and nothing appended. Merging them would glue a
    // prefix onto raw parser output.
    for (const path of [ASSIGN_ROUTE, GLOBAL_ROUTE, VAULT_ROUTE]) {
      const { status, body } = await postText(path, '{bad')
      assert.equal(status, 400)
      assert.match(body.error, /^请求体无法解析：/, `${path} lost its prefix: ${body.error}`)
      assert.match(body.error, /JSON|property name|Unexpected/i, `${path} lost the parser detail: ${body.error}`)
    }
    for (const path of [SYNC_CONFIG_ROUTE, SYNC_APPLY_ROUTE]) {
      const { status, body } = await postText(path, '{bad')
      assert.equal(status, 400)
      assert.equal(body.error, '请求体不是合法 JSON', `${path} must answer the literal sentence, got ${body.error}`)
    }
  })
})

test('#529 a read-only sync route stays reachable cross-site', async () => {
  await withTempHome(async () => {
    const ctx = makeContext()
    apply(ctx)
    // These two never guarded: a cross-site GET that changes nothing is answered,
    // and the refactor must not start refusing it.
    for (const path of [SYNC_ROUTE, SYNC_PREVIEW_ROUTE]) {
      const { status } = await call(ctx.routes.find((entry) => entry.path === path).handler, {
        method: 'GET',
        url: `${path}?refresh=1`,
        headers: { 'sec-fetch-site': 'cross-site', origin: 'http://evil.example', host: '127.0.0.1:1' },
      })
      assert.notEqual(status, 403, `${path} must stay readable cross-site (main answered it)`)
    }
  })
})

test('#529 an oversized body keeps its shipped status per route', async () => {
  await withTempHome(async () => {
    const ctx = makeContext()
    apply(ctx)
    const tooBig = Buffer.alloc(70 * 1024, 0x61)
    const postBig = async (path) => {
      const emitter = new EventEmitter()
      const req = { method: 'POST', url: path, on: (event, fn) => emitter.on(event, fn), destroy() {} }
      const pending = call(ctx.routes.find((entry) => entry.path === path).handler, req)
      emitter.emit('data', tooBig)
      return pending
    }
    // assign/global/vault read the body inside their own try: 400.
    const assigned = await postBig(ASSIGN_ROUTE)
    assert.equal(assigned.status, 400, `assign must answer 400, got ${assigned.status}`)
    assert.match(assigned.body.error, /请求体超过/)
    // The sync routes let it reach the wrapper: 500, with the route's label.
    const synced = await postBig(SYNC_APPLY_ROUTE)
    assert.equal(synced.status, 500, `sync apply must stay a 500, got ${synced.status}`)
    assert.match(synced.body.error, /同步执行失败：请求体超过/)
  })
})
