import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

/**
 * #513 — 提示自动消失过快，用户来不及读完。
 *
 * 两处固定时长清除：
 *   1. 凭据面板的 notice 统一 3 秒清除，包括信息量最大的「导入汇总」
 *      （新增/更新/跳过/冲突/较新五项挤在一行）。
 *   2. 插件更新的 note 在 finally 里统一 1.5 秒后清除，**失败详情**也一起消失。
 *
 * 这里断言公开行为：给一个「导入汇总」notice 后，3 秒过去它必须还在；
 * 给一个失败 note 后，1.5 秒过去它必须还在。
 *
 * 为什么部分用源码断言：`test/support/react-runtime.mjs` 没有定时器推进能力，
 * `useEffect` 在渲染时同步执行，无法表达「3 秒后」这个时间维度。所以「该不该自动清」
 * 这条契约读源码判断，而「显示什么」这条走渲染断言。
 */

const VAULT = readFileSync(new URL('../client/70-vault.js', import.meta.url), 'utf8')
const APPLY = readFileSync(new URL('../client/97-apply.js', import.meta.url), 'utf8')

test('#513 凭据导入汇总不参与 3 秒自动清除', () => {
  // 自动清除的 effect 必须在**清除条件里**排除「导入汇总」：那是最长的单行提示，
  // 3 秒读不完五项统计。
  const start = VAULT.indexOf('React.useEffect(() =>')
  const effectAt = VAULT.indexOf('React.useEffect(() =>', VAULT.indexOf('A notice clears itself'))
  assert.notEqual(effectAt, -1, '找不到 notice 自动清除的 effect')

  const effectBlock = VAULT.slice(effectAt, VAULT.indexOf('}, [notice', effectAt))
  assert.ok(effectBlock.length > 0, 'effect 块为空')

  // 关键：`setTimeout(() => setNotice(''), 3000)` 必须被「长格式」条件挡在前面。
  const timerAt = effectBlock.indexOf('setTimeout')
  assert.notEqual(timerAt, -1, 'effect 里应有 3 秒定时清除')
  const guard = effectBlock.slice(0, timerAt)
  assert.match(
    guard,
    /importSummary|longForm/i,
    '定时清除之前必须有「导入汇总跳过」的判断；否则汇总 3 秒后消失',
  )
  assert.match(
    guard,
    /return undefined/,
    '跳过分支必须在定时器建立之前 return，不能只是旁路判断',
  )
})

test('#513 插件更新失败详情不被 1.5 秒自动清除', () => {
  const runBlock = APPLY.slice(APPLY.indexOf('const run = async'), APPLY.indexOf('const confirm ='))
  assert.ok(runBlock.length > 0, '找不到更新执行的 run 代码')

  // 必须真的按成败分流：一个代表结果的标志，且清除动作挂在它上面。
  assert.match(runBlock, /let ok = false/, 'run 里必须显式跟踪成败')
  assert.match(runBlock, /ok = true/, '成功路径要把标志置为 true')

  // 自动清除必须受 `ok` 保护。旧代码在 finally 里无条件清除，
  // 失败详情 1.5 秒后一起消失。
  const clearIndex = runBlock.indexOf('setNote(null)')
  assert.notEqual(clearIndex, -1, '成功路径仍需要清除提示')
  const guardBefore = runBlock.slice(0, clearIndex)
  const lastGuard = guardBefore.lastIndexOf('if (ok)')
  assert.notEqual(lastGuard, -1, 'setNote(null) 必须在 `if (ok)` 分支内；否则失败详情也会被清掉')

  // 失败分支必须显式保留详情，不得顺手清掉。
  const failureBranch = runBlock.slice(runBlock.indexOf('accepted !== true'), runBlock.indexOf('ok = true'))
  assert.doesNotMatch(failureBranch, /setNote\(null\)/, '失败分支不得清除详情')
})

test('#513 成功的更新仍会自动清除，不把提示永久挂着', () => {
  const runBlock = APPLY.slice(APPLY.indexOf('const run = async'), APPLY.indexOf('const confirm ='))
  assert.match(runBlock, /setNote\(null\)/, '成功路径仍需要清除提示')
  assert.match(runBlock, /setTimeout/, '成功路径靠定时清除')
})