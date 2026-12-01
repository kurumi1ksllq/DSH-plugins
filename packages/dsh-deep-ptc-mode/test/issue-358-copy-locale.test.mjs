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
})

test('English soft-stop and hard-reject messages are English', async () => {
  try {
    const { soft, hard } = await twoHits('en')
    assert.equal(soft?.kind, 'enter')
    const notice = soft.messages.map((message) => JSON.stringify(message)).join('\n')
    assert.match(notice, /Turn wrap-up boundary reached/)
    assert.match(notice, /per-turn hard cap/)
    assert.doesNotMatch(notice, /收尾边界|单回合步数/)

    assert.equal(hard?.kind, 'reject')
    assert.match(hard.reason, /per-turn hard cap/)
    assert.match(hard.reason, /wrap-up instruction/)
    assert.doesNotMatch(hard.reason, /单回合步数|已投递收尾指令/)
  } finally {
    applyRuntimeSettings({ copyLocale: 'zh' })
    delete process.env.DSH_STALL_GOVERNOR_MODE
    delete process.env.DSH_STALL_GOVERNOR_G1C_MAX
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
