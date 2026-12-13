import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { makeReactRuntime } from './support/react-runtime.mjs'

/**
 * #513 — 提示自动消失过快，用户来不及读完。
 *
 * 两处固定时长清除：
 *   1. 凭据面板的 notice 统一 3 秒清除，包括信息量最大的「导入汇总」
 *      （新增/更新/跳过/冲突/较新五项挤在一行）。
 *   2. 插件更新的 note 在 finally 里统一 1.5 秒后清除，**失败详情**也一起消失。
 *
 * 断言分两层：
 *   - 「3 秒 / 1.5 秒的时间语义」只能读源码——`test/support/react-runtime.mjs`
 *     的 `useEffect` 同步执行，没有假时钟可推进。
 *   - 「汇总出现且能手动关闭」走渲染断言。这条不可省：实测把
 *     `setImportSummary(summary)` 删掉（= 退回原始 bug，汇总 3 秒自动消失且
 *     无关闭按钮），源码断言仍全绿，只有渲染断言能抓到。
 */

const VAULT = readFileSync(new URL('../client/30-views/40-vault.js', import.meta.url), 'utf8')
const APPLY = readFileSync(new URL('../client/30-views/70-update.js', import.meta.url), 'utf8')

// ---- 渲染辅助 ----

function textOf(node) {
  if (node === null || node === undefined) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  return textOf(node.children)
}

function findNode(node, predicate) {
  if (node === null || node === undefined || typeof node !== 'object') return null
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = findNode(child, predicate)
      if (hit) return hit
    }
    return null
  }
  if (predicate(node)) return node
  return findNode(node.children, predicate)
}

function eachNode(node, visit) {
  if (node === null || node === undefined || typeof node !== 'object') return
  if (Array.isArray(node)) {
    for (const child of node) eachNode(child, visit)
    return
  }
  visit(node)
  eachNode(node.children, visit)
}

function resolveTree(node) {
  if (node === null || node === undefined) return null
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(resolveTree).filter((child) => child !== null)
  if (typeof node.type === 'function') return resolveTree(node.type(node.props ?? {}))
  return { ...node, children: resolveTree(node.children) }
}

const SNAPSHOT = {
  generatedAt: 1,
  profile: { dir: 'C:/p/desktop', bundles: [] },
  packages: [],
  rows: [],
  mcp: [],
  skills: [],
  tools: [],
  workspaces: [],
  counts: { declared: 0, projectSkills: 0, sharedSkills: 0 },
}

/** The import response the panel summarises. */
const IMPORT_RESULT = { ok: true, imported: 3, updated: 1, skipped: 2, conflicts: [{}], stale: 4 }

let bootCount = 0

async function bootPanel() {
  bootCount += 1
  const { React, render } = makeReactRuntime()
  let loaded = null
  globalThis.window = { __ModuleLoader__: { load: (definition) => (loaded = definition) }, confirm: () => true }
  await import(new URL(`../client.js?v=issue513-${bootCount}`, import.meta.url).href)
  const module = loaded.factory(() => React)
  const dictionary = {}
  const injections = []
  const registrations = []
  module.apply({
    effect: (fn) => fn(),
    locale: { register: (ns, dict) => Object.assign(dictionary, dict.zh), bind: () => (key) => dictionary[key] ?? key },
    layout: { selectPanel() {} },
    slots: {
      inject: (name, factory) => injections.push({ name, factory }),
      register: (spec, component) => registrations.push({ spec, component }),
    },
  })
  for (const injection of injections) injection.factory()
  const main = registrations.find((entry) => entry.spec.name === 'main')
  assert.ok(main, 'main panel not registered')

  const json = (value) => ({ ok: true, status: 200, json: async () => value })
  globalThis.fetch = async (url, options = {}) => {
    const path = String(url).split('?')[0]
    const method = String(options.method ?? 'GET').toUpperCase()
    if (method === 'POST' && path === '/credential-vault/api/import') return json(IMPORT_RESULT)
    if (path.startsWith('/credential-vault/api/')) return json({ ok: true, entries: [], records: [] })
    if (path.startsWith('/prompt-inject')) return json({ text: '' })
    if (path === '/inventory/sync') return json({ rows: [], state: {}, counts: {}, capabilities: {}, manifest: null })
    if (path.startsWith('/websearch')) return json({ providers: [], stats: {} })
    return json(SNAPSHOT)
  }

  const props = main.spec.inject()
  render(main.component, props)
  await new Promise((resolve) => setTimeout(resolve, 0))
  return {
    tree: () => resolveTree(render(main.component, props)),
    render: () => render(main.component, props),
  }
}

/** Click the nav entry whose aria-label is `label`. */
async function navigate(panel, label) {
  const entry = findNode(panel.tree(), (node) => node.type === 'button' && node.props?.['aria-label'] === label)
  assert.ok(entry, `导航项缺失: ${label}`)
  entry.props.onClick()
  panel.render()
  await new Promise((resolve) => setTimeout(resolve, 10))
}

/** The dismiss button inside the notice region, if any. */
function dismissButton(tree) {
  return findNode(
    tree,
    (node) => node.type === 'button' && (node.props?.['aria-label'] === '关闭' || textOf(node) === '关闭'),
  )
}

// ---- 源码断言：时间语义 ----

test('#513 凭据导入汇总不参与 3 秒自动清除', () => {
  // 自动清除的 effect 必须在建立定时器**之前**排除「导入汇总」。
  const effectAt = VAULT.indexOf('React.useEffect(() =>', VAULT.indexOf('A notice clears itself'))
  assert.notEqual(effectAt, -1, '找不到 notice 自动清除的 effect')
  const effectBlock = VAULT.slice(effectAt, VAULT.indexOf('}, [notice', effectAt))
  assert.ok(effectBlock.length > 0, 'effect 块为空')

  const timerAt = effectBlock.indexOf('setTimeout')
  assert.notEqual(timerAt, -1, 'effect 里应有 3 秒定时清除')
  const guard = effectBlock.slice(0, timerAt)
  assert.match(guard, /noticeIsLongForm/, '定时清除之前必须有「长格式跳过」的判断')
  assert.match(guard, /return undefined/, '跳过分支必须在定时器建立之前 return')
})

test('#513 插件更新失败详情不被 1.5 秒自动清除', () => {
  const runBlock = APPLY.slice(APPLY.indexOf('const run = async'), APPLY.indexOf('const confirm ='))
  assert.ok(runBlock.length > 0, '找不到更新执行的 run 代码')

  assert.match(runBlock, /let ok = false/, 'run 里必须显式跟踪成败')
  assert.match(runBlock, /ok = true/, '成功路径要把标志置为 true')

  const clearIndex = runBlock.indexOf('setNote(null)')
  assert.notEqual(clearIndex, -1, '成功路径仍需要清除提示')
  const lastGuard = runBlock.slice(0, clearIndex).lastIndexOf('if (ok)')
  assert.notEqual(lastGuard, -1, 'setNote(null) 必须在 `if (ok)` 分支内；否则失败详情也会被清掉')

  const failureBranch = runBlock.slice(runBlock.indexOf('accepted !== true'), runBlock.indexOf('ok = true'))
  assert.doesNotMatch(failureBranch, /setNote\(null\)/, '失败分支不得清除详情')
})

test('#513 成功的更新仍会自动清除，不把提示永久挂着', () => {
  const runBlock = APPLY.slice(APPLY.indexOf('const run = async'), APPLY.indexOf('const confirm ='))
  assert.match(runBlock, /setNote\(null\)/, '成功路径仍需要清除提示')
  assert.match(runBlock, /setTimeout/, '成功路径靠定时清除')
})

// ---- 渲染断言：汇总可手动关闭 ----

test('#513 导入汇总出现后带关闭按钮，点击可清除', async () => {
  const panel = await bootPanel()
  await navigate(panel, '凭据保险库')

  // 打开导入表单。
  const importEntry = findNode(panel.tree(), (node) => node.type === 'button' && textOf(node) === '导入')
  assert.ok(importEntry, '凭据面板里找不到导入入口')
  importEntry.props.onClick()
  panel.render()
  await new Promise((resolve) => setTimeout(resolve, 10))

  // 填口令与内容。口令必须 ≥12 字符，内容非空，否则提交按钮保持禁用。
  const passphrase = findNode(panel.tree(), (node) => node.type === 'input' && node.props?.type === 'password')
  const content = findNode(panel.tree(), (node) => node.type === 'textarea')
  assert.ok(passphrase, '导入表单缺少口令输入框')
  assert.ok(content, '导入表单缺少内容输入框')
  passphrase.props.onChange({ target: { value: 'a-long-passphrase' } })
  content.props.onChange({ target: { value: '{"v":1}' } })
  panel.render()
  await new Promise((resolve) => setTimeout(resolve, 10))

  // 提交走 <form onSubmit>，提交按钮是 type="submit" 且没有 onClick。
  const form = findNode(panel.tree(), (node) => node.type === 'form' && typeof node.props?.onSubmit === 'function')
  assert.ok(form, '找不到导入表单')
  form.props.onSubmit({ preventDefault() {} })
  panel.render()
  await new Promise((resolve) => setTimeout(resolve, 30))

  const summary = findNode(panel.tree(), (node) => node.props?.role === 'status' && /新增|导入|跳过/.test(textOf(node)))
  assert.ok(summary, '导入完成后必须出现汇总提示')

  const dismiss = dismissButton(panel.tree())
  assert.ok(dismiss, '汇总必须带关闭按钮：它不自动清除，用户需要能手动关掉')

  // 点关闭应让汇总消失。
  dismiss.props.onClick()
  panel.render()
  await new Promise((resolve) => setTimeout(resolve, 10))
  const after = findNode(panel.tree(), (node) => node.props?.role === 'status' && /新增|导入|跳过/.test(textOf(node)))
  assert.equal(after, null, '点关闭后汇总必须消失')
})

// ---- 源码断言：汇总必须真的进入长格式分支 ----
//
// 上面那条渲染用例依赖导入流程能跑通；这条直接钉住变异点：导入成功后必须调用
// `setImportSummary`。删掉那一行会让 `noticeIsLongForm` 恒为 false（汇总退回
// 3 秒自动清除且没有关闭按钮 = #513 的原始 bug），这条随即变红。
test('#513 导入成功时必须把汇总写入长格式状态', () => {
  // 直接钉住变异点：导入成功后必须调用 `setImportSummary`。删掉那一行会让
  // `noticeIsLongForm` 恒为 false（汇总退回 3 秒自动清除且没有关闭按钮 = #513
  // 的原始 bug）。
  const callAt = VAULT.search(/^\s*setImportSummary\(summary\)\s*$/m)
  assert.notEqual(callAt, -1, '导入成功必须调用 setImportSummary(summary)，否则汇总退回 3 秒自动清除')
  assert.match(VAULT, /^\s*setNotice\(summary\)\s*$/m, '汇总仍要通过 notice 显示')
})