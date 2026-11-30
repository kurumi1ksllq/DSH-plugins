// Balance probing for the websearch-failover bundle.
//
// Providers bill in wildly different units (credits, dollars, requests,
// percent, tokens). Every probe is normalized to one record so the sidebar can
// draw a proportional bar no matter what the upstream reports.
import { fillTemplateVars } from './template.mjs'

export const BALANCE_UNITS = new Set(['credits', 'usd', 'percent', 'requests', 'tokens', 'unknown'])

/**
 * How a provider's quota comes back:
 *   period-end         the upstream reports the end of its billing period
 *   monthly-first      a fixed first-of-month reset (Tavily)
 *   monthly-allowance  a monthly free allowance renews, paid credits do not (Parallel)
 *   none               prepaid/usage billing that never resets monthly (Exa)
 */
export const RESET_KINDS = new Set(['period-end', 'monthly-first', 'monthly-allowance', 'none'])

/** Providers whose monthly reset is documented but absent from their usage API. */
const RESET_POLICY = {
  tavily: 'monthly-first',
  parallel: 'monthly-allowance',
}

function toNumber(value) {
  if (value === null || value === undefined || value === '') return null
  const number = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(number) ? number : null
}

function clamp(value) {
  if (!Number.isFinite(value)) return null
  if (value < 0) return 0
  if (value > 1) return 1
  return Math.round(value * 1e4) / 1e4
}

function getPath(object, dotted) {
  if (!dotted) return undefined
  let node = object
  for (const part of dotted.split('.')) {
    if (node == null) return undefined
    node = Array.isArray(node) && /^\d+$/.test(part) ? node[Number(part)] : node[part]
  }
  return node
}

/** Read the first resolvable path from a string or a candidate array. */
function readPath(object, spec) {
  const candidates = Array.isArray(spec) ? spec : [spec]
  for (const candidate of candidates) {
    const value = getPath(object, candidate)
    if (value !== undefined && value !== null) return value
  }
  return undefined
}

function parseStamp(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.round(value)
  if (typeof value !== 'string' || value.length === 0) return null
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : null
}

/** Next month's first day, 00:00 UTC, as epoch milliseconds. */
export function nextMonthFirst(now = Date.now()) {
  const date = new Date(Number.isFinite(now) ? now : Date.now())
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1, 0, 0, 0, 0)
}

/** Resolve the reset rule for a provider from its spec or the built-in policy. */
function resetRuleOf(provider, spec) {
  const declared = spec?.reset
  if (declared && RESET_KINDS.has(declared.kind)) return declared
  const policy = RESET_POLICY[provider?.kind]
  return policy ? { kind: policy } : { kind: 'none' }
}

/** Compute `{ resetKind, resetsAt }`; `json` is undefined when no payload arrived. */
function resetOf(provider, spec, json, now) {
  const rule = resetRuleOf(provider, spec)
  if (rule.kind === 'monthly-first' || rule.kind === 'monthly-allowance') {
    return { resetKind: rule.kind, resetsAt: nextMonthFirst(now) }
  }
  if (rule.kind === 'period-end') {
    return { resetKind: rule.kind, resetsAt: json === undefined ? null : parseStamp(readPath(json, rule.path)) }
  }
  return { resetKind: 'none', resetsAt: null }
}

/**
 * Normalize one balance reading.
 * @param {{remaining?: any, total?: any, used?: any, unit?: string, status?: string, source?: string, detail?: string, now?: number, resetsAt?: any, resetKind?: string}} raw
 */
export function normalizeBalance(raw = {}) {
  // #271 R15 F2: a negative remaining used to flow into the panel and the ratio
  // math; clamp to 0 — "0 left" is the truthful reading of "in the red".
  const remaining = toNumber(raw.remaining) === null ? null : Math.max(0, toNumber(raw.remaining))
  const total = toNumber(raw.total)
  const used = toNumber(raw.used)
  const unit = BALANCE_UNITS.has(raw.unit) ? raw.unit : raw.unit === undefined ? 'credits' : 'unknown'
  const resetsAt = toNumber(raw.resetsAt)
  const resetKind = RESET_KINDS.has(raw.resetKind) ? raw.resetKind : 'none'

  let ratio = null
  if (unit === 'percent' && remaining !== null && total === null) ratio = clamp(remaining / 100)
  else if (total !== null && total > 0) {
    if (remaining !== null) ratio = clamp(remaining / total)
    else if (used !== null) ratio = clamp(1 - used / total)
  }

  const status = raw.status === 'error' ? 'error' : remaining === null && used === null ? 'unknown' : 'ok'

  return {
    status,
    remaining,
    total,
    used,
    unit,
    ratio,
    source: typeof raw.source === 'string' && raw.source.length > 0 ? raw.source : 'api',
    detail: typeof raw.detail === 'string' ? raw.detail.slice(0, 300) : '',
    fetchedAt: Number.isFinite(raw.now) ? raw.now : Date.now(),
    resetKind,
    resetsAt: resetsAt === null ? null : Math.round(resetsAt),
  }
}

function roundAmount(value) {
  const rounded = Math.round(value * 100) / 100
  return Number.isInteger(rounded) ? String(rounded) : String(rounded)
}

/** Render a balance for the panel: "812.5 credits", "$4.20", "40%". */
export function formatBalance(balance) {
  const remaining = toNumber(balance?.remaining)
  if (remaining === null) return 'unknown'
  const unit = balance?.unit ?? 'unknown'
  if (unit === 'usd') return `$${remaining.toFixed(2)}`
  if (unit === 'percent') return `${roundAmount(remaining)}%`
  if (unit === 'credits') return `${roundAmount(remaining)} credits`
  if (unit === 'requests') return `${roundAmount(remaining)} requests`
  if (unit === 'tokens') return `${roundAmount(remaining)} tokens`
  return `${roundAmount(remaining)}`
}

// Built-in probes, keyed by provider kind. `request.url`/headers may contain
// `${key}`; response paths are dot-noted, may index arrays numerically, and may
// be a list of alternative paths (first one that resolves wins).
// Endpoints verified against the live APIs on 2026-10-24:
//   firecrawl v2 → { data: { remainingCredits, planCredits } } (v1 uses snake_case)
//   tavily       → { account: { plan_usage, plan_limit }, key: { usage, limit } }
const BUILTIN_SPECS = {
  firecrawl: {
    request: {
      method: 'GET',
      url: 'https://api.firecrawl.dev/v2/team/credit-usage',
      headers: { authorization: 'Bearer ${key}' },
    },
    response: {
      remainingPath: ['data.remainingCredits', 'data.remaining_credits'],
      totalPath: ['data.planCredits', 'data.plan_credits'],
    },
    reset: { kind: 'period-end', path: ['data.billingPeriodEnd', 'data.billing_period_end'] },
    unit: 'credits',
  },
  tavily: {
    request: { method: 'GET', url: 'https://api.tavily.com/usage', headers: { authorization: 'Bearer ${key}' } },
    response: { usedPath: 'account.plan_usage', totalPath: 'account.plan_limit' },
    reset: { kind: 'monthly-first' },
    unit: 'credits',
  },
}

function resolveSpec(provider) {
  const declared = provider?.balance
  if (declared && typeof declared === 'object' && declared.request && typeof declared.request === 'object') {
    return {
      request: declared.request,
      response: declared.response && typeof declared.response === 'object' ? declared.response : {},
      reset: declared.reset && typeof declared.reset === 'object' ? declared.reset : undefined,
      unit: declared.unit,
      detail: declared.detail,
    }
  }
  const builtin = BUILTIN_SPECS[provider?.kind]
  return builtin ? { ...builtin, detail: builtin.detail } : null
}

function fillTemplate(value, key) {
  if (typeof value === 'string') return fillTemplateVars(value, { key })
  if (Array.isArray(value)) return value.map((item) => fillTemplate(item, key))
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, fillTemplate(item, key)]))
  }
  return value
}

function unknownBalance(detail, now, reset = { resetKind: 'none', resetsAt: null }) {
  return {
    status: 'unknown',
    remaining: null,
    total: null,
    used: null,
    unit: 'unknown',
    ratio: null,
    source: 'none',
    detail,
    fetchedAt: now,
    resetKind: reset.resetKind,
    resetsAt: reset.resetsAt,
  }
}

/**
 * Probe one provider's balance. Never throws: every failure becomes a record
 * with `status: 'error'`, `status: 'timeout'` (its own state since #246: a slow
 * probe is neither an upstream failure nor a search cooldown) or `status:
 * 'unknown'`, plus a short `detail`.
 *
 * @param {object} provider provider config row
 * @param {{key?: string, now?: number, fetchImpl?: typeof fetch, timeoutMs?: number, signal?: AbortSignal}} [options]
 */
export async function probeBalance(provider, options = {}) {
  const now = Number.isFinite(options.now) ? options.now : Date.now()
  const fetchImpl = options.fetchImpl ?? globalThis.fetch
  const spec = resolveSpec(provider)
  if (!spec) return unknownBalance('no-balance-api', now, resetOf(provider, null, undefined, now))

  const key = typeof options.key === 'string' ? options.key : ''
  // #336: a keyOptional provider (a keyless local instance) still has a balance
  // endpoint; returning key-missing meant it was never probed at all.
  if (key.length === 0 && provider?.keyOptional !== true) {
    return unknownBalance('key-missing', now, resetOf(provider, spec, undefined, now))
  }

  const request = spec.request
  const url = fillTemplate(String(request.url ?? ''), key)
  if (url.length === 0) return unknownBalance('no-balance-api', now, resetOf(provider, spec, undefined, now))
  const method = String(request.method ?? 'GET').toUpperCase()
  const headers = {}
  for (const [name, value] of Object.entries(request.headers ?? {})) headers[name] = fillTemplate(value, key)
  if (headers.accept === undefined) headers.accept = 'application/json'
  let body
  if (request.body !== undefined) {
    body = JSON.stringify(fillTemplate(request.body, key))
    if (headers['content-type'] === undefined) headers['content-type'] = 'application/json'
  }

  // #335: `0` (users write it for "no limit"), negatives and values above the
  // 32-bit timer ceiling all became a 0–1 ms timer — the probe aborted before the
  // request left and every refresh showed "timeout" for a healthy provider.
  const MAX_PROBE_TIMEOUT_MS = 2 ** 31 - 1
  const timeoutMs = Number.isFinite(options.timeoutMs)
    && options.timeoutMs > 0
    && options.timeoutMs <= MAX_PROBE_TIMEOUT_MS
    ? options.timeoutMs
    : 8000
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort(new Error(`balance probe timeout after ${timeoutMs}ms`))
  }, timeoutMs)
  const onAbort = () => controller.abort(options.signal?.reason)
  options.signal?.addEventListener?.('abort', onAbort, { once: true })

  let response
  let text
  try {
    response = await fetchImpl(url, { method, headers, ...(body === undefined ? {} : { body }), signal: controller.signal, redirect: 'error' })
    text = await response.text()
  } catch (error) {
    return {
      ...unknownBalance(String(error?.message ?? error).slice(0, 300), now, resetOf(provider, spec, undefined, now)),
      // #246: 探测超时是独立状态——它不是上游报错,也不是搜索冷却。
      status: timedOut ? 'timeout' : 'error',
    }
  } finally {
    clearTimeout(timer)
    options.signal?.removeEventListener?.('abort', onAbort)
  }

  if (!response.ok) {
    return {
      ...unknownBalance(`HTTP ${response.status} ${String(text ?? '').slice(0, 160)}`, now, resetOf(provider, spec, undefined, now)),
      status: 'error',
      source: 'api',
    }
  }

  let json
  try {
    json = text && text.length > 0 ? JSON.parse(text) : undefined
  } catch {
    return {
      ...unknownBalance('unparseable balance response', now, resetOf(provider, spec, undefined, now)),
      status: 'error',
      source: 'api',
    }
  }
  if (json === undefined) {
    return {
      ...unknownBalance('empty balance response', now, resetOf(provider, spec, undefined, now)),
      status: 'error',
      source: 'api',
    }
  }

  const paths = spec.response ?? {}
  const total = toNumber(readPath(json, paths.totalPath))
  const used = toNumber(readPath(json, paths.usedPath))
  let remaining = toNumber(readPath(json, paths.remainingPath))
  if (remaining === null && used !== null && total !== null) remaining = total - used

  const reset = resetOf(provider, spec, json, now)
  return normalizeBalance({
    remaining,
    total,
    used,
    unit: spec.unit,
    now,
    source: 'api',
    detail: spec.detail,
    resetKind: reset.resetKind,
    resetsAt: reset.resetsAt,
  })
}
