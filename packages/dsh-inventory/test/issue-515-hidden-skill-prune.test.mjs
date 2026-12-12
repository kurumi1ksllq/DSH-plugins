import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bootPanel, findNode, textOf } from './support/panel-boot.mjs'

/**
 * #515 — 隐藏技能名永不清理，芯片计数虚高。
 *
 * `setSkillHidden` 只按用户操作增删，从不与当前快照对齐：技能从磁盘删除后，
 * 其名字仍留在 localStorage 的隐藏列表里，「显示已隐藏 N」的 N 虚高。修法是
 * 快照加载后，把 `hiddenSkills` 中已不在当前 `data.skills` 的名字剔除并写回。
 *
 * 断言走渲染 + 落盘：预置一个已消失的技能名，加载快照后它必须从隐藏列表
 * 移除、芯片计数只反映真实存在的隐藏项；移除清理逻辑该断言变红。
 */

const SNAPSHOT = {
  generatedAt: 1,
  profile: { dir: 'C:/p/desktop', bundles: ['dsh-inventory'] },
  packages: [],
  rows: [],
  mcp: [],
  skills: [
    { name: 'officecli', description: 'Office CLI', source: 'user-dsh', disabled: false, edges: [] },
    { name: 'office-docx', description: 'stub', source: 'user-dsh', disabled: true, edges: [] },
  ],
  tools: [],
  edges: [],
  counts: { skills: 2 },
  warnings: [],
}

const HIDDEN_KEY = 'dsh-inventory:hidden-skills'

test('#515 快照加载后剔除已消失的隐藏技能名', async () => {
  const panel = await bootPanel({
    version: 'issue515',
    snapshot: SNAPSHOT,
    // 预置：一个仍然存在的隐藏项 + 一个已从磁盘删除的隐藏项。
    storage: [[HIDDEN_KEY, JSON.stringify(['officecli', 'ghost-skill'])]],
  })

  // 快照加载后，已消失的 ghost-skill 必须从隐藏列表移除并写回。
  const stored = JSON.parse(panel.storage.get(HIDDEN_KEY) ?? '[]')
  assert.deepEqual(stored, ['officecli'], '已消失的隐藏技能名必须从隐藏列表剔除')

  // 芯片计数只反映真实存在的隐藏项（1），不包含 ghost-skill。
  const chip = findNode(panel.tree(), (node) => node.type === 'button' && /显示已隐藏/.test(textOf(node)))
  assert.ok(chip, '隐藏技能芯片必须渲染')
  assert.match(textOf(chip), /显示已隐藏 1/, '芯片计数应只统计仍存在的隐藏项')
})

test('#515 隐藏列表里的技能全部消失时，芯片不再渲染', async () => {
  const panel = await bootPanel({
    version: 'issue515-empty',
    snapshot: { ...SNAPSHOT, skills: [] },
    storage: [[HIDDEN_KEY, JSON.stringify(['ghost-skill'])]],
  })
  assert.deepEqual(JSON.parse(panel.storage.get(HIDDEN_KEY) ?? '[]'), [], '隐藏列表清空后必须写回空数组')
  assert.equal(findNode(panel.tree(), (node) => node.type === 'button' && /显示已隐藏/.test(textOf(node))), null, '无隐藏项时不应渲染芯片')
})
