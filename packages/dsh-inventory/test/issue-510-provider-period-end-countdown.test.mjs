import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const WEBSEARCH = readFileSync(new URL('../client/30-views/50-providers.js', import.meta.url), 'utf8')

/**
 * #510 — period-end 重置倒计时冻结。
 *
 * `ticking` 只覆盖冷却时，`now` 停在挂载时刻，period-end 提供方的「重置」
 * 行倒计时静止不跳动。修法是把 `ticking` 扩展为「存在冷却，或存在
 * `resetKind:'period-end'` 且 `resetsAt` 在未来的提供方」。
 *
 * 计时语义（每秒递减）在 `test/support/react-runtime.mjs` 里没有假时钟可推进，
 * 与 #513 的时间语义断言一样只能读源码；这里钉住变异点：把 `ticking` 改回
 * 只看 `cooldown.active`，后两条断言随即变红。
 */

test('#510 ticking 条件必须同时覆盖冷却与 period-end 倒计时', () => {
  const at = WEBSEARCH.search(/^\s*const ticking = .*$/m)
  assert.notEqual(at, -1, '找不到 ticking 计算')
  const line = WEBSEARCH.slice(at).split('\n')[0]
  assert.match(line, /cooldown/, 'ticking 仍需覆盖冷却')
  assert.match(line, /\|\|/, 'ticking 必须是「冷却 或 period-end」的复合条件')
  assert.match(line, /period-end/, 'ticking 必须覆盖 period-end 重置')
  assert.match(line, /resetsAt/, 'ticking 必须只对 resetsAt 在未来的 period-end 提供方启动')
})

test('#510 period-end 且无冷却时，ticking 仍为真（倒计时要跳动）', () => {
  // 反向验证：只看 cooldown.active 时，period-end 提供方不会让 ticking 为真。
  // 这里直接对 ticking 表达式求值，确认它对「无冷却、resetsAt 在未来」的
  // period-end 提供方返回 true。表达式从源码里取出后用 Function 求值，避免
  // 把私有函数当测试目标——只测这段公开的条件语义。
  const at = WEBSEARCH.search(/^\s*const ticking = .*$/m)
  assert.notEqual(at, -1, '找不到 ticking 计算')
  const line = WEBSEARCH.slice(at).split('\n')[0].replace(/^\s*const ticking = /, '')
  const providers = [
    { cooldown: { active: false }, balance: { resetKind: 'period-end', resetsAt: Date.now() + 60_000 } },
  ]
  // eslint-disable-next-line no-new-func
  const predicate = new Function('providers', `return (${line});`)
  assert.equal(predicate(providers), true, '无冷却的 period-end 倒计时必须让 ticking 为真')

  // 反向：把条件退化成只看冷却，同一提供方应让 ticking 为假。
  const cooldownOnly = new Function('providers', 'return providers.some((provider) => provider?.cooldown?.active === true);')
  assert.equal(cooldownOnly(providers), false, '只看冷却时 period-end 提供方不会启动 tick（即原始 bug）')
})
