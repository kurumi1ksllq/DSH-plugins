// Host plugin contract for the websearch-failover DSH bundle.
// Boots the real index.js against a stub Cordis context and a stubbed
// HTTP layer, so the search provider and the sidebar API are exercised end to end
// without touching the live DSH runtime.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { makeProbeBundle } from './probe-bundle.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(here, '..')

let pass = 0
async function ok(name, fn) {
  await fn()
  pass += 1
  console.log(`PASS ${name}`)
}

/** Generated bundle lib: index.js imports ./lib/*.mjs, so mirror the
 *  sources into a probe directory outside the checkout. Writing them into
 *  lib/ here would repair the artifact under test and hide a stale build. */
const probe = makeProbeBundle(repoRoot)

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wsf-plugin-'))
// #182: node --test runs each file in its own process. The gate now covers
// this file, so without an exit hook it leaks one temp directory per run.
process.on('exit', () => fs.rmSync(tempRoot, { recursive: true, force: true }))
const configPath = path.join(tempRoot, 'providers.json')
const runtimePath = path.join(tempRoot, 'runtime.json')
const statePath = path.join(tempRoot, 'state.json')
const logPath = path.join(tempRoot, 'plugin.log')

fs.writeFileSync(
  configPath,
  JSON.stringify({
    defaults: { limit: 4, timeoutMs: 5000, cooldown: { quota: 60, auth: 60, error: 20 } },
    providers: [
      { id: 'tavily', kind: 'tavily', apiKey: 'k-tavily' },
      { id: 'exa', kind: 'exa', apiKey: 'k-exa' },
    ],
  }),
  'utf8',
)

/** Stub Cordis context: records the provider, the HTTP routes, and effects. */
function makeCtx() {
  const providers = []
  const routes = []
  const log = []
  const ctx = {
    web: {
      registerSearchProvider(provider) {
        providers.push(provider)
        return () => {}
      },
    },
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
    logger: {
      info: (...args) => log.push(['info', ...args]),
      warn: (...args) => log.push(['warn', ...args]),
      error: (...args) => log.push(['error', ...args]),
    },
  }
  return { ctx, providers, routes, log }
}

/** Record every provider HTTP call and answer with a fixed payload per host. */
const calls = []
globalThis.fetch = async (url, init = {}) => {
  const target = String(url)
  calls.push({ url: target, init })
  if (target.includes('api.tavily.com')) {
    return new Response(JSON.stringify({ results: [{ title: 'T', url: 'https://t.example/1', content: 'tavily hit' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }
  if (target.includes('api.exa.ai')) {
    return new Response(JSON.stringify({ results: [{ title: 'E', url: 'https://e.example/1', text: 'exa hit' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }
  return new Response(JSON.stringify({ error: 'unexpected host' }), { status: 500 })
}

async function loadPlugin(cacheBust) {
  return import(`${probe.url}?v=${cacheBust}`)
}

const plugin = await loadPlugin('a')

await ok('plugin declares its Cordis dependencies', async () => {
  assert.ok(Array.isArray(plugin.inject), 'inject must be an array')
  assert.ok(plugin.inject.includes('web'), 'plugin must inject the web seam')
  assert.ok(plugin.inject.includes('webServer'), 'plugin must inject the web server')
  assert.equal(typeof plugin.apply, 'function')
  assert.equal(plugin.SEARCH_PROVIDER_ID, 'websearch-failover')
})

const boot = makeCtx()
await ok('apply registers one search provider and the API routes', async () => {
  await plugin.apply(boot.ctx, { configPath, runtimePath, statePath, logPath })
  assert.equal(boot.providers.length, 1, 'exactly one search provider')
  assert.equal(boot.providers[0].id, 'websearch-failover')
  assert.equal(typeof boot.providers[0].available, 'function')
  assert.equal(typeof boot.providers[0].search, 'function')
  assert.ok(boot.routes.length >= 1, 'at least one HTTP route')
  const route = boot.routes[0]
  assert.equal(route.path, plugin.API_BASE)
  assert.equal(route.kind, 'prefix')
})

const provider = boot.providers[0]

await ok('available() is synchronous and true with a valid config', async () => {
  const value = provider.available()
  assert.equal(typeof value, 'boolean')
  assert.equal(value, true)
})

await ok('search() calls the top provider, returns sources, and records stats', async () => {
  calls.length = 0
  // #245/#255 review: 提供方回得比要的少,就不是「seam 丢了结果」——truncated 只描述
  // 我们自己夹紧到 50 的那一下,否则每次默认 limit=4 的搜索都会让模型去「再细化查询」。
  const result = await provider.search({ query: 'deepseek harness', maxResults: 4 })
  assert.equal(result.sources.length, 1)
  assert.equal(result.sources[0].url, 'https://t.example/1')
  assert.equal(result.truncated, false)
  assert.ok(calls[0].url.includes('api.tavily.com'), 'tavily is first in config order')
  const runtime = JSON.parse(fs.readFileSync(runtimePath, 'utf8'))
  assert.equal(runtime.stats.tavily.calls, 1)
  assert.equal(runtime.stats.tavily.successes, 1)
  assert.equal(runtime.stats.exa, undefined, 'untouched providers record nothing')
})

await ok('an empty result from the top provider is counted before the next one wins', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (url, init = {}) => {
    if (String(url).includes('api.tavily.com')) {
      return new Response(JSON.stringify({ results: [] }), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    return originalFetch(url, init)
  }
  try {
    const result = await provider.search({ query: 'empty first', maxResults: 3 })
    assert.equal(result.sources[0].url, 'https://e.example/1', 'falls through to exa')
  } finally {
    globalThis.fetch = originalFetch
  }
  const runtime = JSON.parse(fs.readFileSync(runtimePath, 'utf8'))
  assert.equal(runtime.stats.tavily.lastOutcome, 'empty', 'the empty attempt is recorded')
  assert.equal(runtime.stats.tavily.calls, 2, 'first success + this empty attempt')
  assert.equal(runtime.stats.exa.successes, 1)
})

await ok('the API reorders providers and the next search honours it', async () => {
  const route = boot.routes[0]
  const res = makeRes()
  await route.handler(
    makeReq({ method: 'POST', url: `${plugin.API_BASE}/order`, body: { order: ['exa', 'tavily'] } }),
    res,
  )
  assert.equal(res.statusCode, 200)
  const payload = JSON.parse(res.body)
  assert.deepEqual(payload.providers.map((p) => p.id), ['exa', 'tavily'])
  assert.equal(payload.providers[0].rank, 1)

  calls.length = 0
  const result = await provider.search({ query: 'again', maxResults: 2 })
  assert.ok(calls[0].url.includes('api.exa.ai'), 'exa now leads the attempt order')
  assert.equal(result.sources[0].url, 'https://e.example/1')
})

await ok('the API disables a provider and the next search skips it', async () => {
  const route = boot.routes[0]
  const res = makeRes()
  await route.handler(
    makeReq({ method: 'POST', url: `${plugin.API_BASE}/enable`, body: { id: 'exa', enabled: false } }),
    res,
  )
  assert.equal(res.statusCode, 200)
  calls.length = 0
  const result = await provider.search({ query: 'without exa', maxResults: 2 })
  assert.ok(calls[0].url.includes('api.tavily.com'))
  assert.equal(result.sources.length, 1)
})

await ok('GET /state reports rank, key presence, balance slot and cooldown slot', async () => {
  const route = boot.routes[0]
  const res = makeRes()
  await route.handler(makeReq({ method: 'GET', url: `${plugin.API_BASE}/state` }), res)
  assert.equal(res.statusCode, 200)
  const payload = JSON.parse(res.body)
  assert.equal(payload.ok, true)
  const tavily = payload.providers.find((p) => p.id === 'tavily')
  assert.equal(tavily.keyPresent, true)
  assert.equal(tavily.enabled, true)
  assert.equal(typeof tavily.rank, 'number')
  assert.equal(tavily.balance, null, 'balances stay null until refreshed')
  assert.equal(tavily.cooldown.active, false)
  assert.equal(tavily.stats.calls >= 1, true)
  const exa = payload.providers.find((p) => p.id === 'exa')
  assert.equal(exa.enabled, false)
})

await ok('a failing provider cools down and the panel shows the cooldown', async () => {
  fs.writeFileSync(
    configPath,
    JSON.stringify({
      defaults: { limit: 4, timeoutMs: 5000, cooldown: { quota: 60, auth: 60, error: 20 } },
      providers: [
        { id: 'tavily', kind: 'tavily', apiKey: 'k-tavily' },
        { id: 'exa', kind: 'exa', apiKey: 'k-exa' },
      ],
    }),
    'utf8',
  )
  // Re-enable exa and make exa the top provider with a hard 402.
  const route = boot.routes[0]
  await route.handler(makeReq({ method: 'POST', url: `${plugin.API_BASE}/enable`, body: { id: 'exa', enabled: true } }), makeRes())
  await route.handler(makeReq({ method: 'POST', url: `${plugin.API_BASE}/order`, body: { order: ['exa', 'tavily'] } }), makeRes())

  const originalFetch = globalThis.fetch
  globalThis.fetch = async (url, init = {}) => {
    if (String(url).includes('api.exa.ai')) {
      return new Response(JSON.stringify({ error: 'Insufficient credit in account' }), { status: 402 })
    }
    return originalFetch(url, init)
  }
  try {
    const result = await provider.search({ query: 'quota test', maxResults: 2 })
    assert.equal(result.sources[0].url, 'https://t.example/1', 'falls through to tavily')
  } finally {
    globalThis.fetch = originalFetch
  }

  const res = makeRes()
  await route.handler(makeReq({ method: 'GET', url: `${plugin.API_BASE}/state` }), res)
  const payload = JSON.parse(res.body)
  const exa = payload.providers.find((p) => p.id === 'exa')
  assert.equal(exa.cooldown.active, true)
  assert.ok(exa.cooldown.until > Date.now(), 'cooldown expiry is in the future')
  assert.match(String(exa.cooldown.reason), /quota/)
})

await ok('POST /refresh records a balance for a provider with a balance API', async () => {
  fs.writeFileSync(
    configPath,
    JSON.stringify({
      defaults: { limit: 4, timeoutMs: 5000 },
      providers: [
        { id: 'firecrawl', kind: 'firecrawl', apiKey: 'k-fc' },
        { id: 'exa', kind: 'exa', apiKey: 'k-exa' },
      ],
    }),
    'utf8',
  )
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (url) => {
    const target = String(url)
    if (target.includes('api.firecrawl.dev') && target.includes('credit-usage')) {
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            remainingCredits: 900,
            planCredits: 1000,
            billingPeriodStart: '2026-10-17T03:43:17.842Z',
            billingPeriodEnd: '2026-11-17T03:43:17.842Z',
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    }
    if (target.includes('api.exa.ai')) {
      return new Response(JSON.stringify({ results: [] }), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } })
  }
  try {
    const route = boot.routes[0]
    const res = makeRes()
    await route.handler(
      makeReq({ method: 'POST', url: `${plugin.API_BASE}/refresh`, body: { ids: ['firecrawl'] } }),
      res,
    )
    assert.equal(res.statusCode, 200)
    const payload = JSON.parse(res.body)
    const firecrawl = payload.providers.find((p) => p.id === 'firecrawl')
    assert.equal(firecrawl.balance.status, 'ok')
    assert.equal(firecrawl.balance.remaining, 900)
    assert.equal(firecrawl.balance.ratio, 0.9)
    assert.equal(firecrawl.balance.resetKind, 'period-end')
    assert.equal(firecrawl.balance.resetsAt, Date.parse('2026-11-17T03:43:17.842Z'))
    const exa = payload.providers.find((p) => p.id === 'exa')
    assert.equal(exa.balance, null, 'ids limit the refresh')
  } finally {
    globalThis.fetch = originalFetch
  }
})

await ok('a missing config keeps declared availability; without an official provider to fall back to, the engine error still surfaces (#475)', async () => {
  const plugin2 = await loadPlugin('b')
  const second = makeCtx()
  await plugin2.apply(second.ctx, {
    configPath: path.join(tempRoot, 'missing.json'),
    runtimePath: path.join(tempRoot, 'runtime2.json'),
    statePath: path.join(tempRoot, 'state2.json'),
    logPath: path.join(tempRoot, 'plugin2.log'),
  })
  assert.equal(second.providers[0].available(), true, 'availability is declared (#475); usability is decided per search')
  await assert.rejects(() => second.providers[0].search({ query: 'x', maxResults: 1 }), /config|providers/i)
})

await ok('every search writes one line to the plugin log', async () => {
  const text = fs.readFileSync(logPath, 'utf8')
  assert.match(text, /search/)
  assert.match(text, /tavily|exa|firecrawl/)
})

// ---------------------------------------------------------------- helpers

function makeReq({ method = 'GET', url, headers = {}, body } = {}) {
  const payload = body === undefined ? [] : [Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))]
  return {
    method,
    url,
    headers,
    async *[Symbol.asyncIterator]() {
      for (const chunk of payload) yield chunk
    },
  }
}

function makeRes() {
  return {
    statusCode: 0,
    headers: {},
    chunks: [],
    writeHead(code, headers) {
      this.statusCode = code
      Object.assign(this.headers, headers ?? {})
      return this
    },
    end(chunk) {
      if (chunk !== undefined) this.chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)))
      return this
    },
    get body() {
      return Buffer.concat(this.chunks).toString('utf8')
    },
  }
}

probe.cleanup()
console.log(`\n${pass} PASS — host plugin contract holds`)


await ok('concurrent search rounds do not drop each other runtime stats writes (issue-230)', async () => {
  calls.length = 0
  // 前面的用例改写过 config(firecrawl/exa)并给它们写了冷却;恢复已知配置并清掉全部冷却,
  // 否则并发 search 全部 skipped/failed,测不到 stats 写入。
  fs.writeFileSync(configPath, JSON.stringify({
    defaults: { limit: 4, timeoutMs: 5000, cooldown: { quota: 60, auth: 60, error: 20 } },
    providers: [{ id: 'tavily', kind: 'tavily', apiKey: 'k-tavily' }],
  }), 'utf8')
  fs.writeFileSync(statePath, JSON.stringify({ providers: {} }), 'utf8')
  // 基线:前面的用例已经写入过 stats,断言增量而不是绝对值。
  const baseline = JSON.parse(fs.readFileSync(runtimePath, 'utf8')).stats.tavily?.calls ?? 0
  // 6 个并发 search:每个都 read-modify-write runtime.json。写路径串行化后
  // 6 次调用必须全部计入;裸 RMW 会互相覆盖,统计会少于基线+6。
  const rounds = []
  for (let i = 0; i < 6; i += 1) {
    rounds.push(provider.search({ query: 'race ' + i, maxResults: 4 }).then(() => null, (error) => error))
  }
  const outcomes = await Promise.all(rounds)
  const failed = outcomes.filter((e) => e !== null)
  assert.deepEqual(failed, [], 'all concurrent searches must succeed: ' + failed.map((e) => e?.code ?? String(e)).join(' | '))
  const runtime = JSON.parse(fs.readFileSync(runtimePath, 'utf8'))
  assert.equal(runtime.stats.tavily.calls, baseline + 6, 'lost stats writes: ' + (runtime.stats.tavily.calls - baseline) + '/6')
})

await ok('search and refresh interleave keeps both sides runtime writes (issue-230)', async () => {
  calls.length = 0
  // 恢复已知配置(firecrawl 带 balance API)并清冷却,让 refresh 有东西可写。
  fs.writeFileSync(configPath, JSON.stringify({
    defaults: { limit: 4, timeoutMs: 5000, cooldown: { quota: 60, auth: 60, error: 20 } },
    providers: [{ id: 'firecrawl', kind: 'firecrawl', apiKey: 'k-fc' }],
  }), 'utf8')
  fs.writeFileSync(statePath, JSON.stringify({ providers: {} }), 'utf8')
  const route = boot.routes[0]
  const baselineStats = JSON.parse(fs.readFileSync(runtimePath, 'utf8')).stats.firecrawl?.calls ?? 0
  // 3 轮交错:每轮 search(写 stats)+ refresh(写 balance)并发。
  const searchStub = globalThis.fetch
  for (let round = 0; round < 3; round += 1) {
    // firecrawl 对 search 查询返回 500 会被记 error 冷却,下一轮就 skipped 而不计 calls——
    // 每轮开始清掉冷却,保证 3 轮都真正产生 stats 写入。
    fs.writeFileSync(statePath, JSON.stringify({ providers: {} }), 'utf8')
    const pair = [
      provider.search({ query: 'interleave ' + round, maxResults: 4 }).then(() => null, (error) => error),
      route.handler(makeReq({ method: 'POST', url: plugin.API_BASE + '/refresh', body: {} }), makeRes()).then(() => null, (error) => error),
    ]
    await Promise.all(pair)
  }
  const runtime = JSON.parse(fs.readFileSync(runtimePath, 'utf8'))
  // search 写入保留:firecrawl 对 search 查询 500 → failed 计数,但 calls 必须全记到。
  assert.equal(runtime.stats.firecrawl.calls, baselineStats + 3, 'search stats lost against refresh: ' + (runtime.stats.firecrawl.calls - baselineStats) + '/3')
  // refresh 写入保留:balance 槽存在(search 的整份过期写回会把它抹掉)。
  assert.ok(runtime.balances.firecrawl !== undefined, 'refresh balance lost against search writes')
})

await ok('a slow balance probe does not block a concurrent search (issue-234)', async () => {
  calls.length = 0
  // firecrawl 带 balance API:refresh 会去探 credit-usage。
  fs.writeFileSync(configPath, JSON.stringify({
    defaults: { limit: 4, timeoutMs: 5000, cooldown: { quota: 60, auth: 60, error: 20 } },
    providers: [{ id: 'firecrawl', kind: 'firecrawl', apiKey: 'k-fc' }],
  }), 'utf8')
  // A cooldown left by an earlier test would make this search "skipped" instead
  // of "failed", and a skipped attempt records no stats — clear it.
  fs.writeFileSync(statePath, JSON.stringify({ providers: {} }), 'utf8')

  const originalFetch = globalThis.fetch
  // 余额探测端点故意慢(1000ms);搜索端点立即返回 500(让搜索快速失败、走 RMW 写路径)。
  globalThis.fetch = async (url, init = {}) => {
    const target = String(url)
    if (target.includes('credit-usage')) {
      await new Promise((resolve) => setTimeout(resolve, 1000))
      return new Response(JSON.stringify({ data: { remainingCredits: 100, planCredits: 1000 } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    return new Response(JSON.stringify({ error: 'unexpected host' }), { status: 500 })
  }
  const route = boot.routes[0]
  try {
    const searchStarted = Date.now()
    const searchCall = provider.search({ query: 'slow probe test', maxResults: 4 }).then(() => null, (error) => error)
    // refresh 并发启动,但只测搜索自己的完成时间:搜索不该被慢探测挡住。
    const refreshCall = route.handler(
      makeReq({ method: 'POST', url: `${plugin.API_BASE}/refresh`, body: {} }),
      makeRes(),
    )
    const searchOutcome = await searchCall
    const elapsed = Date.now() - searchStarted
    // Fixed implementation needs tens of ms; the broken one needs the full
    // 1000ms probe. 500 leaves a 2x margin on the good side and only 2x on the
    // bad side, so a loaded CI box cannot flip the verdict either way.
    assert.ok(elapsed < 500, `search was blocked behind the slow probe: waited ${elapsed}ms`)
    // A fast failure (e.g. an early throw) would also finish quickly — assert the
    // search really did reach its stats write, or this test could pass green
    // without exercising the mutex at all.
    const afterSearch = JSON.parse(fs.readFileSync(runtimePath, 'utf8'))
    assert.ok((afterSearch.stats.firecrawl?.calls ?? 0) >= 1, 'the concurrent search must have recorded its attempt')
    assert.ok(searchOutcome !== null, 'the search was expected to fail (500 from the stub) and record it')
    await refreshCall
  } finally {
    globalThis.fetch = originalFetch
  }
})


await ok('a slower refresh cannot overwrite a newer reading for the same provider (issue-234)', async () => {
  calls.length = 0
  fs.writeFileSync(configPath, JSON.stringify({
    defaults: { limit: 4, timeoutMs: 5000, cooldown: { quota: 60, auth: 60, error: 20 } },
    providers: [{ id: 'firecrawl', kind: 'firecrawl', apiKey: 'k-fc' }],
  }), 'utf8')
  fs.writeFileSync(statePath, JSON.stringify({ providers: {} }), 'utf8')
  const route = boot.routes[0]
  const originalFetch = globalThis.fetch
  let probeCount = 0
  // First probe (older) is slow and reports 100 credits; the second (newer) is
  // fast and reports 999. The older one finishes LAST — without the newest-wins
  // guard it lands last and the panel shows the stale 100.
  globalThis.fetch = async (url) => {
    const target = String(url)
    if (target.includes('credit-usage')) {
      probeCount += 1
      const mine = probeCount
      if (mine === 1) await new Promise((resolve) => setTimeout(resolve, 400))
      return new Response(JSON.stringify({
        data: { remainingCredits: mine === 1 ? 100 : 999, planCredits: 1000 },
      }), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } })
  }
  try {
    const first = route.handler(makeReq({ method: 'POST', url: plugin.API_BASE + '/refresh', body: { ids: ['firecrawl'] } }), makeRes())
    await new Promise((resolve) => setTimeout(resolve, 50))
    const second = route.handler(makeReq({ method: 'POST', url: plugin.API_BASE + '/refresh', body: { ids: ['firecrawl'] } }), makeRes())
    await Promise.all([first, second])
    const runtime = JSON.parse(fs.readFileSync(runtimePath, 'utf8'))
    assert.equal(runtime.balances.firecrawl.remaining, 999,
      'the newer reading must survive; got ' + runtime.balances.firecrawl.remaining)
  } finally {
    globalThis.fetch = originalFetch
  }
})

await ok('requested 100 / provider returns 62 rows -> sources=50 and truncated=true (#245)', async () => {
  calls.length = 0
  fs.writeFileSync(configPath, JSON.stringify({
    defaults: { limit: 4, timeoutMs: 5000, cooldown: { quota: 60, auth: 60, error: 20 } },
    providers: [{ id: 'tavily', kind: 'tavily', apiKey: 'k-tavily' }],
  }), 'utf8')
  fs.writeFileSync(statePath, JSON.stringify({ providers: {} }), 'utf8')
  const originalFetch = globalThis.fetch
  let round = 0
  // 第 1 次回 62 行(超过 50 的上限),第 2 次回 3 行(没填满)。
  globalThis.fetch = async () => {
    round += 1
    const rows = round === 1 ? 62 : 3
    const results = Array.from({ length: rows }, (_, index) => ({ title: 'T' + index, url: 'https://t.example/' + index, content: 'x' }))
    return new Response(JSON.stringify({ results }), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  try {
    const wide = await provider.search({ query: 'wide', maxResults: 100 })
    assert.equal(wide.sources.length, 50, 'core clamps the request to 50')
    assert.equal(wide.truncated, true, '62 rows for a clamped 50-row request means the seam dropped some')
    const narrow = await provider.search({ query: 'narrow', maxResults: 100 })
    assert.equal(narrow.sources.length, 3)
    assert.equal(narrow.truncated, false, 'a provider that returned fewer rows is not truncated')
  } finally {
    globalThis.fetch = originalFetch
  }
  // 夹紧这件事面板看不到,只能落在诊断日志里。
  assert.match(fs.readFileSync(logPath, 'utf8'), /limit clamped 100 -> 50/)
})

await ok('a per-row timeoutMs wins over defaults for the probe, as it does for search (#246 review)', async () => {
  // 搜索侧的上限顺序是 caller -> provider.timeoutMs -> defaults.timeoutMs;探测只读默认值
  // 时,一个把 20s 写在行里的慢家会在 15s 就被余额探测判超时——#246 的不对称只是从 8s 变 15s。
  fs.writeFileSync(configPath, JSON.stringify({
    defaults: { limit: 4, timeoutMs: 60, cooldown: { quota: 60, auth: 60, error: 20 } },
    providers: [{ id: 'firecrawl', kind: 'firecrawl', apiKey: 'k-fc', timeoutMs: 400 }],
  }), 'utf8')
  const originalFetch = globalThis.fetch
  globalThis.fetch = (url, init = {}) => new Promise((resolve, reject) => {
    const signal = init.signal
    if (signal?.aborted === true) reject(signal.reason)
    else signal?.addEventListener('abort', () => reject(signal.reason), { once: true })
  })
  try {
    const started = Date.now()
    const res = makeRes()
    await boot.routes[0].handler(makeReq({ method: 'POST', url: plugin.API_BASE + '/refresh', body: { ids: ['firecrawl'] } }), res)
    const elapsed = Date.now() - started
    const balance = JSON.parse(res.body).providers.find((p) => p.id === 'firecrawl').balance
    assert.equal(balance.status, 'timeout')
    assert.match(String(balance.detail), /400ms/, 'the row timeout is the one that applied; got ' + balance.detail)
    assert.ok(elapsed >= 350, 'the probe must not have used defaults.timeoutMs (60ms), waited ' + elapsed + 'ms')
  } finally {
    globalThis.fetch = originalFetch
  }
})

await ok('a balance probe honours defaults.timeoutMs and reports its own timeout state (#246)', async () => {
  // 上限压到 60ms(与搜索同源),余额端点永不返回。
  fs.writeFileSync(configPath, JSON.stringify({
    defaults: { limit: 4, timeoutMs: 60, cooldown: { quota: 60, auth: 60, error: 20 } },
    providers: [{ id: 'firecrawl', kind: 'firecrawl', apiKey: 'k-fc' }],
  }), 'utf8')
  const originalFetch = globalThis.fetch
  // 真 fetch 在 abort 时 reject;stub 照做,否则探测永远挂着,上限根本测不到。
  globalThis.fetch = (url, init = {}) => new Promise((resolve, reject) => {
    const signal = init.signal
    if (signal?.aborted === true) reject(signal.reason)
    else signal?.addEventListener('abort', () => reject(signal.reason), { once: true })
  })
  try {
    const started = Date.now()
    const res = makeRes()
    await boot.routes[0].handler(makeReq({ method: 'POST', url: plugin.API_BASE + '/refresh', body: { ids: ['firecrawl'] } }), res)
    const elapsed = Date.now() - started
    assert.equal(res.statusCode, 200)
    const balance = JSON.parse(res.body).providers.find((p) => p.id === 'firecrawl').balance
    assert.equal(balance.status, 'timeout', 'a probe timeout is its own state, not a generic error')
    assert.match(String(balance.detail), /timeout/i, 'the payload must carry the reason')
    assert.ok(elapsed < 2000, 'the probe must use defaults.timeoutMs (60ms), waited ' + elapsed + 'ms')
  } finally {
    globalThis.fetch = originalFetch
  }
})

/** 让第一家(tavily)以给定状态/正文失败,返回它在 GET /state 里的冷却槽。 */
async function cooldownAfterFirstProviderFails(status, body) {
  fs.writeFileSync(configPath, JSON.stringify({
    defaults: { limit: 4, timeoutMs: 5000, cooldown: { quota: 60, auth: 60, error: 20 } },
    providers: [
      { id: 'tavily', kind: 'tavily', apiKey: 'k-tavily' },
      { id: 'exa', kind: 'exa', apiKey: 'k-exa' },
    ],
  }), 'utf8')
  fs.writeFileSync(statePath, JSON.stringify({ providers: {} }), 'utf8')
  const route = boot.routes[0]
  await route.handler(makeReq({ method: 'POST', url: plugin.API_BASE + '/order', body: { order: ['tavily', 'exa'] } }), makeRes())
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (url, init = {}) => {
    if (String(url).includes('api.tavily.com')) return new Response(body, { status, headers: { 'content-type': 'application/json' } })
    return originalFetch(url, init)
  }
  try {
    const result = await provider.search({ query: 'classification ' + status, maxResults: 2 })
    assert.equal(result.sources[0].url, 'https://e.example/1', 'status ' + status + ' must fall through to the next provider')
  } finally {
    globalThis.fetch = originalFetch
  }
  const res = makeRes()
  await route.handler(makeReq({ method: 'GET', url: plugin.API_BASE + '/state' }), res)
  return JSON.parse(res.body).providers.find((p) => p.id === 'tavily').cooldown
}

await ok('400 whose body says "exceeded" is a bad_request, not a 1800s quota cooldown (#247)', async () => {
  const cooldown = await cooldownAfterFirstProviderFails(400, JSON.stringify({ error: 'request size exceeded 4096 bytes' }))
  assert.equal(cooldown.active, false, 'a 400 never writes a cooldown')
})

await ok('400 whose body mentions the API key is a bad_request, not a 86400s auth cooldown (#247)', async () => {
  const cooldown = await cooldownAfterFirstProviderFails(400, JSON.stringify({ error: 'api key must be sent in the Authorization header' }))
  assert.equal(cooldown.active, false, 'body keywords must not upgrade a 400 to auth')
})

await ok('422 whose body says "exceeded" is a bad_request, not a quota cooldown (#247)', async () => {
  const cooldown = await cooldownAfterFirstProviderFails(422, JSON.stringify({ error: 'query exceeded the allowed length' }))
  assert.equal(cooldown.active, false)
})

await ok('408 stays a retryable error, not a bad_request (#247 review)', async () => {
  // 408/425 是「这次慢」,下次可能就好了;当成 bad_request 意味着永不冷却、每次都撞。
  const cooldown = await cooldownAfterFirstProviderFails(408, '')
  assert.equal(cooldown.active, true)
  assert.match(String(cooldown.reason), /error/)
})

await ok('429 and 401 keep their cooldowns (#247 regression)', async () => {
  const quota = await cooldownAfterFirstProviderFails(429, JSON.stringify({ error: 'rate limited' }))
  assert.equal(quota.active, true)
  assert.match(String(quota.reason), /quota/)
  const auth = await cooldownAfterFirstProviderFails(401, JSON.stringify({ error: 'unauthorized' }))
  assert.equal(auth.active, true)
  assert.match(String(auth.reason), /auth/)
})

probe.cleanup()
console.log(`
${pass} PASS — host plugin contract holds`)
