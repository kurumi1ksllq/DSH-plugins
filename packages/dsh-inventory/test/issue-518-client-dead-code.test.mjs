import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { bootPanel, findNode, navigate, textOf } from './support/panel-boot.mjs'

/**
 * #518 — 客户端死代码清理。
 *
 * 四处死代码：
 *   1. `60-sync.js` 的 `selfPublished`：计算后只出现在 `+ (selfPublished ? '' : '')`，
 *      恒为空串，舰队行从不提示「本机是否已发布」。
 *   2. `70-vault.js` 的 `readFile`：声明后从未使用（导入是粘贴文本）。
 *   3. `70-vault.js` 的 `exportForm`/`importForm`：只被置 null、从不读取，表单
 *      实际由 `aux` 状态驱动。
 *   4. `95-panel.js` 的 `counts`：**不是死代码**，#516 会消费，本 issue 保留。
 *
 * `selfPublished` 的落地需要新增一套未请求的「本机未发布」UI 文案，而仓库没有
 * 对应 locale 键；按 spec 允许的第二条路，删除变量与无意义三元（见 spec 变更点）。
 *
 * 断言走源码（变异点直接可逆）+ 一条渲染用例，确认删除死状态没有破坏由 `aux`
 * 驱动的导出/导入表单。
 */

const SYNC = readFileSync(new URL('../client/30-views/30-sync.js', import.meta.url), 'utf8')
const VAULT = readFileSync(new URL('../client/30-views/40-vault.js', import.meta.url), 'utf8')

test('#518 60-sync.js 不再保留 selfPublished 死代码', () => {
  assert.doesNotMatch(SYNC, /selfPublished/, 'selfPublished 计算后从未使用，必须删除变量与无意义三元')
})

test('#518 70-vault.js 不再保留未使用的 readFile 声明', () => {
  assert.doesNotMatch(VAULT, /const readFile = /, 'readFile 声明从未使用，必须删除')
})

test('#518 70-vault.js 不再保留 exportForm/importForm 死状态', () => {
  assert.doesNotMatch(VAULT, /exportForm/, 'exportForm 状态只被置 null、从不读取，必须删除')
  assert.doesNotMatch(VAULT, /importForm/, 'importForm 状态只被置 null、从不读取，必须删除')
})

test('#518 删除死状态后，导出表单仍由 aux 驱动并正常渲染', async () => {
  const panel = await bootPanel({
    version: 'issue518',
    snapshot: {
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
    },
  })

  await navigate(panel, '凭据保险库')

  const exportButton = findNode(panel.tree(), (node) => node.type === 'button' && /导出|Export/.test(textOf(node)))
  assert.ok(exportButton, '找不到导出入口')
  exportButton.props.onClick()
  panel.render()
  await new Promise((resolve) => setTimeout(resolve, 10))

  const passphrase = findNode(panel.tree(), (node) => node.type === 'input' && node.props?.type === 'password')
  assert.ok(passphrase, '导出表单仍应渲染口令输入框（aux 驱动未被破坏）')
})
