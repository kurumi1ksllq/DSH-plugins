// #358: every model-facing governor message follows copyLocale — the conclusion
// anchor, G1 soft-stop notice and hard-reject reason included.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

process.env.DSH_STALL_GOVERNOR_SETTINGS_PATH = join(tmpdir(), `gov-358-${process.pid}-${Date.now()}.json`)
const { apply } = await import('../lib/governor.js')
const { renderAnchor } = await import('../lib/governor-anchor.mjs')
const { applyRuntimeSettings } = await import('../lib/governor-settings.mjs')
const { copy } = await import('../lib/governor-copy.mjs')
const { CONFIG } = await import('../lib/governor-core.mjs')

function createCtx() {
  const handlers = new Map()
  const restoreWarn = console.warn
  console.warn = () => {}
  return {
    restore() { console.warn = restoreWarn },
    on(name, fn) {
      const list = handlers.get(name) ?? []
      list.push(fn)
      handlers.set(name, list)
    },
    async emit(name, ...args) {
      const list = handlers.get(name) ?? []
      let index = 0
      const next = async () => {
        index += 1
        return index >= list.length ? undefined : list[index](...args, next)
      }
      return list.length ? list[0](...args, next) : undefined
    },
    provide() {},
  }
}

async function twoHits(locale) {
  process.env.DSH_STALL_GOVERNOR_MODE = 'g1g2'
  process.env.DSH_STALL_GOVERNOR_G1C_MAX = '3'
  const ctx = createCtx()
  // The assembly step applies declarative settings, so pass the locale here
  // rather than publishing it before apply() (which would reset it).
  apply(ctx, { copyLocale: locale })
  const session = { id: `locale-${locale}` }
  const soft = await ctx.emit('agent/pre-step', { turn: 1, step: 4, agent: { session } })
  const hard = await ctx.emit('agent/pre-step', { turn: 1, step: 5, agent: { session } })
  ctx.restore()
  return { soft, hard }
}

test('the conclusion anchor uses the selected locale', () => {
  assert.match(renderAnchor(['已经读完文件'], true, 'zh'), /^结论锚点/)
  assert.match(renderAnchor(['finished reading'], true, 'en'), /^COT anchor/)
  assert.match(renderAnchor(['已经读完文件'], false, 'zh'), /^结论锚点/)
  assert.match(renderAnchor(['finished reading'], false, 'en'), /^COT anchor/)
  assert.match(renderAnchor(['默认是中文'], true), /^结论锚点/)
  // #358 review: the two branches use DIFFERENT headings — a swap must go red.
  assert.match(renderAnchor(['x'], true, 'en'), /before this continuation/)
  assert.match(renderAnchor(['x'], false, 'en'), /before the last tool call/)
  assert.match(renderAnchor(['x'], true, 'zh'), /本次续写前/)
  assert.match(renderAnchor(['x'], false, 'zh'), /上一次工具调用/)
})

test('English soft-stop and hard-reject messages are English', async () => {
  try {
    const { soft, hard } = await twoHits('en')
    assert.equal(soft?.kind, 'enter')
    const notice = soft.messages.map((message) => JSON.stringify(message)).join('\n')
    assert.match(notice, /step 1\)\. Turn wrap-up boundary reached/, 'English sentences need a space after the period')
    assert.match(notice, /per-turn hard cap/)
    assert.doesNotMatch(notice, /收尾边界|单回合步数/)

    assert.equal(hard?.kind, 'reject')
    assert.match(hard.reason, /per-turn hard cap/)
    assert.match(hard.reason, /step 2\)\. A wrap-up instruction/, 'English reject sentences need a space')
    assert.doesNotMatch(hard.reason, /单回合步数|已投递收尾指令/)
  } finally {
    applyRuntimeSettings({ copyLocale: 'zh' })
    delete process.env.DSH_STALL_GOVERNOR_MODE
    delete process.env.DSH_STALL_GOVERNOR_G1C_MAX
  }
})

test('G1-A English rule text also follows the locale', async () => {
  process.env.DSH_STALL_GOVERNOR_MODE = 'g1g2'
  process.env.DSH_STALL_GOVERNOR_G1A_N = '2'
  try {
    const ctx = createCtx()
    apply(ctx, { copyLocale: 'en' })
    const session = { id: 'locale-en-g1ab' }
    const emit = (type, data) => ctx.emit('session/event', session, { type, data })
    for (const step of [1, 2, 3]) {
      await emit('step/start', { turn: 1, step })
      await emit('assistant/message', { turn: 1, step, message: { content: [{ type: 'reasoning', text: `r${step}` }] } })
      await emit('tool/result', { step, message: { isError: true, content: 'Error: 401' } })
      const verdict = await ctx.emit('agent/pre-step', { turn: 1, step: step + 1, agent: { session } })
      if (step >= 2) assert.match(JSON.stringify(verdict), /consecutive steps with no delivery/)
    }
    ctx.restore()
  } finally {
    applyRuntimeSettings({ copyLocale: 'zh' })
    delete process.env.DSH_STALL_GOVERNOR_MODE
    delete process.env.DSH_STALL_GOVERNOR_G1A_N
  }
})

test('Chinese remains the default for both anchor and reject messages', async () => {
  try {
    const { soft } = await twoHits('zh')
    assert.equal(soft?.kind, 'enter')
    const notice = soft.messages.map((message) => JSON.stringify(message)).join('\n')
    assert.match(notice, /收尾边界/)
    assert.match(notice, /单回合步数/)
    assert.doesNotMatch(notice, /wrap-up boundary|per-turn hard cap/)
  } finally {
    applyRuntimeSettings({ copyLocale: 'zh' })
    delete process.env.DSH_STALL_GOVERNOR_MODE
    delete process.env.DSH_STALL_GOVERNOR_G1C_MAX
  }
})

test('G1-A read-churn and G1-B fingerprint details are translated', () => {
  const en = copy('en')
  assert.match(en.g1Rule('G1-A', { kind: 'unproductive-read-loop', consecutiveUnproductive: 4 }, CONFIG), /read-only churn/)
  assert.match(en.g1Rule('G1-B', { fpSteps: 6 }, CONFIG), /conclusion fingerprint recurred across 6 steps/)
  const zh = copy('zh')
  assert.match(zh.g1Rule('G1-A', { kind: 'unproductive-read-loop', consecutiveUnproductive: 4 }, CONFIG), /只读空转/)
  assert.match(zh.g1Rule('G1-B', { fpSteps: 6 }, CONFIG), /同一结论指纹跨 6 步重现/)
})

test('plugin-generated suppressed-cut reasons are localized too', async () => {
  process.env.DSH_STALL_GOVERNOR_MODE = 'g1g2'
  try {
    const ctx = createCtx()
    apply(ctx, { copyLocale: 'en' })
    const session = { id: 'locale-en-suppressed' }
    await ctx.emit('agent/soft-cut-suppressed', { session, sessionId: session.id, turn: 1, cutClass: 'confirmed-repeat' })
    const verdict = await ctx.emit('agent/pre-step', { turn: 1, step: 1, agent: { session } })
    assert.equal(verdict?.kind, 'reject')
    assert.match(verdict.reason, /high-confidence soft-cut \(confirmed-repeat\) was budget-suppressed/)
    assert.match(verdict.reason, /semantic verdict; not retryable/)
    assert.doesNotMatch(verdict.reason, /高置信|语义终判/)
    ctx.restore()
  } finally {
    applyRuntimeSettings({ copyLocale: 'zh' })
    delete process.env.DSH_STALL_GOVERNOR_MODE
  }
})
