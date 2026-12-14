import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

import { bootPanel, findNode, eachNode, navigate, textOf } from './support/panel-boot.mjs'
import { makeReactRuntime } from './support/react-runtime.mjs'

/**
 * #531 t6 — the configuration views are one screen shape.
 *
 * Five views (sync / credentials / web-search providers / prompt / plugin
 * update) each grew their own form controls, their own notice block and their
 * own block rhythm. This file pins the mechanisms that stop that from coming
 * back, and it pins them where a revert turns it red:
 *
 *   1. **one definition per control** — the views may not write `S.field`,
 *      `S.primary`, `S.chip`, `S.toastBtn` or a literal `inv-field` class; they
 *      use Field / Input / TextArea / Select / Hint / ValueRow / Button.
 *   2. **one notice** — every status line is a Notice; no view sets
 *      `role="alert"` or `role="status"` itself, and the old private hint
 *      tokens (`S.noticeInline`, `S.warn`, `S.errorBox`, `S.feedback`) are gone.
 *   3. **one rhythm** — the view root is the view stack (16px above the first
 *      block, 16px between blocks) and a card that holds a form is the card body
 *      (16px padding).
 *   4. **one row** — a provider row, a credential row and a sync row are ListRow:
 *      the same 44px row, the same slot order, the same hairline separator.
 *   5. **the copy** — the MCP hint names both module kinds, in zh and in en.
 *
 * Reverse check: re-add a `style: S.field` input, a `role: 'alert'` div or the
 * old `noticeInline` token to any of these views and the matching test goes red.
 */

const here = dirname(fileURLToPath(import.meta.url))
const pkgRoot = join(here, '..')
const clientDir = join(pkgRoot, 'client')
const readView = (name) => readFileSync(join(clientDir, '30-views', name), 'utf8')

/** The five shards this ticket owns, plus the design layer they lean on. */
const VIEWS = ['30-sync.js', '40-vault.js', '50-providers.js', '60-prompt.js', '70-update.js']
const PRIMITIVES = readFileSync(join(clientDir, '10-design', '20-primitives.js'), 'utf8')
const STYLES = readFileSync(join(clientDir, '10-design', '10-styles.js'), 'utf8')

const SNAPSHOT = {
  generatedAt: 1,
  profile: { dir: 'C:/p/desktop', bundles: ['dsh-inventory'] },
  packages: [{ name: 'dsh-tool-search', version: '0.1.8', declaredBy: ['bundles'], installed: true, loaded: true, orphan: false }],
  rows: [{ id: 'inventory', name: 'dsh-inventory', enabled: true, fiberPhase: 'active', group: false }],
  mcp: [{ entryId: 'mcp-a', server: 'a-server', transport: 'stdio', enabled: true, fiberPhase: 'active', status: 'connected', toolCount: 0, toolNames: [] }],
  skills: [{ name: 'officecli', description: 'Office CLI', source: 'user-dsh', disabled: false, edges: [] }],
  tools: [],
  edges: [],
  workspaces: [],
  counts: { packages: 1, mcp: 1, skills: 1, workspaces: 0 },
  warnings: [],
}

const SYNC_PAYLOAD = {
  rows: [
    { key: 'dsh-a', kind: 'plugin', name: 'dsh-a', status: 'missing', version: '0.1.0', requires: [], reason: null },
    { key: 'dsh-b', kind: 'plugin', name: 'dsh-b', status: 'current', version: '0.2.0', requires: [], reason: null },
  ],
  counts: { missing: 1, outdated: 0, blocked: 0, current: 1 },
  state: { repo: 'o/r', repoUrl: '', mode: 'github', ref: 'main', path: 'm.json', hasToken: false, machineId: 'm' },
  capabilities: { canPull: true, canPublish: true },
  manifest: { fleetMachines: 2 },
}

const PROVIDER_STATE = {
  ok: true,
  generatedAt: 1,
  providers: [
    { id: 'tavily', label: 'Tavily', enabled: true, rank: 1, balance: { remaining: 800, total: 1000, unit: 'credits', status: 'ok' }, stats: { calls: 12 }, keyPresent: true },
    { id: 'exa', label: 'Exa', enabled: false, rank: 2, balance: { remaining: 200, total: 500, unit: 'usd', status: 'ok' }, stats: { calls: 3 }, keyPresent: false },
  ],
}

const CREDENTIALS = {
  ok: true,
  entries: [{ name: 'github-token', kind: 'token', preview: 'ghp_…', hasSecret: true, updatedAt: '2026-01-01', service: 'github' }],
  records: [],
}

/** Route stub: the real panel's live sections fetch their own routes. */
const live = (url) => {
  const text = String(url).split('?')[0]
  if (text === '/inventory/sync') return { ok: true, status: 200, json: async () => SYNC_PAYLOAD }
  if (text.startsWith('/prompt-inject')) return { ok: true, status: 200, json: async () => ({ text: 'hello' }) }
  if (text.startsWith('/websearch-failover/api')) return { ok: true, status: 200, json: async () => PROVIDER_STATE }
  if (text.startsWith('/credential-vault/api')) return { ok: true, status: 200, json: async () => CREDENTIALS }
  return null
}

/** Every node of a tree, in document order. */
function all(tree, predicate) {
  const found = []
  eachNode(tree, (node) => {
    if (predicate(node)) found.push(node)
  })
  return found
}

const classesOf = (node) => String(node?.props?.className ?? '').split(' ').filter(Boolean)

// ---- 1. one definition per control -----------------------------------------

test('#531 t6 表单控件只在设计层定义一次，五个视图不再自建', () => {
  for (const name of ['Field', 'Input', 'TextArea', 'Select', 'Hint', 'ValueRow', 'Button']) {
    assert.match(PRIMITIVES, new RegExp(`function ${name}\\(`), `the form kit is missing ${name}`)
  }

  for (const file of VIEWS) {
    const text = readView(file)
    // The geometry lives in the token; a view that spreads it is a second
    // definition of the control, which is exactly what five views used to do.
    for (const token of ['S.field', 'S.primary', 'S.chip', 'S.chipOn', 'S.toastBtn', 'S.noticeInline']) {
      assert.equal(text.includes(token), false, `${file} still builds a control from ${token}`)
    }
    // The surface class is produced by Input/TextArea/Select, never by a view.
    assert.equal(text.includes('inv-field'), false, `${file} writes the field class itself`)
    // A view may not declare an alert/status region: Notice owns the role.
    // A view may not declare an alert/status region on its own element — Notice
    // owns the role. Since #531 t9 Notice takes an explicit `role` prop (a failed
    // background read is a status, not an alarm), so a `role:` line inside a
    // Notice call is legitimate; a hand-rolled element would also carry a
    // className on the same object literal, which is what this checks for.
    for (const role of [`role: 'alert'`, `role: 'status'`]) {
      const handRolled = text.split('\n').filter((line) => line.includes(role) && line.includes('className'))
      assert.deepEqual(handRolled, [], `${file} declares ${role} on an element instead of using Notice`)
    }
  }

  // Each form view composes the kit instead of raw inputs.
  const use = (name) => new RegExp(`\\bh\\(\\s*${name}\\b`)
  const KIT = {
    '30-sync.js': [use('Field'), use('Input'), use('Select'), use('Button')],
    '40-vault.js': [use('Field'), use('Input'), use('Select'), use('TextArea'), use('Button')],
    '60-prompt.js': [use('TextArea'), use('Button')],
    '50-providers.js': [use('ValueRow'), use('ListRow'), use('Button')],
    '70-update.js': [use('Button'), use('Notice')],
  }
  for (const [file, patterns] of Object.entries(KIT)) {
    const text = readView(file)
    for (const pattern of patterns) assert.match(text, pattern, `${file} must use the kit: ${pattern}`)
  }
})

// ---- 2. one notice ---------------------------------------------------------

test('#531 t6 提示合并成 Notice：私有提示实现与旧 token 已删', () => {
  // The three private blocks the old pass had (warn / errorBox / feedback) and
  // the inline one-liner token are gone from the token set.
  for (const dead of ['S.warn =', 'S.errorBox =', 'S.feedback =', 'S.noticeInline =', 'noticeInline:']) {
    assert.equal(STYLES.includes(dead), false, `the stylesheet still defines ${dead}`)
  }
  for (const token of ['S.warn', 'S.errorBox', 'S.feedback', 'S.noticeInline']) {
    for (const file of readdirSync(join(clientDir, '30-views'))) {
      assert.equal(readView(file).includes(token), false, `${file} still uses ${token}`)
    }
  }
  // `toastBtn` survives exactly once: as the Notice's own dismiss button.
  const toastBtnUses = readdirSync(join(clientDir, '10-design'))
    .filter((name) => name.endsWith('.js'))
    .filter((name) => readFileSync(join(clientDir, '10-design', name), 'utf8').includes('S.toastBtn'))
  assert.deepEqual(toastBtnUses, ['20-primitives.js'], 'the dismiss button belongs to Notice only')

  for (const file of VIEWS) {
    assert.match(readView(file), /\bh\(Notice\b/, `${file} must render its status through Notice`)
  }
})

// ---- 3. one rhythm, one card, five screens ---------------------------------

test('#531 t6 同步：标题/说明之外只有一个节奏列，字段同高，错误条可关闭', async () => {
  const panel = await bootPanel({
    snapshot: SNAPSHOT,
    version: 't6-sync',
    get: live,
    post: async () => ({ ok: false, status: 500, json: async () => ({ error: '磁盘满' }) }),
  })
  await navigate(panel, '同步')
  const syncHost = findNode(panel.tree(), (node) => node.props?.['data-host'] === 'sync')
  assert.ok(syncHost, 'the sync host is missing')

  // One rhythm: the page column owns the step above the view (M-01 fix), and the
  // view stack owns the 16px between its own blocks.
  const page = findNode(panel.tree(), (node) => node.props?.style?.maxWidth === '820px')
  assert.ok(page, 'the panel must render the page column')
  assert.equal(page.props.style.gap, '16px', 'the page column must keep the 16px block gap')
  const root = findNode(syncHost, (node) => node.props?.style?.gap === '16px' && node.props?.style?.marginTop === undefined)
  assert.ok(root, 'the sync view must use the view stack (16px between blocks, no extra top margin)')

  // Every field is the kit's: 34px tall, 0 12px padding, inside a label.
  const fields = all(root, (node) => node.type === 'input' && classesOf(node).includes('inv-field'))
  assert.ok(fields.length >= 4, `the sync form must render its fields, got ${fields.length}`)
  for (const field of fields) {
    assert.equal(field.props.style.height, '34px', 'every field shares the one height token')
    assert.equal(field.props.style.padding, '0 12px', 'every field shares the one padding token')
  }
  const labels = all(root, (node) => node.type === 'label' && findNode(node, (child) => child.type === 'input') !== null)
  assert.ok(labels.length >= 4, 'each field must carry a label element')

  // The card that holds the form is the card body: one padding for every card.
  const formCard = findNode(root, (node) => classesOf(node).includes('inv-card') && node.props?.style?.padding === '16px')
  assert.ok(formCard, 'a card holding a form must use the card body padding (16px)')

  // A failed publish is the error bar: role=alert, the host detail, one close.
  const publish = findNode(root, (node) => node.type === 'button' && /发布本机清单/.test(textOf(node)))
  assert.ok(publish, 'the publish button is missing')
  publish.props.onClick()
  await new Promise((resolve) => setTimeout(resolve, 0))
  await new Promise((resolve) => setTimeout(resolve, 0))

  const alert = findNode(panel.tree(), (node) => node.props?.role === 'alert')
  assert.ok(alert, 'a failed publish must raise the error bar')
  assert.match(textOf(alert), /磁盘满/, 'the host detail must survive in the error bar')
  const dismiss = findNode(alert, (node) => node.type === 'button' && textOf(node) === '关闭')
  assert.ok(dismiss, 'the error bar must be closable')
  dismiss.props.onClick()
  panel.render()
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(findNode(panel.tree(), (node) => node.props?.role === 'alert'), null, 'closing the bar must clear it')
})

test('#531 t6 依赖方/凭据：行同形（ListRow 的槽位与 44px 行高）', async () => {
  const panel = await bootPanel({ snapshot: SNAPSHOT, version: 't6-rows', get: live })

  await navigate(panel, 'Web 搜索提供方')
  const providersHost = findNode(panel.tree(), (node) => node.props?.['data-host'] === 'providers')
  assert.ok(providersHost, 'the providers host is missing')
  // The ordering rule is the list's own caption (the header carries the balance note).
  assert.match(textOf(providersHost), /顺序即调用优先级/, 'the ordering rule must caption the list')

  const providerRows = all(providersHost, (node) => classesOf(node).includes('inv-row') && node.props?.style?.minHeight === '44px')
  assert.equal(providerRows.length, PROVIDER_STATE.providers.length, 'one ListRow per provider')
  for (const row of providerRows) {
    // Slot order is fixed by ListRow: leading, main, trailing.
    assert.ok(classesOf(row.children[0]).includes('inv-rank'), 'a provider row leads with its rank badge')
    const trailing = row.children[row.children.length - 1]
    assert.equal(trailing.type, 'div', 'a provider row ends with its control column')
    assert.equal(all(trailing, (node) => node.type === 'button').length, 2, 'the two priority arrows are the trailing slot')
  }

  await navigate(panel, '凭据保险库')
  const vaultHost = findNode(panel.tree(), (node) => node.props?.['data-host'] === 'credentials')
  assert.ok(vaultHost, 'the credentials host is missing')
  const credentialRows = all(vaultHost, (node) => classesOf(node).includes('inv-row') && node.props?.style?.minHeight === '44px')
  assert.equal(credentialRows.length, CREDENTIALS.entries.length, 'one ListRow per credential')
  for (const row of credentialRows) {
    assert.equal(row.children[0].type, 'svg', 'a credential row leads with its lock glyph')
    assert.ok(
      all(row, (node) => classesOf(node).includes('inv-badge')).length > 0,
      'a credential row carries its masked preview badge',
    )
  }
})

test('#531 t6 提示词：说明只在标题区，编辑器与保存按钮走同一套控件', async () => {
  const panel = await bootPanel({ snapshot: SNAPSHOT, version: 't6-prompt', get: live })
  await navigate(panel, '提示词注入')
  const host = findNode(panel.tree(), (node) => node.props?.['data-host'] === 'prompt')
  assert.ok(host, 'the prompt host is missing')

  const area = findNode(host, (node) => node.type === 'textarea')
  assert.ok(area, 'the prompt editor is missing')
  assert.equal(classesOf(area).join(' '), 'inv-field inv-textarea', 'the editor is the kit textarea')
  assert.equal(area.props.style.minHeight, '180px', 'the editor names only its height, not its box')

  const save = findNode(host, (node) => node.type === 'button' && classesOf(node).includes('inv-primary'))
  assert.ok(save, 'the save action must be the one primary button')
  assert.equal(save.props.style.border, undefined, 'the primary button takes its box from the stylesheet')

  // The description belongs to the view header; the host renders it once.
  assert.doesNotMatch(textOf(host), /这段文字会注入到所有 Agent 的系统提示词里/, 'the description must not be repeated inside the view body')
})

test('#531 t6 插件更新：进度/失败/结论各是一条 Notice', async () => {
  // This slot lives on the Plugins page, not in the panel, so it is mounted on
  // its own (the artifact exports it by name for exactly this).
  const { React, render } = makeReactRuntime()
  let loaded = null
  globalThis.window = { __ModuleLoader__: { load: (definition) => (loaded = definition) }, confirm: () => true }
  await import(new URL('../client.js?v=t6-update', import.meta.url).href)
  const module = loaded.factory(() => React)
  const Action = module.__pluginUpdateAction
  assert.equal(typeof Action, 'function', 'the update action is not exported')

  const row = { name: 'dsh-x', updatable: true, version: '0.1.0', nextVersion: '0.2.0' }
  let answer = { ok: true, bundles: [row], last: null }
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => answer })

  const subject = { kind: 'bundle', pkg: { name: 'dsh-x', installed: true } }
  const props = { subject, t: (key) => key }
  const tree = () => render(Action, props)
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
    await new Promise((resolve) => setTimeout(resolve, 0))
    return tree()
  }

  // The state is read asynchronously (the route runs a git fetch), so the first
  // paint is empty and the second one is the real slot.
  tree()
  const first = await settle()
  assert.ok(first, 'the update slot renders nothing for an updatable bundle')
  const buttons = all(first, (node) => node.type === 'button')
  assert.equal(buttons.length, 1, 'the slot is one action button')
  assert.ok(classesOf(buttons[0]).includes('inv-primary'), 'the update action is the primary button')

  // A refused update keeps its reason, in the shared danger notice.
  answer = { ok: true, accepted: false, detail: 'dirty tree' }
  buttons[0].props.onClick()
  const after = await settle()
  const notice = findNode(after, (node) => classesOf(node).includes('inv-notice'))
  assert.ok(notice, 'a refused update must render a notice')
  assert.equal(notice.props['data-tone'], 'danger', 'a refusal is the danger tone')
  assert.match(textOf(notice), /dirty tree/, 'the host reason must survive')
})

// ---- 4. the copy -----------------------------------------------------------

test('#531 t6 mcpHint 同时覆盖两类 MCP 行（zh/en 同步）', () => {
  const locale = readFileSync(join(clientDir, '90-locale', '10-locale.js'), 'utf8')
  const lines = locale.split('\n').filter((line) => line.trim().startsWith('mcpHint:'))
  assert.equal(lines.length, 2, 'zh and en must both carry mcpHint')
  for (const line of lines) {
    assert.match(line, /@deepseek-ai\/dsh-mcp-client/, 'the client module must be named')
    assert.match(line, /@deepseek-ai\/dsh-mcp-manager\/server/, 'the manager module must be named too')
  }
})
