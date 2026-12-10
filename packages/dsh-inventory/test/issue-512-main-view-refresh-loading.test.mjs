import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bootPanel, findNode, textOf } from './support/panel-boot.mjs'

/**
 * #512 — 主视图刷新缺少加载反馈。
 *
 * 首次加载走骨架屏；已有数据时点刷新，`status='loading'` 但骨架分支不触发，
 * 主渲染路径的刷新按钮不转圈、无文案，用户误以为没生效。修法是刷新按钮在
 * `status==='loading'` 时显示 spinner。
 *
 * 断言走渲染：已有数据时点刷新、请求挂起，导航刷新按钮内必须出现 spinner；
 * 移除该反馈该断言变红。
 */

const SNAPSHOT = {
  generatedAt: 1,
  profile: { dir: 'C:/p/desktop', bundles: ['dsh-inventory'] },
  packages: [{ name: 'pkg-a', version: '1.0.0', declaredBy: ['bundles'], installed: true, loaded: true, orphan: false }],
  rows: [],
  mcp: [],
  skills: [],
  tools: [],
  edges: [],
  counts: { packages: 1 },
  warnings: [],
}

/** The nav refresh button (aria-label 刷新). */
function refreshButton(tree) {
  return findNode(tree, (node) => node.type === 'button' && node.props?.['aria-label'] === '刷新')
}

function spinnerIn(node) {
  return findNode(node, (child) => String(child.props?.className ?? '').includes('inv-spin'))
}

test('#512 已有数据时点刷新，导航刷新按钮显示加载反馈', async () => {
  let release
  const panel = await bootPanel({
    version: 'issue512',
    snapshot: SNAPSHOT,
    get: (url) => {
      if (String(url).includes('refresh=1')) {
        return new Promise((resolve) => {
          release = () => resolve({ ok: true, status: 200, json: async () => SNAPSHOT })
        })
      }
      return null
    },
  })

  // 首屏已有数据，走主渲染路径。
  assert.match(textOf(panel.tree()), /pkg-a/)
  const before = refreshButton(panel.tree())
  assert.ok(before, '找不到导航刷新按钮')
  assert.equal(spinnerIn(before), null, '未刷新时刷新按钮不应有加载反馈')

  before.props.onClick()
  panel.render()
  await new Promise((resolve) => setTimeout(resolve, 0))

  const during = refreshButton(panel.tree())
  assert.ok(during, '刷新进行中仍应渲染刷新按钮')
  assert.ok(spinnerIn(during), '刷新进行中导航刷新按钮必须显示加载反馈')

  release()
})
