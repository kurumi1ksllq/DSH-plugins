/**
 * dsh-websearch-failover — host half.
 *
 * Registers one `ctx.web` search provider that walks the user's ordered
 * provider list (top = priority) with quota-aware cooldown, and serves the
 * small HTTP API behind the sidebar panel that shows each provider's balance
 * regardless of billing unit (credits / USD / percent / requests / tokens).
 *
 * Config:  $WEBSEARCH_FAILOVER_CONFIG  or  $DSH_HOME/websearch-failover/providers.json
 * Runtime: $WEBSEARCH_FAILOVER_RUNTIME or  $DSH_HOME/websearch-failover/runtime.json
 * Log:     $DSH_HOME/websearch-failover/plugin.log
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import {
  SearchError,
  clearCooldown,
  defaultConfigPath,
  defaultStatePath,
  loadConfig,
  readState,
  resolveKey,
  providerNeedsKey,
  search as coreSearch,
} from './lib/core.mjs'
import {applyRuntime,
  defaultRuntimePath,
  readRuntime,
  recordResult,
  reorder as reorderRuntime,
  setBalance,
  setEnabled as setEnabledRuntime,
  writeRuntime,
  writeRuntimeOrThrow,
  createMutex, resetStats } from './lib/runtime.mjs'
import { probeBalance } from './lib/balance.mjs'
import { API_BASE, createApiHandler } from './lib/api.mjs'
import { truncate } from './lib/http.mjs'

/** Registered provider id; pin it with `- id: web / config: searchProvider: ...`. */
export const SEARCH_PROVIDER_ID = 'websearch-failover'

/** HTTP route prefix claimed by this plugin (see lib/api.mjs). */
export { API_BASE }

/** Cordis service dependencies. */
export const inject = ['web', 'webServer']

function envValue(name) {
  const value = process.env[name]
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined
}

function defaultLogPath() {
  const home = envValue('DSH_HOME') || path.join(os.homedir(), '.dsh')
  return path.join(home, 'websearch-failover', 'plugin.log')
}

function prettyLabel(id) {
  return String(id)
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase())
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/**
 * Append one line to the plugin log. Logging is best-effort: a read-only or
 * missing log location must never fail a search.
 */
function appendLog(logPath, line) {
  try {
    fs.mkdirSync(path.dirname(logPath), { recursive: true })
    fs.appendFileSync(logPath, `[${new Date().toISOString()}] ${line}\n`, 'utf8')
  } catch {
    /* diagnostics only */
  }
}

function formatAttempts(attempts) {
  if (!Array.isArray(attempts) || attempts.length === 0) return '(none)'
  return attempts
    .map((attempt) => {
      const suffix = attempt.kind ? `(${attempt.kind})` : attempt.reason ? `(${attempt.reason})` : ''
      return `${attempt.provider}=${attempt.outcome}${suffix}`
    })
    .join(', ')
}

/** Zeroed statistics for a provider that was never used. */
function statsOf(runtime, id) {
  const entry = isPlainObject(runtime.stats[id]) ? runtime.stats[id] : {}
  return {
    calls: Number.isFinite(entry.calls) ? entry.calls : 0,
    successes: Number.isFinite(entry.successes) ? entry.successes : 0,
    failures: Number.isFinite(entry.failures) ? entry.failures : 0,
    // Aborted attempts are user intent, not provider failure: recordResult keeps
    // them in their own bucket (#340). Omitting it here made the panel show
    // "1 call, 0 successes, 0 failures" with no way to account for the call.
    aborts: Number.isFinite(entry.aborts) ? entry.aborts : 0,
    lastUsedAt: typeof entry.lastUsedAt === 'string' ? entry.lastUsedAt : null,
    lastOutcome: typeof entry.lastOutcome === 'string' ? entry.lastOutcome : null,
    lastError: typeof entry.lastError === 'string' ? entry.lastError : null,
  }
}

/**
 * Cordis plugin entry.
 *
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {{configPath?: string, runtimePath?: string, statePath?: string, logPath?: string, providerId?: string}} [config]
 */
export function apply(ctx, config = {}) {
  const options = isPlainObject(config) ? config : {}
  const configPath =
    typeof options.configPath === 'string' && options.configPath.length > 0 ? options.configPath : defaultConfigPath()
  const runtimePath =
    typeof options.runtimePath === 'string' && options.runtimePath.length > 0 ? options.runtimePath : defaultRuntimePath()
  const statePath =
    typeof options.statePath === 'string' && options.statePath.length > 0 ? options.statePath : defaultStatePath()
  const logPath = typeof options.logPath === 'string' && options.logPath.length > 0 ? options.logPath : defaultLogPath()
  const providerId =
    typeof options.providerId === 'string' && options.providerId.length > 0 ? options.providerId : SEARCH_PROVIDER_ID

  // Config is hot: an edited providers.json takes effect on the next search.
  let cache = { mtimeMs: -1, size: -1, config: null }

  function loadConfigCached() {
    let stat
    try {
      stat = fs.statSync(configPath)
    } catch {
      // Missing file: let loadConfig produce its actionable CONFIG_MISSING error.
      cache = { mtimeMs: -1, size: -1, config: null }
      return loadConfig(configPath)
    }
    if (cache.config && cache.mtimeMs === stat.mtimeMs && cache.size === stat.size) return cache.config
    const loaded = loadConfig(configPath)
    cache = { mtimeMs: stat.mtimeMs, size: stat.size, config: loaded }
    return loaded
  }

  /** Raw provider rows, including `enabled: false` ones the engine skips. */
  function readRawProviders() {
    try {
      const raw = JSON.parse(fs.readFileSync(configPath, 'utf8'))
      if (!Array.isArray(raw.providers)) return []
      return raw.providers.filter((row) => row && typeof row.id === 'string' && row.id.length > 0 && row.kind)
    } catch {
      return []
    }
  }

  /** #246: 余额探测和搜索共用同一个默认超时;配置读不出来时交给 balance.mjs 的兜底。 */
  function probeTimeoutMs() {
    try {
      return loadConfigCached().defaults.timeoutMs
    } catch {
      return undefined
    }
  }

  function keyOf(provider) {
    try {
      return resolveKey(provider)
    } catch {
      return ''
    }
  }

  function keyPresent(provider) {
    // A basic-auth provider has no key to configure, but it is only USABLE when
    // its username/password envs resolve — reporting "configured" for an empty
    // pair would hide a broken config behind a green badge (#330 review).
    if (!providerNeedsKey(provider)) {
      const auth = provider.auth ?? {}
      const user = typeof auth.usernameEnv === 'string' ? (process.env[auth.usernameEnv] ?? '') : ''
      const pass = typeof auth.passwordEnv === 'string' ? (process.env[auth.passwordEnv] ?? '') : ''
      return user !== '' || pass !== ''
    }
    try {
      resolveKey(provider)
      return true
    } catch {
      return false
    }
  }

  /** Full panel snapshot: ordered providers, balances, cooldowns, local stats. */
  function snapshot() {
    const runtime = readRuntime(runtimePath)
    const cooldowns = readState(statePath).providers ?? {}
    const raw = readRawProviders()
    // #333 review: the panel must still SEE a row whose config says
    // `enabled:false` — otherwise there is no switch to turn it on.
    const ordered = applyRuntime(raw, { ...runtime, disabled: {} }, { keepConfigDisabled: true })
    const now = Date.now()

    return {
      ok: true,
      generatedAt: now,
      order: ordered.map((provider) => provider.id),
      providers: ordered.map((provider, index) => {
        const cooldown = cooldowns[provider.id]
        const active = cooldown !== undefined && typeof cooldown.until === 'number' && cooldown.until > now
        return {
          id: provider.id,
          kind: provider.kind,
          label:
            typeof provider.label === 'string' && provider.label.length > 0 ? provider.label : prettyLabel(provider.id),
          // #333: forced-on outranks the config row's `enabled:false`.
          enabled: runtime.enabled?.[provider.id] === true
            || (runtime.disabled[provider.id] !== true && provider.enabled !== false),
          rank: index + 1,
          keyPresent: keyPresent(provider),
          balance: isPlainObject(runtime.balances[provider.id]) ? runtime.balances[provider.id] : null,
          cooldown: active
            ? {
                active: true,
                until: cooldown.until,
                reason: typeof cooldown.reason === 'string' ? cooldown.reason : 'cooldown',
                message: truncate(cooldown.message ?? '', 300),
              }
            : { active: false, until: 0, reason: '', message: '' },
          stats: statsOf(runtime, provider.id),
        }
      }),
    }
  }

  /** Persist a new priority order and return the fresh snapshot. */
  function reorder(ids) {
    writeRuntimeOrThrow(reorderRuntime(readRuntime(runtimePath), ids), runtimePath)
    appendLog(logPath, `order -> ${Array.isArray(ids) ? ids.join(' > ') : '(invalid payload ignored)'}`)
    return snapshot()
  }

  /** Enable or disable one provider (persisted as a runtime override). */
  function setEnabled(id, enabled) {
    const configRow = readRawProviders().find((provider) => provider.id === id)
    writeRuntimeOrThrow(
      setEnabledRuntime(readRuntime(runtimePath), id, enabled, { configEnabled: configRow?.enabled !== false }),
      runtimePath,
    )
    appendLog(logPath, `provider ${id} -> ${enabled ? 'enabled' : 'disabled'}`)
    return snapshot()
  }

  /** Probe balances for every provider (or the given ids) in parallel.
   * Serialized through a mutex: two concurrent POSTs used to interleave at the
   * probe await and their read-modify-write of runtime.json would drop the
   * other's balance readings (#103 T1.web). */
  const refreshMutex = createMutex()
  // issue-234: only the RMW of runtime.json is serialized, not the whole refresh.
  // Probing is network work that can be slow; holding the mutex across it used to
  // block a concurrent search's stats write behind a slow balance probe.
  function refresh(ids) {
    return doRefresh(ids)
  }

  async function doRefresh(ids) {
    const targets = readRawProviders()
    const only = Array.isArray(ids) && ids.length > 0 ? new Set(ids.filter((id) => typeof id === 'string')) : null
    const selected = only ? targets.filter((provider) => only.has(provider.id)) : targets

    // Probing happens outside the lock: two concurrent refreshes may probe
    // simultaneously, and neither can lose the other's reading (the RMW below
    // re-reads the file inside the lock, the same shape #103 fixed for refresh).
    const readings = await Promise.all(
      selected.map(async (provider) => {
        // 行级 timeoutMs 优先,与搜索的 effectiveTimeout 同序;都没有才用配置默认值(#246)。
        const balance = await probeBalance(provider, {
          key: keyOf(provider),
          now: Date.now(),
          timeoutMs: provider.timeoutMs ?? probeTimeoutMs(),
        })
        return { id: provider.id, balance }
      }),
    )

    return refreshMutex.run(() => {
      let runtime = readRuntime(runtimePath)
      for (const reading of readings) {
        // issue-234: probing outside the lock means two refreshes can finish out
        // of order, and without this guard the SLOWER (older) reading would land
        // last and overwrite the newer one. A reading only wins against an older
        // one for the same provider.
        const current = runtime.balances?.[reading.id]
        const currentAt = Number.isFinite(current?.fetchedAt) ? current.fetchedAt : -1
        const incomingAt = Number.isFinite(reading.balance?.fetchedAt) ? reading.balance.fetchedAt : 0
        if (incomingAt < currentAt) continue
        runtime = setBalance(runtime, reading.id, reading.balance)
      }
      if (!writeRuntime(runtime, runtimePath)) {
        appendLog(logPath, 'WARN runtime.json write failed: balance readings were not persisted')
      }
      if (readings.length > 0) {
        appendLog(logPath, `balances: ${readings.map((reading) => `${reading.id}=${reading.balance.status}`).join(', ')}`)
      }
      return snapshot()
    })
  }

  const searchProvider = {
    id: providerId,

    /**
     * #475: DECLARED availability. The host refuses a configured-but-unavailable
     * provider outright (WEB_PROVIDER_CONFIGURED_UNAVAILABLE) with no fallback, so
     * a real config check here would break install-and-go wiring the moment
     * providers.json is missing. Real usability is decided per search inside
     * search(), which hands the request to the official DeepSeek provider when
     * the own engine cannot serve.
     */
    available() {
      return true
    },

    /**
     * Walk the ordered provider list and return the first non-empty result.
     * @param {{query: string, maxResults?: number}} request
     * @param {AbortSignal} [signal]
     */
    async search(request, signal) {
      // #475: caller mistakes are validated BEFORE anything that could fall
      // back - an empty query is the caller's bug, never a reason to route
      // the request at the official provider.
      const query = typeof request?.query === 'string' ? request.query.trim() : ''
      if (query.length === 0) throw new SearchError('empty search query', 'BAD_QUERY')

      const requested = Number(request?.maxResults)
      let limit
      let engineResult
      try {
        const loaded = loadConfigCached()
        let runtime = readRuntime(runtimePath)
        const providers = applyRuntime(loaded.providers, runtime)
        if (providers.length === 0) {
          throw new SearchError('every provider is disabled in the Web Search Providers panel', 'NO_PROVIDER')
        }

        limit = Number.isFinite(requested) && requested > 0 ? Math.floor(requested) : loaded.defaults.limit

        engineResult = await coreSearch({
          query,
          limit,
          config: { providers, defaults: loaded.defaults },
          statePath,
          signal,
        })
      } catch (error) {
        // Same mutex as the success path: the failure attempt list is also an
        // RMW over runtime.json (issue-230 ticket C).
        await refreshMutex.run(() => {
          let current = readRuntime(runtimePath)
          for (const attempt of error?.attempts ?? []) {
            if (attempt.outcome === 'failed') {
              current = recordResult(current, attempt.provider, 'failed', {
                at: Date.now(),
                message: attempt.message,
              })
            } else if (attempt.outcome === 'empty') {
              current = recordResult(current, attempt.provider, 'empty', { at: Date.now(), message: 'empty result' })
            } else if (attempt.outcome === 'aborted') {
              // T4.web ABORTED 计数: user-intent cancellation is tracked on its
              // own counter, not as a provider failure.
              current = recordResult(current, attempt.provider, 'aborted', { at: Date.now(), message: 'aborted' })
            }
          }
          // Advisory write: a search that just ran must not fail because its
          // statistics could not be persisted (#334 review), the panel would
          // show stats that reset themselves.
          if (!writeRuntime(current, runtimePath)) {
            appendLog(logPath, 'WARN runtime.json write failed: search stats were not persisted')
          }
        })
        appendLog(
          logPath,
          `search "${truncate(query, 80)}" FAILED: ${truncate(error?.message ?? String(error), 300)} attempts: ${formatAttempts(error?.attempts)}`,
        )
        // Cancellation surfaces unchanged, AFTER its attempt is counted (the
        // T4.web contract) and never as a fallback candidate.
        if (error?.code === 'ABORTED' || signal?.aborted === true) throw error
        // #475: the own engine cannot serve (missing/unusable providers.json,
        // every provider disabled or cooling down). Hand the search to the
        // host's default DeepSeek provider; when even that cannot serve, the
        // original engine error wins.
        const fallback = await this.searchViaOfficial(request, query, signal)
        if (fallback !== undefined) return fallback
        throw error
      }

      const result = engineResult
      // issue-230 ticket C: the stats read-modify-write shares the refresh
      // mutex — a search landing between a panel refresh's RMW used to drop
      // one side's writes (the same #103 T1.web shape, on the search path).
      await refreshMutex.run(() => {
        let current = readRuntime(runtimePath)
        for (const attempt of result.attempts) {
          if (attempt.outcome === 'ok') current = recordResult(current, attempt.provider, 'ok', { at: Date.now() })
          else if (attempt.outcome === 'failed') {
            current = recordResult(current, attempt.provider, 'failed', { at: Date.now(), message: attempt.message })
          } else if (attempt.outcome === 'empty') {
            current = recordResult(current, attempt.provider, 'empty', { at: Date.now(), message: 'empty result' })
          }
        }
        // Advisory write: a search that just ran must not fail because its
        // statistics could not be persisted (#334 review).
        if (!writeRuntime(current, runtimePath)) {
          appendLog(logPath, 'WARN runtime.json write failed: search stats were not persisted')
        }
      })
      // #245: truncated 只说明「提供方填满了请求上限」;请求被夹紧是另一件事,
      // 面板看不到,只有这里能留痕。
      const clampNote = Number.isFinite(result.limit) && Number.isFinite(limit) && result.limit < limit
        ? `, limit clamped ${limit} -> ${result.limit}`
        : ''
      appendLog(
        logPath,
        `search "${truncate(query, 80)}" -> ${result.provider} (${result.sources.length} sources${result.truncated ? ', truncated' : ''}${clampNote}) attempts: ${formatAttempts(result.attempts)}`,
      )

      return {
        sources: result.sources.map((source) => ({
          url: source.url,
          ...(source.title ? { title: source.title } : {}),
          ...(source.snippet ? { snippet: source.snippet } : {}),
          ...(source.publishedAt ? { publishedAt: source.publishedAt } : {}),
        })),
        truncated: result.truncated === true,
      }
    },

    /**
     * #475: hand one search to the host's default DeepSeek search provider,
     * mirroring dsh-web's route preference: deepseek-official (Messages
     * search) first for the deepseek-official/deepseek-account model routes,
     * deepseek-search-api first otherwise. Returns undefined when no official
     * provider can serve, so the original engine error wins.
     * @param {{maxResults?: number, llmProvider?: string}} request
     * @param {string} query
     * @param {AbortSignal} [signal]
     */
    async searchViaOfficial(request, query, signal) {
      const deepseekRoute =
        request?.llmProvider === 'deepseek-official' || request?.llmProvider === 'deepseek-account'
      const candidates = deepseekRoute
        ? ['deepseek-official', 'deepseek-search-api']
        : ['deepseek-search-api', 'deepseek-official']
      for (const id of candidates) {
        const official = ctx.web.searchProviders?.get?.(id)
        if (!official || typeof official.available !== 'function' || official.available() !== true) continue
        try {
          // Review (#475 axis-2): forward the ORIGINAL request object so any
          // future field the host adds rides along; the explicit fields below
          // document what is actually consumed today.
          const result = await official.search(request, signal)
          const sources = Array.isArray(result?.sources) ? result.sources : []
          if (sources.length === 0) continue
          appendLog(logPath, `search "${truncate(query, 80)}" -> ${id} (official fallback after own-engine failure)`)
          return {
            sources: sources.map((source) => ({
              url: source.url,
              ...(source.title ? { title: source.title } : {}),
              ...(source.snippet ? { snippet: source.snippet } : {}),
              ...(source.publishedAt ? { publishedAt: source.publishedAt } : {}),
            })),
            truncated: result.truncated === true,
            provider: id,
            fallback: true,
          }
        } catch (error) {
          // Review (#475 axis-2): the courtesy path must not swallow a user
          // cancellation - rethrow ABORTED so it propagates immediately.
          if (error?.code === 'ABORTED' || signal?.aborted === true) throw error
          appendLog(
            logPath,
            `official fallback via ${id} failed: ${truncate(String(error?.message ?? error), 200)}`,
          )
          // Otherwise try the next candidate, then fall back to the original
          // engine error.
        }
      }
      return undefined
    },
  }

  // T4.web resetStats: read-modify-write the CURRENT runtime, serialized
  // through the refresh mutex — same runtime.json contention surface as the
  // balance probe (#103 T1.web taught this the hard way).
  const resetStatsFn = (id) => refreshMutex.run(() => {
    const next = resetStats(readRuntime(runtimePath), id)
    writeRuntimeOrThrow(next, runtimePath)
    return next
  })
  // issue-232: clearing a cooldown is a state-file write like resetStats, so it
  // rides the same mutex — otherwise a concurrent refresh could resurrect the
  // cooldown entry it just read.
  const clearCooldownFn = (id) => refreshMutex.run(() => clearCooldown(statePath, id))
  const apiHandler = createApiHandler({ snapshot, reorder, refresh, setEnabled, resetStats: resetStatsFn, clearCooldown: clearCooldownFn })

  ctx.effect(() => ctx.web.registerSearchProvider(searchProvider))
  ctx.effect(() => ctx.webServer.register({ kind: 'prefix', path: API_BASE, handler: apiHandler }))

  appendLog(logPath, `registered search provider "${providerId}" (config: ${configPath})`)
}
