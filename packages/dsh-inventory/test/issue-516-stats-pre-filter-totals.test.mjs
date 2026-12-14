import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bootPanel, findNode, eachNode, textOf } from './support/panel-boot.mjs'

/**
 * #516 — 统计数字反映筛选后数量而非总量。
 *
 * `stats` 用 `packages.length`/`mcp.length`/`skills.length`，即筛选后的数量；
 * 输入搜索词或隐藏官方包后，统计与导航 rail 的 overview 计数同步缩水。修法是
 * 优先用服务端返回的 `data.counts`（过滤前总量），缺失时回落到过滤前数组长度；
 * 导航 rail 计数保持同一口径。
 *
 * 断言走渲染：5 个包、搜索词筛到 1 个，统计卡片与导航 rail 仍显示总量 5；
 * 把统计改回用筛选后长度该断言变红。
 */

function snapshotWithPackages(count) {
  return {
    generatedAt: 1,
    profile: { dir: 'C:/p/desktop', bundles: ['dsh-inventory'] },
    packages: Array.from({ length: count }, (_, index) => ({
      name: `pkg-${String.fromCharCode(97 + index)}`,
      version: '1.0.0',
      declaredBy: ['bundles'],
      installed: true,
      loaded: true,
      orphan: false,
    })),
    rows: [],
    mcp: [],
    skills: [],
    tools: [],
    edges: [],
    counts: { packages: count, mcp: 0, skills: 0 },
    warnings: [],
  }
}

/** The stats card cell whose label is `label`, plus its numeric value. */
function statValue(tree, label) {
  let cell = null
  eachNode(tree, (node) => {
    const style = node.props?.style
    // #532: statistic cells carry the card's own vertical padding (11 / 10).
    if (!style || style.padding !== '11px 16px 10px') return
    if ((node.children ?? []).some((child) => child.type === 'span' && textOf(child) === label)) cell = node
  })
  if (!cell) return null
  const value = (cell.children ?? []).map(textOf).find((text) => /^\d+$/.test(text))
  return value
}

/** The overview rail item's count. */
function railOverviewCount(tree) {
  const item = findNode(tree, (node) => node.type === 'button' && /总览|Overview/.test(String(node.props?.['aria-label'] ?? '')))
  if (!item) return null
  const numbers = (item.children ?? []).map(textOf).filter((text) => /^\d+$/.test(text))
  return numbers.length === 1 ? numbers[0] : null
}

test('#516 搜索筛选后，统计与导航 rail 仍显示过滤前总量', async () => {
  const panel = await bootPanel({ version: 'issue516', snapshot: snapshotWithPackages(5) })

  // 未筛选时统计就是总量。
  assert.equal(statValue(panel.tree(), '插件包'), '5')

  // 搜索词把插件包筛到 1 个。
  const input = findNode(panel.tree(), (node) => node.type === 'input')
  assert.ok(input, '找不到搜索框')
  input.props.onChange({ target: { value: 'pkg-a' } })
  panel.render()
  await new Promise((resolve) => setTimeout(resolve, 0))

  const tree = panel.tree()
  assert.match(textOf(tree), /pkg-a/)
  assert.doesNotMatch(textOf(tree), /pkg-b/, '搜索应把其余插件包筛掉')
  // 统计不随筛选缩水。
  assert.equal(statValue(tree, '插件包'), '5', '统计必须显示过滤前的总量，不随筛选缩水')
  // 导航 rail 同一口径。
  assert.equal(railOverviewCount(tree), '5', '导航 rail 的 overview 计数必须与统计同一口径')
})

test('#516 counts 缺失时回落到过滤前数组长度', async () => {
  const snapshot = snapshotWithPackages(3)
  delete snapshot.counts
  const panel = await bootPanel({ version: 'issue516-fallback', snapshot })
  assert.equal(statValue(panel.tree(), '插件包'), '3', 'counts 缺失时统计回落到过滤前数组长度')
})
