import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bootPanel, findNode, navigate, textOf } from './support/panel-boot.mjs'

/**
 * #519 — 信息性提示缺少手动关闭途径。
 *
 * 两类提示没有关闭按钮，用户想主动消除时无途径：
 *   1. `globalNotice`（95-panel.js）：渲染为纯文本 notice，无 dismiss 按钮；
 *      下次全局/仓库操作开始时又被 `setGlobalNotice('')` 清掉。
 *   2. 提示词「已保存」提示（90-prompt.js）：`status='saved'` 常驻，仅当用户
 *      再次输入才消失，无按钮可清。
 *
 * 修法：两处都加关闭按钮。断言走渲染：提示出现时可手动点关闭消除；移除关闭
 * 按钮该断言变红。
 */

const BASIC = {
  generatedAt: 1,
  profile: { dir: 'C:/p/desktop', bundles: ['dsh-inventory'] },
  packages: [],
  rows: [],
  mcp: [],
  skills: [],
  tools: [],
  edges: [],
  counts: {},
  warnings: [],
}

const GLOBAL_SNAPSHOT = {
  ...BASIC,
  globalToggle: { mcp: true, skill: true },
  mcp: [
    {
      entryId: 'mcp-alpha',
      server: 'alpha',
      transport: 'stdio',
      status: 'connected',
      toolCount: 1,
      toolNames: [],
      enabled: true,
      toggleable: true,
      disabledReason: null,
    },
  ],
}

test('#519 globalNotice 出现时带关闭按钮，点击可消除', async () => {
  const panel = await bootPanel({
    version: 'issue519-notice',
    snapshot: GLOBAL_SNAPSHOT,
    // 全局开关返回 live:false → 面板显示「下次启动生效」提示。
    post: async () => ({ ok: true, status: 200, json: async () => ({ ok: true, live: false }) }),
  })

  const switchNode = findNode(panel.tree(), (node) => node.props?.role === 'switch' && node.props['aria-label'] === 'alpha')
  assert.ok(switchNode, '找不到 alpha 开关')
  switchNode.props.onClick({ stopPropagation() {} })
  panel.render()
  await new Promise((resolve) => setTimeout(resolve, 0))
  await new Promise((resolve) => setTimeout(resolve, 0))

  const notice = findNode(panel.tree(), (node) => node.props?.role === 'status' && /下次启动生效/.test(textOf(node)))
  assert.ok(notice, '全局操作后必须出现「下次启动生效」提示')

  const dismiss = findNode(notice, (node) => node.type === 'button')
  assert.ok(dismiss, 'globalNotice 必须带关闭按钮')

  dismiss.props.onClick()
  panel.render()
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(
    findNode(panel.tree(), (node) => node.props?.role === 'status' && /下次启动生效/.test(textOf(node))),
    null,
    '点关闭后 globalNotice 必须消失',
  )
})

test('#519 提示词已保存提示带关闭按钮，点击可消除', async () => {
  const panel = await bootPanel({
    version: 'issue519-prompt',
    snapshot: BASIC,
    get: (url) => {
      if (String(url).startsWith('/prompt-inject')) return { ok: true, status: 200, json: async () => ({ text: 'hello' }) }
      return null
    },
    post: async () => ({ ok: true, status: 200, json: async () => ({ ok: true }) }),
  })

  await navigate(panel, '提示词注入')

  const textarea = findNode(panel.tree(), (node) => node.type === 'textarea')
  assert.ok(textarea, '找不到提示词输入框')
  textarea.props.onChange({ target: { value: 'hello' } })
  panel.render()
  await new Promise((resolve) => setTimeout(resolve, 0))

  const saveButton = findNode(panel.tree(), (node) => node.type === 'button' && textOf(node) === '保存提示词')
  assert.ok(saveButton, '找不到保存按钮')
  saveButton.props.onClick()
  panel.render()
  await new Promise((resolve) => setTimeout(resolve, 0))
  await new Promise((resolve) => setTimeout(resolve, 0))

  const savedRow = findNode(panel.tree(), (node) => node.props?.style?.display === 'flex' && /已保存/.test(textOf(node)))
  assert.ok(savedRow, '保存后必须出现「已保存」提示')

  const dismiss = findNode(
    savedRow,
    (node) => node.type === 'button' && (node.props?.['aria-label'] === '关闭' || textOf(node) === '关闭'),
  )
  assert.ok(dismiss, '提示词已保存提示必须带关闭按钮')

  dismiss.props.onClick()
  panel.render()
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(findNode(panel.tree(), (node) => /已保存/.test(textOf(node))), null, '点关闭后已保存提示必须消失')
})
