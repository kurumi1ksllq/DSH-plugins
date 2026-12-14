import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

import { bootPanel, findNode, navigate } from './support/panel-boot.mjs'

/**
 * #531 — the view contract (client foundation, t4).
 *
 * Two things are asserted here, and both are mechanisms rather than looks:
 *
 *  1. **The toolbar is what the current view declared.** The shell renders no
 *     control of its own; every chip, stamp and icon comes from
 *     `view.toolbar(ctx).actions`. So two views have two different toolbars,
 *     and a view that declares nothing renders nothing — which is what makes
 *     "显示已隐藏 only exists on skill surfaces" (D1) a property of the code
 *     instead of a condition somebody has to remember to write.
 *
 *  2. **A view reads the design layer through `ui`.** No view module touches
 *     the ambient token objects or installs styles, and no view module mentions
 *     another view. That is the boundary the layering exists for.
 *
 * Reverse check: re-add `officialToggle`/`hiddenSkillsChip` to the shell's
 * toolbar node, or let one view import another, and this file goes red.
 */

const here = dirname(fileURLToPath(import.meta.url))
const clientDir = join(here, '..', 'client')
const read = (...parts) => readFileSync(join(clientDir, ...parts), 'utf8')

const SNAPSHOT = {
  generatedAt: 1,
  profile: { dir: 'C:/p/desktop', bundles: ['dsh-inventory'] },
  packages: [
    { name: 'dsh-tool-search', version: '0.1.8', declaredBy: ['bundles'], installed: true, loaded: true, orphan: false },
  ],
  rows: [{ id: 'inventory', name: 'dsh-inventory', enabled: true, fiberPhase: 'active', group: false }],
  mcp: [{ entryId: 'mcp-a', server: 'a-server', transport: 'stdio', enabled: true, fiberPhase: 'active', status: 'connected', toolCount: 0, toolNames: [] }],
  skills: [{ name: 'officecli', description: 'Office CLI', source: 'user-dsh', disabled: false, edges: [] }],
  tools: [],
  edges: [],
  workspaces: [],
  counts: { packages: 1, mcp: 1, skills: 1, workspaces: 0 },
  warnings: [],
}

/** Every `data-action` inside the node carrying `data-toolbar="<name>"`. */
function actionsIn(tree, name) {
  const bar = findNode(tree, (node) => node.props?.['data-toolbar'] === name)
  if (bar === null) return null
  const found = []
  const walk = (node) => {
    if (node === null || node === undefined || typeof node !== 'object') return
    if (Array.isArray(node)) {
      for (const child of node) walk(child)
      return
    }
    const id = node.props?.['data-action']
    if (typeof id === 'string') found.push(id)
    for (const child of node.children ?? []) walk(child)
  }
  for (const child of bar.children ?? []) walk(child)
  return found
}

/** Every `data-action` inside the nav bar (the `kind: 'icon'` actions). */
function navActions(tree) {
  const nav = findNode(tree, (node) => String(node.props?.className ?? '').includes('inv-nav'))
  assert.ok(nav, 'no nav bar in the tree')
  const found = []
  const walk = (node) => {
    if (node === null || node === undefined || typeof node !== 'object') return
    if (Array.isArray(node)) {
      for (const child of node) walk(child)
      return
    }
    const id = node.props?.['data-action']
    if (typeof id === 'string') found.push(id)
    for (const child of node.children ?? []) walk(child)
  }
  for (const child of nav.children ?? []) walk(child)
  return found
}

const live = (url) => {
  const text = String(url)
  if (text.startsWith('/inventory/sync')) return { ok: true, status: 200, json: async () => ({ rows: [], counts: {}, state: {}, capabilities: {}, manifest: null }) }
  if (text.startsWith('/prompt-inject')) return { ok: true, status: 200, json: async () => ({ text: '' }) }
  if (text.startsWith('/websearch-failover/api')) return { ok: true, status: 200, json: async () => ({ ok: true, providers: [] }) }
  if (text.startsWith('/credential-vault/api')) return { ok: true, status: 200, json: async () => ({ ok: true, entries: [], records: [] }) }
  return null
}

/** One view's control-row actions, re-rendered from a fresh boot. */
async function toolbarOf(view, railLabel) {
  const panel = await bootPanel({ snapshot: structuredClone(SNAPSHOT), version: 'vc-' + view, get: live })
  if (railLabel !== null) await navigate(panel, railLabel)
  return { controls: actionsIn(panel.tree(), 'controls'), nav: navActions(panel.tree()) }
}

test('#531 工具栏只含当前视图声明的动作，两个视图互不相交', async () => {
  const overview = await toolbarOf('global', null)
  const providers = await toolbarOf('providers', 'Web 搜索提供方')

  // The overview is a snapshot view: it declares the refresh icon (rendered in
  // the nav bar) — and NO chip, and since #532 no stamp either (the generated-at
  // text moved into the hero row, which the shell places). Since t5 (D1/D2) the two filters
  // belong to the sections they filter: 显示官方条目 to the packages section,
  // 显示已隐藏 to the skills section (and to the workspace detail's skills
  // section). A page toolbar chip belongs to every block below it, which is how
  // it used to show up on the workspace list and the sync page.
  assert.deepEqual(overview.controls, [], 'the overview page toolbar must declare no chip or stamp of its own')
  assert.ok(overview.nav.includes('refresh'), 'the overview must declare the refresh action')

  // The providers view is a live view: it has no snapshot chrome at all, so its
  // toolbar declares NOTHING. This is the assertion that a shell-held chip
  // cannot hide behind: the old shell rendered one for every view.
  assert.deepEqual(providers.controls, [], 'the providers view must not inherit any chip')
  assert.deepEqual(providers.nav, [], 'the providers view must not declare a snapshot refresh')

  // Disjoint, and neither is "everything minus a blocklist".
  const shared = overview.controls.filter((id) => providers.controls.includes(id))
  assert.deepEqual(shared, [], 'two views share toolbar actions they each did not declare: ' + shared.join(','))
  assert.ok(overview.controls.length + overview.nav.length > 0, 'the overview declares nothing at all')
})

test('#531 隐藏技能 chip 由视图声明，壳里没有硬编码任何 chip', async () => {
  const shell = read('20-shell', '20-panel.js')
  // The shell must not name the chip classes or build one: `inv-chip` lives in
  // the Chip primitive (10-design/20-primitives.js) only.
  assert.doesNotMatch(shell, /inv-chip/, 'the shell still builds a chip itself')
  assert.doesNotMatch(shell, /inv-seg-btn/, 'the shell still builds a segmented button itself')
  assert.doesNotMatch(shell, /hiddenSkillsChip/, 'the shell still decides about the hidden-skills chip')
  assert.match(shell, /viewOf\(view\)/, 'the shell must resolve the current view declaration')
  assert.match(shell, /current\.toolbar\(viewCtx\)/, 'the toolbar model must come from the view')

  // A hidden skill is declared by the overview (a skill surface) …
  const overview = read('30-views', '10-overview.js')
  assert.match(overview, /id: 'hiddenSkills'/, 'the overview must declare the hidden-skills chip')
  // … and by the workspace views, which list skill counts; t5 moves it into the
  // skills section there too (D1).
  const workspaces = read('30-views', '20-workspaces.js')
  assert.match(workspaces, /id: 'hiddenSkills'/, 'the workspace views must declare the chip they render')
  // The live/sync views are not skill surfaces at all.
  for (const file of ['30-sync.js', '40-vault.js', '50-providers.js', '60-prompt.js']) {
    assert.doesNotMatch(read('30-views', file), /hiddenSkills/, `${file} declares a skills chip it must not have`)
  }
})

test('#531 视图不引用别的视图，也不碰全局样式层', () => {
  const files = readdirSync(join(clientDir, '30-views')).filter((name) => name.endsWith('.js'))
  assert.ok(files.length >= 6, 'the view layer is missing: ' + files.join(','))
  const viewNames = ['globalView', 'workspacesView', 'workspaceView', 'syncView', 'providersView', 'promptView', 'credentialsView']

  for (const file of files) {
    const text = read('30-views', file)
    // Cross-view imports: a view may not name another view's declaration.
    const own = { '10-overview.js': 'globalView', '20-workspaces.js': ['workspacesView', 'workspaceView'], '30-sync.js': 'syncView', '40-vault.js': 'credentialsView', '50-providers.js': 'providersView', '60-prompt.js': 'promptView', '70-update.js': null }[file]
    const ownNames = own === null ? [] : Array.isArray(own) ? own : [own]
    for (const name of viewNames) {
      if (ownNames.includes(name)) continue
      assert.doesNotMatch(text, new RegExp(`\\b${name}\\b`), `${file} references another view (${name})`)
    }
    // The design layer arrives as `ui`; the ambient style objects are shell-only.
    assert.doesNotMatch(text, /\binstallStyles\b/, `${file} installs styles (shell-only)`)
    assert.doesNotMatch(text, /\bSTYLES\b/, `${file} reads the stylesheet (shell-only)`)
    if (/\bS\.[A-Za-z]/.test(text)) {
      assert.match(text, /ui\b/, `${file} uses S. without receiving the design layer through ui`)
      assert.match(text, /const \{[^}]*\bS\b[^}]*\} = (props\.|ctx\.)?ui/, `${file} must destructure S from ui`)
    }
  }
})
