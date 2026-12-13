/**
 * One registration path for every HTTP surface this plugin exposes.
 *
 * The host's `ctx.webServer.register` takes an exact path and a handler that
 * writes its own response, so each surface used to carry its own copy of the
 * same five lines: method guard, origin guard, JSON body read, error wrapping.
 * They disagreed in small ways that matter (which route answered 403 before
 * 405, which one read the body before rejecting the method), so this module
 * keeps the *behaviour* explicit in a route table and shares the mechanics.
 *
 * A handler is `async (ctx, req, res) => ({ status, payload })`; a handler that
 * already answered (the update sequence streams its progress) reports
 * `answered: true` and the wrapper writes nothing more.
 */

/** @typedef {{status: number, payload: object, answered?: boolean}} RouteResult */

/**
 * A JSON body rejected before a handler ran.
 *
 * `status`/`payload` are what the route answers; the wrapper writes them, so a
 * handler can never answer a parse failure twice.
 */
export class HttpError extends Error {
  constructor(status, payload) {
    super(payload?.error ?? 'http-error')
    this.status = status
    this.payload = payload
  }
}

/** JSON response writer used by every route. */
export function sendJson(res, status, payload) {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  })
  res.end(body)
}

/** The request method, upper-cased; a request without one is treated as GET. */
export function methodOf(req) {
  return typeof req.method === 'string' ? req.method.toUpperCase() : 'GET'
}

/** `405` for every route: same status, same body, wherever it is answered. */
export function methodNotAllowed() {
  return { status: 405, payload: { ok: false, error: 'method-not-allowed' } }
}

/** The request's query string, with a missing/garbled URL treated as empty. */
export function queryOf(req, base = 'http://localhost') {
  try {
    return new URL(req.url ?? '/', base).searchParams
  } catch {
    return new URLSearchParams()
  }
}

const MAX_BODY_BYTES = 64 * 1024

/**
 * Read the request body as UTF-8 text.
 *
 * Oversized bodies destroy the socket instead of buffering: a client that keeps
 * streaming would otherwise hang the handler until its own socket timeout.
 * @param {import('node:http').IncomingMessage} req
 * @param {number} [limit]
 * @returns {Promise<string>}
 */
export function readBody(req, limit = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) {
        // A plain Error, NOT an HttpError, on purpose: the routes that wrapped
        // this call in their own try (assign/global/vault) turned it into a 400,
        // while the two sync routes let it reach the route wrapper as a 500.
        // That split is the shipped behaviour, so the caller decides, not here.
        req.destroy()
        reject(new Error(`请求体超过 ${limit} 字节`))
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

/**
 * Read a JSON object body.
 *
 * `empty` names the value an absent body stands for: routes that treat "no
 * body" as "no fields to change" pass `{}`, while routes that need fields pass
 * `null` (an absent body is then a 400, as before). `message` is the prefix the
 * route used before it parsed — kept so the error text does not drift.
 *
 * @param {import('node:http').IncomingMessage} req
 * @param {{empty?: object|null, message?: string}} [options]
 * @returns {Promise<object>}
 */
export async function readJsonBody(req, { empty = null, message = '请求体不是合法 JSON：' } = {}) {
  const text = await readBody(req)
  // An absent body is its own decision, taken BEFORE parsing: a route that
  // accepts "no fields" gets its default, and one that needs fields reaches the
  // same 400 an unparsable body does — never a silent `null` through JSON.parse.
  if (text.length === 0) {
    if (empty === null) throw new HttpError(400, { ok: false, error: `${message}Unexpected end of JSON input` })
    return { ...empty }
  }
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    if (message === '') {
      // A route that answered a parse failure with its own literal text, before
      // the body reader had to explain itself.
      throw new HttpError(400, { ok: false, error: '请求体不是合法 JSON' })
    }
    throw new HttpError(400, { ok: false, error: `${message}${error?.message ?? error}` })
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new HttpError(400, { ok: false, error: '请求体必须是对象' })
  }
  return parsed
}

/**
 * Read a JSON object body the way the three write routes always did.
 *
 * `readBody` runs INSIDE this route's own try, so an oversized body answers
 * `oversizedLabel` as a 400 — the shipped behaviour for assign/global/vault —
 * while a parse failure answers `message` + the parser's complaint. The sync
 * routes deliberately do not use this: their oversized body has always
 * surfaced as a 500 from the route wrapper.
 *
 * @param {import('node:http').IncomingMessage} req
 * @param {string} message prefix for a parse failure (`请求体无法解析：`)
 * @param {object|null} empty value for an absent body; `null` rejects it
 * @param {string} oversizedLabel prefix for an oversized body (`写入失败：`)
 * @returns {Promise<object>}
 */
export async function readObjectBody(req, message, empty, oversizedLabel) {
  try {
    return await readJsonBody(req, { empty, message })
  } catch (error) {
    if (error instanceof HttpError) throw error
    throw new HttpError(400, { ok: false, error: `${oversizedLabel}${error?.message ?? error}` })
  }
}

/**
 * Wrap a handler into a `ctx.webServer.register` handler.
 *
 * Order matters and is pinned by tests: `guard` (origin) runs before the method
 * check on the routes that have it, so a cross-site request is refused even
 * when it carries the wrong method. Routes without `guard` answer the method
 * check first, which is why none of them attach a body reader before it.
 *
 * @param {{
 *   handler: (ctx: object, req: object, res: object) => Promise<RouteResult>,
 *   guard?: boolean,
 *   guardedFirst?: boolean,
 *   label: string,
 * }} spec
 */
export function wrapHandler({ handler, guard = false, guardedFirst = false, label }, { isForbiddenOrigin }) {
  return async (ctx, req, res) => {
    try {
      if (guard && guardedFirst && isForbiddenOrigin(req)) {
        sendJson(res, 403, { ok: false, error: 'forbidden-origin' })
        return
      }
      const result = await handler(ctx, req, res)
      if (result === undefined || result?.answered === true) return
      if (res.writableEnded !== true) sendJson(res, result.status, result.payload)
    } catch (error) {
      if (res.writableEnded === true) return
      if (error instanceof HttpError) {
        sendJson(res, error.status, error.payload)
        return
      }
      sendJson(res, 500, { ok: false, error: `${label}失败：${error?.message ?? error}` })
    }
  }
}

/**
 * Register the SURFACE routes (`{ path, handler, ... }`) in order.
 *
 * The wrapped handler is baked with its own `ctx` here, because the host calls
 * a registered handler with `(req, res)` only — the context it was registered
 * on is the one it acts for.
 *
 * `guardedFirst` is how the origin guard lands in front of the method check on
 * the update routes — the shape that shipped, kept on purpose.
 * @param {object} ctx
 * @param {{isForbiddenOrigin: Function}} deps
 * @param {Array<object>} routes
 */
export function registerRoutes(ctx, { isForbiddenOrigin }, routes) {
  for (const route of routes) {
    const handle = wrapHandler(route, { isForbiddenOrigin })
    ctx.effect(() =>
      ctx.webServer.register({
        kind: 'exact',
        path: route.path,
        handler: (req, res) => handle(ctx, req, res),
      }),
    )
  }
}

