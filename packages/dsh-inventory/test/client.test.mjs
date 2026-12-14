import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { makeReactRuntime } from './support/react-runtime.mjs'


/**
 * Browser-half smoke test.
 *
 * `client.js` runs inside the DSH web app against `window.__ModuleLoader__` and
 * React. This test supplies a minimal hooks runtime, a stub module loader and a
 * stub Cordis context, so a broken registration or a render-time exception is
 * caught without opening a browser.
 */

const SNAPSHOT = {
  generatedAt: 1,
  profile: { dir: 'C:/p/desktop', bundles: ['dsh-inventory'] },
  packages: [
    { name: 'dsh-tool-search', version: '0.1.8', declaredBy: ['dependencies', 'bundles'], installed: true, loaded: true, orphan: false },
    { name: 'dsh-websearch-failover', declaredBy: ['bundles'], installed: false, loaded: false, orphan: true },
    { name: 'dsh-doublecheck', version: '0.9.29', declaredBy: ['dependencies'], installed: true, loaded: false, orphan: false, rowless: true },
  ],
  rows: [
    { id: 'inventory', name: 'dsh-inventory', enabled: true, fiberPhase: 'active', group: false },
    { id: 'mcp-officecli', name: '@deepseek-ai/dsh-mcp-client', enabled: true, fiberPhase: 'active', group: false, config: { serverName: 'officecli' } },
  ],
  mcp: [
    { entryId: 'mcp-officecli', server: 'officecli', transport: 'stdio', enabled: true, fiberPhase: 'active', status: 'connected', toolCount: 1, toolNames: ['mcp__officecli__officecli'] },
  ],
  skills: [
    {
      name: 'officecli',
      description: 'Office CLI',
      source: 'user-dsh',
      disabled: false,
      edges: [
        { skill: 'officecli', id: 'mcp__officecli__officecli', kind: 'tool', confidence: 'high', evidence: { sources: ['static'], count: 0, sample: 'use mcp__officecli__officecli' } },
        { skill: 'officecli', id: 'officecli', kind: 'mcp-server', confidence: 'medium', evidence: { sources: ['static', 'session'], count: 4, sample: 'officecli docx' } },
      ],
    },
    { name: 'office-docx', description: 'stub', source: 'user-dsh', disabled: true, edges: [] },
  ],
  tools: [
    { name: 'read', descLen: 10, deferred: false, owner: { kind: 'builtin', ref: 'deepseek-harness' } },
    { name: 'tool_search', descLen: 10, deferred: false, owner: { kind: 'plugin', ref: 'dsh-tool-search' } },
    { name: 'mcp__officecli__officecli', descLen: 10, deferred: true, owner: { kind: 'mcp', ref: 'officecli' } },
  ],
  edges: [
    { skill: 'officecli', id: 'mcp__officecli__officecli', kind: 'tool', confidence: 'high', evidence: { sources: ['static'], count: 0, sample: 'x' } },
  ],
  counts: { packages: 3, orphanPackages: 1, rows: 2, mcp: 1, mcpConnected: 1, skills: 2, shadowedSkills: 1, tools: 3, edges: 1 },
  warnings: [{ code: 'orphan-package', message: 'dsh-websearch-failover missing' }],
}


function textOf(node) {
  if (node === null || node === undefined || node === false) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join(' ')
  return textOf(node.children)
}

/** Depth-first search for a node matching a predicate. */
function findNode(node, predicate) {
  if (node === null || node === undefined || typeof node !== 'object') return null
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = findNode(child, predicate)
      if (hit !== null) return hit
    }
    return null
  }
  if (predicate(node)) return node
  for (const child of node.children ?? []) {
    const hit = findNode(child, predicate)
    if (hit !== null) return hit
  }
  return null
}

/** Expand function components into their rendered element tree. */
function resolveTree(node) {
  if (node === null || node === undefined || typeof node !== 'object') return node
  if (Array.isArray(node)) return node.map(resolveTree)
  if (typeof node.type === 'function') return resolveTree(node.type({ ...node.props, children: node.children }))
  return { ...node, children: (node.children ?? []).map(resolveTree) }
}

/** Depth-first walk with parent tracking. */
function eachNode(node, visit, parent = null) {
  if (node === null || node === undefined || typeof node !== 'object') return
  if (Array.isArray(node)) {
    for (const child of node) eachNode(child, visit, parent)
    return
  }
  visit(node, parent)
  for (const child of node.children ?? []) eachNode(child, visit, node)
}

/** The direct parent node of `target`, or null. */
function findParent(node, target) {
  let hit = null
  eachNode(node, (candidate, parent) => {
    if (hit === null && candidate === target) hit = parent
  })
  return hit
}

test('client registers a sidebar entry plus a main panel and renders both states', async () => {
  const { React, render } = makeReactRuntime()
  let loaded = null
  globalThis.window = {
    __ModuleLoader__: {
      load(definition) {
        loaded = definition
      },
    },
  }

  await import(new URL('../client.js', import.meta.url).href)
  assert.ok(loaded, 'client module did not call __ModuleLoader__.load')
  assert.equal(loaded.id, 'dsh-inventory')

  const module = loaded.factory((specifier) => {
    assert.equal(specifier, 'react')
    return React
  })
  assert.deepEqual(module.inject, ['slots', 'locale', 'layout'])

  const dictionary = {}
  const injections = []
  const registrations = []
  const selected = []
  const ctx = {
    effect(fn) {
      return fn()
    },
    locale: {
      register(namespace, dict) {
        Object.assign(dictionary, dict.zh)
        return () => {}
      },
      bind() {
        return (key) => dictionary[key] ?? key
      },
    },
    layout: {
      selectPanel(value) {
        selected.push(value)
      },
    },
    slots: {
      inject(name, factory) {
        injections.push({ name, factory })
      },
      register(spec, component) {
        registrations.push({ spec, component })
        return () => {}
      },
    },
  }
  module.apply(ctx)

  // A sidebar entry and its main panel, keyed together so selecting one routes
  // the shell to the other.
  // Two for this panel's own UI, two for the Plugins page's detail slots
  // (issue #45): the update button and its "update available" tag.
  assert.equal(injections.length, 4)
  assert.deepEqual(injections.map((injection) => injection.name), [
    'sidebar.panellist',
    'main',
    'plugins.detail.actions',
    'plugins.detail.badge',
  ])
  for (const injection of injections) injection.factory()
  assert.equal(registrations.length, 4)

  const sidebar = registrations.find((entry) => entry.spec.name === 'sidebar.panellist')
  const main = registrations.find((entry) => entry.spec.name === 'main')
  assert.ok(sidebar, 'sidebar entry not registered')
  assert.ok(main, 'main panel not registered')
  assert.equal(sidebar.spec.id, 'inventory')
  assert.equal(sidebar.spec.label(), '工具管理')
  assert.equal(main.spec.key, 'inventory')

  const injected = main.spec.inject()
  assert.equal(typeof injected.t, 'function')
  assert.equal(typeof injected.back, 'function')
  // Back returns to the conversation instead of leaving the shell on a dead panel.
  injected.back()
  assert.deepEqual(selected, [null])

  // loading state: no fetch has resolved yet.
  const requested = []
  globalThis.fetch = async (url) => {
    requested.push(String(url))
    return { ok: true, json: async () => SNAPSHOT }
  }
  const loadingTree = render(main.component, injected)
  assert.match(textOf(loadingTree), /正在汇总|loading/)
  // First load rides the host's 15s cache; only an explicit refresh forces recompute.
  assert.equal(requested.length, 1)
  assert.doesNotMatch(requested[0], /refresh=1/)

  // ready state: the effect's fetch resolves, then a re-render picks up data.
  await new Promise((resolve) => setTimeout(resolve, 0))
  const readyTree = render(main.component, injected)
  const text = textOf(readyTree)
  assert.match(text, /dsh-websearch-failover/)
  assert.match(text, /officecli/)
  assert.match(text, /未安装|orphan|missing/)
  assert.match(text, /dsh-websearch-failover missing/)
  // A bundle composed of sub-rows says so instead of implying it never loaded.
  // The badge is a function component, so under the per-component harness
  // (issue #93) it resolves fully and only its rendered text exists in the
  // tree; the structural anchor is the rowless package's name on the same row.
  const rowlessRow = findNode(readyTree, (node) => textOf(node).includes('dsh-doublecheck') && textOf(node).includes('无自身加载行'))
  assert.ok(rowlessRow, 'the rowless package row must carry its explanatory badge')

  // The refresh button is the only path that bypasses the cache.
  const button = findNode(readyTree, (node) => node.type === 'button' && (node.props?.['aria-label'] === '刷新' || textOf(node) === '刷新'))
  assert.ok(button, 'refresh button not found')
  button.props.onClick()
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.match(requested[requested.length - 1], /refresh=1/)

  // An MCP row expands into the tools that server contributes (grouped by server).
  const mcpToggle = findNode(readyTree, (node) => textOf(node).includes('officecli') && typeof node.props?.onClick === 'function')
  assert.ok(mcpToggle, 'MCP row is not expandable')
  mcpToggle.props.onClick()
  const expandedTree = render(main.component, injected)
  assert.match(textOf(expandedTree), /mcp__officecli__officecli/)

  // Search filters every section, not just the skills list.
  const input = findNode(expandedTree, (node) => node.type === 'input')
  assert.ok(input, 'search input not found')
  input.props.onChange({ target: { value: 'dsh-tool-search' } })
  const filteredTree = render(main.component, injected)
  const filteredText = textOf(filteredTree)
  assert.match(filteredText, /dsh-tool-search/)
  // The skill card and the orphan package row are filtered out; the warnings
  // block is intentionally unfiltered, so it still names the missing package.
  assert.doesNotMatch(filteredText, /Office CLI/)
  assert.doesNotMatch(filteredText, /dsh-websearch-failover 0|orphan package badge/)
})

test('panel rows stay whole and aligned once a lot is expanded', async () => {
  const { React, render } = makeReactRuntime()
  let loaded = null
  globalThis.window = { __ModuleLoader__: { load: (definition) => (loaded = definition) } }
  await import(new URL('../client.js?v=layout-case', import.meta.url).href)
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

  globalThis.fetch = async () => ({ ok: true, json: async () => SNAPSHOT })
  const injected = main.spec.inject()
  render(main.component, injected)
  await new Promise((resolve) => setTimeout(resolve, 0))
  const tree = resolveTree(render(main.component, injected))

  // The panel's one scroll container is `.inv-scroll` (issue 528 put the glass
  // shell around it: page > stage > body > rail + scroll host, so the host is no
  // longer the outermost node with overflowY).
  const host = findNode(tree, (node) => String(node.props?.className ?? '') === 'inv-scroll')
  assert.ok(host, 'the panel has no scroll host')

  // The scrolling column is the `S.page` div INSIDE the host, not the host itself
  // (and not `.inv-page`, which is the panel root — the background layer).
  // A column flex parent shrinks its children by default; a section that shrinks
  // below its content clips it away (overflow: hidden) and the scrollbar never
  // appears — the reported "expanded everything, cannot scroll" failure.
  const root = findNode(host, (node) => node.props?.style?.maxWidth === '820px')
  assert.ok(root, 'the scroll host does not wrap the content column')
  for (const child of root.children) {
    // Hidden persistent hosts (#509) render `display: none` and take no space,
    // so they cannot shrink anything; only visible children carry the rule.
    if (child.props?.style?.display === 'none' || child.props?.hidden === true) continue
    assert.equal(child.props.style.flexShrink, 0, `root child ${String(child.type)} may shrink and clip its own rows`)
  }

  // Baseline alignment hangs a badge below the text beside it (the badge box is
  // taller than a text line), which reads as misaligned rows.
  eachNode(tree, (node) => {
    assert.notEqual(node.props?.style?.alignItems, 'baseline', `baseline alignment on ${String(node.type)}`)
  })

  // A package without a version must not render a zero-size span: it still eats
  // a gap slot, so rows drift a few pixels apart from their neighbours.
  const nameSpan = findNode(tree, (node) => node.type === 'span' && textOf(node) === 'dsh-websearch-failover')
  assert.ok(nameSpan, 'orphan package row not found')
  const row = findParent(tree, nameSpan)
  assert.ok(row, 'package row not found')
  const emptySpans = row.children.filter((child) => child.type === 'span' && textOf(child) === '')
  assert.equal(emptySpans.length, 0, 'empty version span still occupies a gap slot')
})

test('client renders an error box and a retry button when the snapshot fails', async () => {
  const { React, render } = makeReactRuntime()
  let loaded = null
  globalThis.window = { __ModuleLoader__: { load: (definition) => (loaded = definition) } }
  await import(new URL('../client.js?v=error-case', import.meta.url).href)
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

  globalThis.fetch = async () => {
    throw new Error('boom')
  }
  const injected = main.spec.inject()
  render(main.component, injected)
  await new Promise((resolve) => setTimeout(resolve, 0))
  const tree = render(main.component, injected)
  assert.match(textOf(tree), /boom/)
  assert.match(textOf(tree), /重试|retry/)
})

/**
 * Theme-token guard.
 *
 * --dsw-alias-brand-primary is a *contrast* colour in this design system:
 * #f9fafb in the dark theme, #1f2328 in the light one. Painting a control with
 * it and writing white on top produced a white pill with white text, which
 * showed up as "the selected tab turns all white". Fills use fill tokens.
 */
test('the panel never paints with the contrast token', () => {
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  assert.equal(
    source.includes('--dsw-alias-brand-primary'),
    false,
    'brand-primary is a contrast colour, not a fill: use button-info-fill / ghost-active-fill',
  )
})

/**
 * Snapshot for the two-level workspace navigation tests. One workspace that
 * declares `officecli` (which is also globally mounted), plus:
 *   codegraph  — installed, not declared, not global → switchable on
 *   context7   — globally mounted, not declared → on but locked
 *   proj-skill — linked into the workspace → switchable off
 *   copied-skill — hand-copied directory (linked:false) → on but locked
 *   runtime-skill — registered at runtime: never listed, never counted
 */
function workspaceSnapshot() {
  return {
    ...SNAPSHOT,
    mcp: [
      { entryId: 'mcp-officecli', server: 'officecli', transport: 'stdio', status: 'connected', toolCount: 1, toolNames: [] },
      { entryId: 'mcp-codegraph', server: 'codegraph', transport: 'stdio', command: 'codegraph.exe', status: 'connected', toolCount: 2, toolNames: [] },
      { entryId: 'mcp-context7', server: 'context7', transport: 'http', url: 'https://context7.example/mcp', status: 'connected', toolCount: 2, toolNames: [] },
    ],
    skills: [
      { name: 'codegraph-explore', description: 'graph queries', source: 'user-dsh', edges: [] },
      { name: 'proj-skill', description: 'project skill', source: 'user-dsh', edges: [] },
      { name: 'copied-skill', description: 'hand copied', source: 'project-dsh', edges: [] },
      { name: 'runtime-skill', description: 'runtime only', source: 'runtime', edges: [] },
    ],
    workspaceRegistryAvailable: true,
    globalMcp: ['officecli', 'context7'],
    gateServerNameSuffix: '-ws',
    defaultWorkspaceId: 'ws-1',
    workspaces: [
      {
        id: 'ws-1',
        title: 'Demo Workspace',
        path: 'D:/demo',
        available: true,
        default: true,
        mcp: {
          status: 'ok',
          file: 'D:/demo/.dsh/mcp.json',
          servers: [{ name: 'officecli', mountedAs: 'officecli-ws', transport: 'stdio', detail: 'officecli.exe' }],
        },
        skills: [
          {
            source: 'project-dsh',
            dir: 'D:/demo/.dsh/skills',
            rank: 100,
            exists: true,
            // `linked` is the host's lstat verdict: only links this page created
            // may be switched off; a hand-copied directory must not be.
            skills: [
              { name: 'proj-skill', description: 'project skill', shadowed: false, linked: true },
              { name: 'copied-skill', description: 'hand copied', shadowed: false, linked: false },
            ],
            diagnostics: [],
          },
        ],
        counts: { declared: 1, projectSkills: 2, sharedSkills: 0 },
      },
      {
        id: 'ws-2',
        title: 'Second Workspace',
        path: 'D:/second',
        available: true,
        mcp: { status: 'missing', servers: [] },
        skills: [],
        counts: { declared: 0, projectSkills: 0, sharedSkills: 5 },
      },
    ],
  }
}

/** Boot the panel against `snapshot` and return its render helpers. */
async function bootPanel(snapshot, { version = 'nav-case', post, get } = {}) {
  const { React, render, seedState } = makeReactRuntime()
  let loaded = null
  globalThis.window = { __ModuleLoader__: { load: (definition) => (loaded = definition) } }
  await import(new URL(`../client.js?v=${version}`, import.meta.url).href)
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

  const calls = []
  const state = { post: post ?? (async () => ({ ok: true, status: 200, json: async () => ({ ok: true }) })) }
  globalThis.fetch = async (url, options = {}) => {
    const method = String(options.method ?? 'GET').toUpperCase()
    calls.push({ url: String(url), method, body: options.body })
    if (method === 'POST') return state.post(url, options)
    // The live config panels have their own GET routes; the snapshot stub must
    // not answer them with the snapshot shape.
    if (String(url).startsWith('/credential-vault/api/')) return { ok: true, status: 200, json: async () => ({ ok: true, entries: [], records: [] }) }
    // A per-route GET handler can return a different payload for specific
    // routes (e.g. the sync panel reads /inventory/sync, not the snapshot).
    if (typeof get === 'function') {
      const custom = await get(String(url), options)
      if (custom) return custom
    }
    return { ok: true, status: 200, json: async () => snapshot }
  }

  const injected = main.spec.inject()
  render(main.component, injected)
  await new Promise((resolve) => setTimeout(resolve, 0))
  const tree = () => resolveTree(render(main.component, injected))
  return { calls, tree, seedState, setPost: (impl) => (state.post = impl) }
}

/** The row whose own name span is exactly `name`. */
function rowOf(node, name) {
  return findNode(node, (candidate) => {
    if (candidate.props?.style?.minHeight !== '56px') return false
    return findNode(candidate, (child) => child.type === 'span' && textOf(child) === name) !== null
  })
}

/** The `role="switch"` button inside a row. */
function switchIn(row) {
  return (row?.children ?? []).find((child) => child.type === 'button' && child.props?.role === 'switch') ?? null
}

/** Every switch in the tree. */
function switchesIn(tree) {
  const found = []
  eachNode(tree, (node) => {
    if (node.props?.role === 'switch') found.push(node)
  })
  return found
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

/**
 * issue 528: the glass is a stylesheet surface now, not an inline one.
 *
 * Before this issue every card painted its own gradient + 13% border + inset
 * highlight inline, which is why `backdrop-filter` had to be banned: on a flat
 * panel background it blurred nothing and its saturate() made every child glow.
 * The liquid-glass recipe needs the opposite — a real backdrop behind the pane
 * (the `.inv-backdrop` aurora), a `contrast()` parent (`.inv-stage`), and two
 * pseudo-elements — and none of those can be expressed inline.
 *
 * So the contract is: a card carries `inv-card inv-glass`, and it declares NO
 * surface inline. Dropping the class, or putting the surface back inline (where
 * it would outrank the pseudo-elements and the media queries), turns this red.
 */
function assertGlassCard(card) {
  const classes = String(card.props?.className ?? '')
  assert.match(classes, /inv-card/, 'a card must stay marked with inv-card')
  assert.match(classes, /inv-glass/, 'a card must carry inv-glass: the surface lives in the stylesheet')
  const style = card.props?.style ?? {}
  for (const property of ['background', 'backgroundColor', 'border', 'boxShadow', 'borderRadius', 'backdropFilter', 'WebkitBackdropFilter']) {
    assert.equal(
      style[property],
      undefined,
      `the glass surface must stay in the stylesheet, but the card declares inline ${property}`,
    )
  }
}

/**
 * Every card that is actually shown. `hidden` hosts (#509) keep their instance
 * mounted for state, so a raw walk would count cards from views the user is not
 * looking at.
 */
function visibleCards(tree) {
  const found = []
  const walk = (node) => {
    if (node === null || node === undefined || typeof node !== 'object') return
    if (Array.isArray(node)) {
      for (const child of node) walk(child)
      return
    }
    if (node.props?.hidden === true) return
    if (String(node.props?.className ?? '').includes('inv-card')) found.push(node)
    for (const child of node.children ?? []) walk(child)
  }
  walk(tree)
  return found
}

/** Walk only what the user can see: a hidden host keeps other views mounted. */
function eachVisibleNode(node, visit) {
  if (node === null || node === undefined || typeof node !== 'object') return
  if (Array.isArray(node)) {
    for (const child of node) eachVisibleNode(child, visit)
    return
  }
  if (node.props?.hidden === true) return
  visit(node)
  for (const child of node.children ?? []) eachVisibleNode(child, visit)
}

/**
 * Two-level navigation: the 工作区 tab lists workspaces as cards (no rows, no
 * switches), a card opens the detail page, and the back link returns to the
 * list. Folding is gone — the list is short because it only holds titles.
 */
test('workspace tab lists workspaces, opens a detail page, and goes back', async () => {
  const { tree } = await bootPanel(workspaceSnapshot(), { version: 'nav-case' })

  // 总览 is the default tab: its MCP rows carry the global switch now. The
  // workspace list below must still render no switches.
  const overviewSwitches = switchesIn(tree())
  assert.ok(overviewSwitches.length > 0, 'overview must render switches')
  for (const node of overviewSwitches) {
    assert.equal(typeof node.props['aria-label'], 'string', 'every overview switch must be named after its row')
  }

  findNode(tree(), (node) => node.type === 'button' && node.props?.['aria-label'] === '工作区').props.onClick()

  let current = tree()
  assert.match(textOf(current), /Demo Workspace/, 'workspace card missing')
  assert.match(textOf(current), /D:\/demo/, 'workspace path missing from the card')
  assert.match(textOf(current), /MCP 1/, 'declared MCP count missing')
  assert.match(textOf(current), /技能 2\/3/, 'the card must read like the page: how many are on, out of all')
  // The list is a list: no rows and no switches leak into it.
  assert.equal(findNode(current, (node) => node.props?.role === 'switch'), null, 'the list must not render switches')
  assert.doesNotMatch(textOf(current), /officecli/, 'the list must not render MCP rows')

  // The whole card is the click target.
  findNode(current, (node) => node.props?.role === 'button' && textOf(node).includes('Demo Workspace')).props.onClick()

  current = tree()
  assert.match(textOf(current), /MCP 服务器/, 'detail page has no MCP section')
  assert.match(textOf(current), /技能/, 'detail page has no skills section')
  assert.match(textOf(current), /officecli/)
  assert.match(textOf(current), /proj-skill/)
  assert.ok(
    findNode(current, (node) => node.type === 'button' && textOf(node).includes('工作区列表')),
    'detail page has no back link',
  )
  assert.equal(switchesIn(current).length > 0, true, 'detail rows have no switches')

  // Back to the list.
  findNode(current, (node) => node.type === 'button' && textOf(node).includes('工作区列表')).props.onClick()
  current = tree()
  assert.match(textOf(current), /Demo Workspace/)
  assert.equal(findNode(current, (node) => node.props?.role === 'switch'), null, 'back must return to the list')
})

/**
 * Switch semantics. The panel must post the documented contract to
 * `/inventory/workspace`, force a snapshot reload afterwards (the host drops its
 * cache on write), keep every switch disabled while one request is in flight,
 * and leave locked rows alone.
 *
 * Locked means "the global switch owns this row": a globally mounted server is
 * already available in every workspace, so a workspace switch could not change
 * the outcome. The fixture mounts `officecli` and `context7` globally and the
 * demo workspace also declares `officecli` — that row stays locked and is
 * flagged as a duplicate mount.
 */
test('workspace detail switches POST the contract and respect locked rows', async () => {
  const panel = await bootPanel(workspaceSnapshot(), { version: 'switch-case' })
  const { tree, calls } = panel

  findNode(tree(), (node) => node.type === 'button' && node.props?.['aria-label'] === '工作区').props.onClick()
  findNode(tree(), (node) => node.props?.role === 'button' && textOf(node).includes('Demo Workspace')).props.onClick()

  let current = tree()
  // Switchable rows carry a switch named after the row; locked rows state why
  // instead of offering a disabled switch that still reads as "on".
  for (const name of ['codegraph', 'proj-skill']) {
    const row = rowOf(current, name)
    assert.ok(row, `row for ${name} is missing`)
    assert.ok(switchIn(row), `row for ${name} has no switch`)
    assert.equal(switchIn(row).props['aria-label'], name, 'the switch must be named after its row')
  }
  for (const name of ['officecli', 'context7', 'copied-skill']) {
    const row = rowOf(current, name)
    assert.ok(row, `row for ${name} is missing`)
    assert.equal(switchIn(row), null, `row for ${name} must not offer a switch`)
  }
  // A runtime registration has no directory and nothing on disk: it is not a
  // skill this page can show or count.
  assert.equal(rowOf(current, 'runtime-skill'), null, 'runtime skills must never be listed')

  // Global and not declared: already available to every workspace, nothing to
  // switch off — the row says so instead of relying on a disabled state.
  const globalRow = rowOf(current, 'context7')
  assert.match(textOf(globalRow), /全局已挂载/, 'a global server must be flagged')
  assert.match(textOf(globalRow), /对所有工作区生效/, 'a global server must say why it is locked')

  // Declared: locked too, because the global row already mounts it everywhere.
  // The two instances both mount (`-ws` suffix), so this row also warns.
  const declaredRow = rowOf(current, 'officecli')
  assert.equal(switchIn(declaredRow), null, 'a globally mounted server must not offer a workspace switch')
  assert.match(textOf(declaredRow), /全局已挂载/)
  assert.match(textOf(declaredRow), /重复挂载/, 'a global server also declared here must warn about the duplicate mount')

  // Installed, not declared, not global: off and switchable.
  assert.equal(switchIn(rowOf(current, 'codegraph')).props['aria-checked'], 'false')
  assert.equal(switchIn(rowOf(current, 'codegraph')).props.disabled, false)

  // Hand-copied directory: assigned but not ours to unlink.
  const copiedRow = rowOf(current, 'copied-skill')
  assert.equal(switchIn(copiedRow), null, 'a non-link skill must not offer a switch')
  assert.match(textOf(copiedRow), /非本页链接/)
  assert.match(textOf(copiedRow), /手工复制/)

  // Runtime registration: no directory, so it cannot be switched on — and it is
  // not listed at all.
  assert.equal(rowOf(current, 'runtime-skill'), null, 'a runtime skill must not be listed')

  // The MCP header splits the two owners: what this workspace declared vs what
  // is mounted for everyone. A locked row is counted once, in the global number.
  const mcpHeader = findNode(
    current,
    (node) => node.type === 'button' && node.props?.['aria-expanded'] !== undefined && textOf(node).includes('MCP 服务器'),
  )
  assert.ok(mcpHeader, 'MCP section header missing')
  assert.match(textOf(mcpHeader), /全局 2/, 'globally mounted servers must be counted apart')

  // Switching an unassigned server on: POST, then a forced snapshot reload.
  let release
  panel.setPost(
    () =>
      new Promise((resolve) => {
        release = () => resolve({ ok: true, status: 200, json: async () => ({ ok: true }) })
      }),
  )
  const getsBefore = calls.filter((call) => call.method === 'GET').length
  switchIn(rowOf(current, 'codegraph')).props.onClick()
  await tick()

  current = tree()
  const allSwitches = switchesIn(current)
  assert.ok(allSwitches.length > 0, 'no switches rendered')
  for (const node of allSwitches) {
    assert.equal(node.props.disabled, true, 'every switch must be disabled while one request is in flight')
  }

  const addPost = calls.find((call) => call.method === 'POST')
  assert.ok(addPost, 'no POST was issued')
  assert.equal(addPost.url, '/inventory/workspace')
  assert.deepEqual(JSON.parse(addPost.body), { workspace: 'D:/demo', kind: 'mcp', action: 'add', name: 'codegraph' })

  release()
  await tick()
  await tick()
  assert.ok(
    calls
      .filter((call) => call.method === 'GET')
      .slice(getsBefore)
      .some((call) => call.url.includes('refresh=1')),
    'a successful write must force a snapshot reload',
  )

  // Switching a linked project skill off sends action: remove.
  panel.setPost(async () => ({ ok: true, status: 200, json: async () => ({ ok: true }) }))
  current = tree()
  switchIn(rowOf(current, 'proj-skill')).props.onClick()
  await tick()
  const posts = calls.filter((call) => call.method === 'POST')
  assert.equal(posts.length, 2, 'one POST per switch click')
  assert.deepEqual(JSON.parse(posts[1].body), { workspace: 'D:/demo', kind: 'skill', action: 'remove', name: 'proj-skill' })

  // A rejected write shows the host's message in a dismissible bar.
  panel.setPost(async () => ({ ok: false, status: 409, json: async () => ({ ok: false, error: '写不进去' }) }))
  current = tree()
  switchIn(rowOf(current, 'codegraph')).props.onClick()
  await tick()
  current = tree()
  const failedText = textOf(current)
  assert.match(failedText, /写不进去/, 'host error message is not rendered')
  assert.match(failedText, /操作失败/, 'error bar has no heading')
  const dismiss = findNode(current, (node) => node.type === 'button' && textOf(node) === '关闭')
  assert.ok(dismiss, 'error bar is not dismissible')
  dismiss.props.onClick()
  assert.doesNotMatch(textOf(tree()), /写不进去/, 'dismissing the error bar must clear it')
})

/**
 * Layout contract on the detail page: the panel is the only scroll container, its
 * children never shrink, rows separate with a hairline (no nested boxes), and the
 * switch is a pill control rather than a container.
 */
test('workspace detail keeps rows on hairlines and the panel scrollable', async () => {
  const { tree } = await bootPanel(workspaceSnapshot(), { version: 'hierarchy-case' })

  findNode(tree(), (node) => node.type === 'button' && node.props?.['aria-label'] === '工作区').props.onClick()
  findNode(tree(), (node) => node.props?.role === 'button' && textOf(node).includes('Demo Workspace')).props.onClick()

  const current = tree()
  // The panel's one scroll container is `.inv-scroll` (issue 528).
  const root = findNode(current, (node) => String(node.props?.className ?? '') === 'inv-scroll')
  assert.ok(root, 'the panel has no scroll host')
  for (const child of root.children) {
    assert.equal(child.props.style.flexShrink, 0, `root child ${String(child.type)} may shrink and clip its own rows`)
  }

  // Baseline alignment hangs a badge below the text beside it.
  eachNode(current, (node) => {
    assert.notEqual(node.props?.style?.alignItems, 'baseline', `baseline alignment on ${String(node.type)}`)
  })

  // Inside a grouped card, nesting is rows and controls only: no second bordered
  // container. Pills (badges, switches) are controls, not containers.
  const cards = []
  eachNode(current, (node) => {
    const style = node.props?.style
    // Cards are marked by the `inv-card` class. Since issue 528 the surface
    // (border, radius, shadow) lives in the stylesheet under `.inv-glass`, so the
    // class is the only stable marker — an inline border no longer exists.
    const marked = String(node.props?.className ?? '').includes('inv-card')
    if (marked) cards.push(node)
  })
  assert.ok(cards.length >= 2, 'detail page must render both grouped cards')
  for (const card of cards) {
    let nestedBoxes = 0
    // Visible nodes only: the hidden persistent hosts (#509) keep the sync and
    // credential forms mounted, and those forms live in their own cards.
    for (const child of card.children) {
      eachVisibleNode(child, (node) => {
        // Form controls are controls, not containers: a bordered input inside a
        // card is the field itself, not a nested box.
        if (node.type === 'input' || node.type === 'select' || node.type === 'textarea') return
        const style = node.props?.style
        if (style === undefined || style === null) return
        if (typeof style.border === 'string' && style.border !== 'none' && style.borderRadius !== '999px' && style.height !== '31px') nestedBoxes += 1
      })
    }
    assert.equal(nestedBoxes, 0, `no bordered container may nest inside a grouped card, found ${nestedBoxes}`)
  }

  // The switch is a 51×31 iOS track with a round knob. Its radius moved into
  // the stylesheet (`.inv-switch`) when the radius scale was unified, so the
  // inline check covers the size and the stylesheet check covers the shape.
  const control = switchIn(rowOf(current, 'codegraph'))
  assert.ok(control, 'switch missing on the detail page')
  assert.equal(control.props.style.width, '51px')
  assert.equal(control.props.style.height, '31px')

  // Rows must separate with a hairline, never a box.
  let boxedRows = 0
  eachNode(current, (node) => {
    const style = node.props?.style
    if (style?.borderBottom === undefined && typeof style?.border === 'string' && style?.padding === '6px 8px') {
      boxedRows += 1
    }
  })
  assert.equal(boxedRows, 0, 'list rows must not be drawn as boxes')
})

test('expandable rows answer the keyboard and expose aria-expanded', async () => {
  const { tree } = await bootPanel(SNAPSHOT, { version: 'keyboard-case' })
  let current = tree()

  // A native button: the browser fires click on Enter/Space, so the panel must
  // not also handle the key itself (that would toggle twice).
  const header = findNode(
    current,
    (node) => node.type === 'button' && node.props?.['aria-expanded'] !== undefined && textOf(node).includes('插件包'),
  )
  assert.ok(header, 'no expandable section header')
  assert.equal(header.props['aria-expanded'], 'true')
  assert.equal(header.props.onKeyDown, undefined, 'a native button must not double-handle Enter')
  header.props.onClick()
  current = tree()
  const collapsed = findNode(
    current,
    (node) => node.type === 'button' && node.props?.['aria-expanded'] !== undefined && textOf(node).includes('插件包'),
  )
  assert.equal(collapsed.props['aria-expanded'], 'false', 'the header must collapse')

  // The MCP row is a div with role=button, so it has to handle Enter itself.
  const row = findNode(
    current,
    (node) => node.props?.role === 'button' && node.props?.['aria-expanded'] === 'false' && textOf(node).includes('officecli'),
  )
  assert.ok(row, 'MCP row is not an expandable button')
  assert.equal(typeof row.props.onKeyDown, 'function', 'a div row must handle its own keys')
  row.props.onKeyDown({ key: 'Enter', preventDefault() {} })
  assert.match(textOf(tree()), /mcp__officecli__officecli/, 'Enter must expand the row')
})

test('workspace detail search narrows rows and keeps the section headers', async () => {
  const { tree } = await bootPanel(workspaceSnapshot(), { version: 'detail-search-case' })
  findNode(tree(), (node) => node.type === 'button' && node.props?.['aria-label'] === '工作区').props.onClick()
  findNode(tree(), (node) => node.props?.role === 'button' && textOf(node).includes('Demo Workspace')).props.onClick()

  let current = tree()
  const input = findNode(current, (node) => node.type === 'input' && node.props?.['aria-label'] === '搜索 MCP 与技能')
  assert.ok(input, 'detail page has no search field')
  input.props.onChange({ target: { value: 'proj' } })

  current = tree()
  const text = textOf(current)
  assert.match(text, /proj-skill/)
  assert.doesNotMatch(text, /codegraph/)
  assert.match(text, /MCP 服务器/, 'filtering must not drop the section headers')
})

test('the workspace card reads 已开启/总数 for the same set the detail page lists', async () => {
  const { tree } = await bootPanel(workspaceSnapshot(), { version: 'shared-count-case' })
  findNode(tree(), (node) => node.type === 'button' && node.props?.['aria-label'] === '工作区').props.onClick()
  // Both cards report "on/total" over the merged set (installed ∪ own), even a
  // workspace whose own roots are empty: shared skills are not reported as zero.
  const cards = []
  eachNode(tree(), (node) => {
    if (node.props?.role === 'button' && /Workspace/.test(textOf(node))) cards.push(textOf(node))
  })
  assert.equal(cards.length, 2, 'workspace cards missing')
  for (const card of cards) assert.match(card, /技能 \d\/3/, `card does not read on/total: ${card}`)
  // Demo links two of the three; the fixture's installed skills carry no `global`
  // flag, so the second workspace has nothing switched on.
  assert.match(cards.find((card) => card.includes('Demo')), /技能 2\/3/)
  assert.match(cards.find((card) => card.includes('Second')), /技能 0\/3/)

  const input = findNode(tree(), (node) => node.type === 'input' && node.props?.['aria-label'] === '搜索工作区')
  assert.ok(input, 'the workspace list has no search field')
  input.props.onChange({ target: { value: 'second' } })
  const filtered = textOf(tree())
  assert.match(filtered, /Second Workspace/)
  assert.doesNotMatch(filtered, /Demo Workspace/, 'the list filter must narrow the rows')
})

// ---- global MCP / skill switches on the overview -------------------------

function mcpRow(server, overrides = {}) {
  return {
    entryId: `mcp-${server}`,
    server,
    transport: 'stdio',
    status: 'connected',
    toolCount: 1,
    toolNames: [],
    enabled: true,
    toggleable: true,
    disabledReason: null,
    ...overrides,
  }
}

function skillRow(name, overrides = {}) {
  return {
    name,
    description: `${name} fixture`,
    source: 'user-dsh',
    disabled: false,
    global: true,
    toggleable: true,
    disabledReason: null,
    edges: [],
    ...overrides,
  }
}

/** Overview fixture: unsorted, half enabled, with the global toggle capability on. */
function toggleSnapshot({ mcp, skills, globalToggle } = {}) {
  const mcpRows =
    mcp ?? [
      mcpRow('zeta', { enabled: false }),
      mcpRow('alpha', { enabled: true }),
      mcpRow('beta', { enabled: false }),
      mcpRow('gamma', { enabled: true }),
    ]
  const skillRows =
    skills ?? [
      skillRow('s-zulu', { disabled: false }),
      skillRow('s-alpha', { disabled: true }),
      skillRow('s-bravo', { disabled: false }),
      skillRow('s-yankee', { disabled: true }),
    ]
  return {
    ...SNAPSHOT,
    globalToggle: globalToggle ?? { mcp: true, skill: true },
    mcp: mcpRows,
    skills: skillRows,
    // #516: the stats card now reads the server's pre-filter counts, so the
    // fixture has to keep them consistent with the arrays it actually provides.
    counts: { ...SNAPSHOT.counts, mcp: mcpRows.length, skills: skillRows.length },
  }
}

/** The switch named after `label`, anywhere in the tree. */
function switchNamed(tree, label) {
  return findNode(tree, (node) => node.props?.role === 'switch' && node.props['aria-label'] === label)
}

/** Open the 技能 section on the overview and return the re-rendered tree. */
function openSkillSection(panel) {
  const header = findNode(
    panel.tree(),
    (node) => node.type === 'button' && node.props?.['aria-expanded'] !== undefined && textOf(node).includes('技能'),
  )
  assert.ok(header, 'skills section header missing')
  header.props.onClick()
  return panel.tree()
}

test('overview sorts enabled MCP servers and skills above disabled ones', async () => {
  const panel = await bootPanel(toggleSnapshot(), { version: 'global-sort-case' })
  const current = openSkillSection(panel)

  const labels = switchesIn(current).map((node) => node.props['aria-label'])
  assert.deepEqual(labels, [
    // enabled first (alpha, gamma), then disabled (beta, zeta); name ascending inside each group
    'alpha',
    'gamma',
    'beta',
    'zeta',
    // skills: model-invocable first (s-bravo, s-zulu), then shadowed (s-alpha, s-yankee)
    's-bravo',
    's-zulu',
    's-alpha',
    's-yankee',
  ])
})

test('one skill hides from its own row and the chip in the controls brings it back', async () => {
  const panel = await bootPanel(toggleSnapshot(), { version: 'hide-skill-case' })
  openSkillSection(panel)

  const hideButton = (name) =>
    findNode(panel.tree(), (node) => node.type === 'button' && node.props?.['aria-label'] === `隐藏此技能 ${name}`)
  const rowOfSkill = (name) => findNode(panel.tree(), (node) => node.props?.role === 'switch' && node.props['aria-label'] === name)

  assert.ok(rowOfSkill('s-zulu'), 's-zulu row missing before hiding')
  hideButton('s-zulu').props.onClick({ stopPropagation() {} })

  // Only that row is gone; its neighbour and the section itself stay.
  assert.equal(rowOfSkill('s-zulu'), null, 'the hidden skill is still listed')
  assert.ok(rowOfSkill('s-bravo'), 'hiding one skill must not drop the others')
  assert.ok(findNode(panel.tree(), (node) => node.type === 'button' && node.props?.['aria-expanded'] !== undefined && textOf(node).includes('技能')), 'the section must stay')

  // The chip says how many are hidden and reveals them, dimmed with an unhide button.
  const chip = findNode(panel.tree(), (node) => node.type === 'button' && textOf(node) === '显示已隐藏 1')
  assert.ok(chip, 'the controls do not offer to reveal hidden skills')
  chip.props.onClick()
  assert.ok(rowOfSkill('s-zulu'), 'revealing must list the hidden skill again')
  const unhide = findNode(panel.tree(), (node) => node.type === 'button' && node.props?.['aria-label'] === '取消隐藏 s-zulu')
  assert.ok(unhide, 'a revealed row has no unhide button')

  unhide.props.onClick({ stopPropagation() {} })
  assert.equal(findNode(panel.tree(), (node) => node.type === 'button' && textOf(node) === '显示已隐藏 1'), null, 'the chip must go once nothing is hidden')
  assert.ok(rowOfSkill('s-zulu'), 'unhiding must keep the row')
})

test('a skill hidden on the overview is hidden on the workspace page too', async () => {
  const panel = await bootPanel(workspaceSnapshot(), { version: 'hide-skill-workspace-case' })
  findNode(panel.tree(), (node) => node.type === 'button' && node.props?.['aria-label'] === '工作区').props.onClick()
  findNode(panel.tree(), (node) => node.props?.role === 'button' && textOf(node).includes('Demo Workspace')).props.onClick()

  const detailRow = (name) => findNode(panel.tree(), (node) => node.props?.role === 'switch' && node.props['aria-label'] === name)
  assert.ok(detailRow('proj-skill'), 'proj-skill row missing on the detail page')
  const hide = findNode(panel.tree(), (node) => node.type === 'button' && node.props?.['aria-label'] === '隐藏此技能 proj-skill')
  assert.ok(hide, 'the detail page has no per-skill hide button')
  hide.props.onClick({ stopPropagation() {} })
  assert.equal(detailRow('proj-skill'), null, 'the hidden skill is still listed on the detail page')

  // Same hidden set: the DETAIL page's skills section counts it too, because the
  // reveal chip belongs to the skills section and not to a page toolbar (#531 t5,
  // D1: 显示已隐藏 only exists on a skill surface).
  assert.ok(
    findNode(panel.tree(), (node) => node.type === 'button' && textOf(node) === '显示已隐藏 1'),
    'the hidden set is not shared with the workspace detail page',
  )

  // …and the workspace LIST carries no such chip: it lists no skills, so a
  // reveal chip there would filter nothing. This is the assertion the old test
  // had backwards (it demanded the chip on the list, which WAS the defect).
  findNode(panel.tree(), (node) => node.type === 'button' && textOf(node).includes('工作区列表')).props.onClick()
  assert.equal(
    findNode(panel.tree(), (node) => node.type === 'button' && textOf(node) === '显示已隐藏 1'),
    null,
    'the workspace list must not carry a skills chip',
  )
})

test('runtime-registered skills are never listed or counted', async () => {
  const snapshot = toggleSnapshot()
  snapshot.skills = [...snapshot.skills, { name: 'bsk-browser', description: 'runtime registration', source: 'runtime', edges: [] }]
  const panel = await bootPanel(snapshot, { version: 'runtime-skill-case' })
  openSkillSection(panel)
  assert.doesNotMatch(textOf(panel.tree()), /bsk-browser/, 'a runtime skill must not be listed')
  // Stats card: only the four disk fixtures count.
  assert.ok(findNode(panel.tree(), (node) => textOf(node) === '4 技能'), 'the stats card must not count runtime skills')
})

test('the workspace card and the detail page report the same skill count', async () => {
  const panel = await bootPanel(workspaceSnapshot(), { version: 'count-match-case' })
  findNode(panel.tree(), (node) => node.type === 'button' && node.props?.['aria-label'] === '工作区').props.onClick()
  assert.match(textOf(panel.tree()), /技能 2\/3/, 'the card must read like the page: how many are on, out of all')

  findNode(panel.tree(), (node) => node.props?.role === 'button' && textOf(node).includes('Demo Workspace')).props.onClick()
  const skillsHeader = findNode(
    panel.tree(),
    (node) => node.type === 'button' && node.props?.['aria-expanded'] !== undefined && textOf(node).trim().startsWith('技能'),
  )
  assert.ok(skillsHeader, 'skills section header missing')
  assert.match(textOf(skillsHeader), /3 项/, 'the section must count what the card counted')
  assert.match(textOf(skillsHeader), /已开启 2\/3/)
})

test('overview MCP switch posts the inverted state to /inventory/global', async () => {
  const panel = await bootPanel(toggleSnapshot(), { version: 'global-mcp-post-case' })

  switchNamed(panel.tree(), 'alpha').props.onClick({ stopPropagation() {} })
  await tick()
  await tick()
  switchNamed(panel.tree(), 'zeta').props.onClick({ stopPropagation() {} })
  await tick()
  await tick()

  const posts = panel.calls.filter((call) => call.method === 'POST')
  assert.equal(posts.length, 2, 'one POST per switch click')
  for (const post of posts) assert.equal(post.url, '/inventory/global')
  assert.deepEqual(JSON.parse(posts[0].body), { kind: 'mcp', name: 'alpha', enabled: false })
  assert.deepEqual(JSON.parse(posts[1].body), { kind: 'mcp', name: 'zeta', enabled: true })
})

test('overview skill switch posts enabled:true for a shadowed skill', async () => {
  const panel = await bootPanel(toggleSnapshot(), { version: 'global-skill-post-case' })
  const current = openSkillSection(panel)

  switchNamed(current, 's-alpha').props.onClick({ stopPropagation() {} })
  await tick()
  await tick()

  const post = panel.calls.find((call) => call.method === 'POST')
  assert.ok(post, 'no POST issued')
  assert.equal(post.url, '/inventory/global')
  assert.deepEqual(JSON.parse(post.body), { kind: 'skill', name: 's-alpha', enabled: true })
})

test('rows the host cannot toggle render a disabled switch and the reason', async () => {
  const panel = await bootPanel(
    toggleSnapshot({
      mcp: [mcpRow('locked-mcp', { toggleable: false, disabledReason: 'no-writable-profile' })],
      skills: [
        { ...skillRow('runtime-only', { disabled: true, global: false, toggleable: false, disabledReason: 'runtime' }), source: 'runtime' },
        skillRow('project-only', { disabled: false, global: false, toggleable: false, disabledReason: 'project-scope' }),
      ],
    }),
    { version: 'global-locked-case' },
  )

  let current = panel.tree()
  const mcpSwitch = switchNamed(current, 'locked-mcp')
  assert.ok(mcpSwitch, 'locked MCP row has no switch')
  assert.equal(mcpSwitch.props.disabled, true, 'a non-toggleable MCP row must not be switchable')
  assert.match(textOf(rowOf(current, 'locked-mcp')), /该条目无法持久化开关/)

  current = openSkillSection(panel)
  // Runtime registrations are never listed, so there is no row to explain.
  assert.equal(switchNamed(current, 'runtime-only'), null, 'a runtime skill must not be listed')
  const projectSwitch = switchNamed(current, 'project-only')
  assert.ok(projectSwitch, 'project skill row has no switch')
  assert.equal(projectSwitch.props.disabled, true)
  assert.match(textOf(rowOf(current, 'project-only')), /项目级技能/)

  // A disabled switch must not issue a request.
  projectSwitch.props.onClick({ stopPropagation() {} })
  await tick()
  assert.equal(panel.calls.filter((call) => call.method === 'POST').length, 0)
})

test('a false globalToggle capability disables that whole section', async () => {
  const mcpLocked = await bootPanel(toggleSnapshot({ globalToggle: { mcp: false, skill: true } }), {
    version: 'global-lock-mcp-case',
  })
  let current = mcpLocked.tree()
  assert.ok(switchesIn(current).length > 0, 'no MCP switches rendered')
  for (const node of switchesIn(current)) {
    assert.equal(node.props.disabled, true, `MCP switch ${node.props['aria-label']} must be disabled`)
  }
  current = openSkillSection(mcpLocked)
  assert.equal(switchNamed(current, 's-bravo').props.disabled, false, 'skills stay switchable when only MCP is locked')

  const skillLocked = await bootPanel(toggleSnapshot({ globalToggle: { mcp: true, skill: false } }), {
    version: 'global-lock-skill-case',
  })
  const lockedTree = openSkillSection(skillLocked)
  const skillSwitches = switchesIn(lockedTree).filter((node) => String(node.props['aria-label']).startsWith('s-'))
  assert.ok(skillSwitches.length > 0, 'no skill switches rendered')
  for (const node of skillSwitches) {
    assert.equal(node.props.disabled, true, `skill switch ${node.props['aria-label']} must be disabled`)
  }
  assert.equal(switchNamed(lockedTree, 'alpha').props.disabled, false, 'MCP stays switchable when only skills are locked')
})

test('clicking a switch does not expand the row underneath it', async () => {
  const panel = await bootPanel(toggleSnapshot(), { version: 'global-no-expand-case' })

  const stopped = []
  const control = switchNamed(panel.tree(), 'alpha')
  control.props.onClick({ stopPropagation: () => stopped.push(true) })
  assert.equal(stopped.length, 1, 'a switch click must stop propagation to the row')

  await tick()
  await tick()
  const current = panel.tree()
  const header = findParent(current, switchNamed(current, 'alpha'))
  assert.ok(header, 'row header missing')
  assert.equal(header.props['aria-expanded'], 'false', 'clicking the switch must not expand the row')
  assert.equal(panel.calls.filter((call) => call.method === 'POST').length, 1)
})

test('a rejected global toggle shows the host message in a toast', async () => {
  const panel = await bootPanel(toggleSnapshot(), { version: 'global-error-case' })
  panel.setPost(async () => ({ ok: false, status: 500, json: async () => ({ ok: false, error: '写不进去' }) }))

  switchNamed(panel.tree(), 'alpha').props.onClick({ stopPropagation() {} })
  await tick()
  await tick()

  const current = panel.tree()
  assert.match(textOf(current), /全局开关失败: 写不进去/)
  const dismiss = findNode(current, (node) => node.type === 'button' && textOf(node) === '关闭')
  assert.ok(dismiss, 'toast is not dismissible')
  dismiss.props.onClick()
  assert.doesNotMatch(textOf(panel.tree()), /全局开关失败/)
})

test('a patch-only toggle says it applies on the next start', async () => {
  const panel = await bootPanel(toggleSnapshot(), { version: 'global-notice-case' })
  panel.setPost(async () => ({ ok: true, status: 200, json: async () => ({ ok: true, live: false }) }))

  switchNamed(panel.tree(), 'alpha').props.onClick({ stopPropagation() {} })
  await tick()
  await tick()
  assert.match(textOf(panel.tree()), /下次启动生效/)

  // A live write shows no such notice.
  const livePanel = await bootPanel(toggleSnapshot(), { version: 'global-live-case' })
  switchNamed(livePanel.tree(), 'alpha').props.onClick({ stopPropagation() {} })
  await tick()
  await tick()
  assert.doesNotMatch(textOf(livePanel.tree()), /下次启动生效/)
})

// ---- skill vault on the overview -----------------------------------------

/** Overview fixture: one global skill, one vaulted skill, one project skill, and a registered-only MCP. */
function vaultSnapshot() {
  return {
    ...SNAPSHOT,
    globalToggle: { mcp: true, skill: true },
    mcp: [mcpRow('officecli', { enabled: true }), mcpRow('legacy', { enabled: false, status: 'disabled', toolCount: 0 })],
    skills: [
      skillRow('global-skill', { global: true, vaulted: false, toggleable: true }),
      skillRow('vault-skill', {
        source: 'vault',
        global: false,
        vaulted: true,
        toggleable: false,
        disabledReason: 'vaulted',
      }),
      skillRow('project-skill', { global: false, vaulted: false, toggleable: false, disabledReason: 'project-scope' }),
    ],
    vault: { dir: 'C:/home/.dsh/inventory/skills', count: 1 },
  }
}

/** The button whose whole text is `label`. */
function buttonNamed(tree, label) {
  return findNode(tree, (node) => node.type === 'button' && textOf(node) === label)
}

test('a vaulted skill offers move-out instead of a global switch', async () => {
  const panel = await bootPanel(vaultSnapshot(), { version: 'vault-row-case' })
  const current = openSkillSection(panel)

  const row = rowOf(current, 'vault-skill')
  assert.ok(row, 'vaulted skill row missing')
  assert.equal(switchNamed(current, 'vault-skill'), null, 'a vaulted skill must not render a global switch')
  assert.equal(switchesIn(row).length, 0, 'no switch may leak into the vaulted row')
  const moveOut = buttonNamed(row, '移回全局根')
  assert.ok(moveOut, 'vaulted row has no move-out button')
  assert.equal(moveOut.props.disabled, false)
  assert.match(textOf(row), /仓库内技能只在启用的工作区里加载/, 'vaulted row must explain where it loads')

  moveOut.props.onClick()
  await tick()
  await tick()
  const post = panel.calls.find((call) => call.method === 'POST')
  assert.ok(post, 'no POST issued')
  assert.equal(post.url, '/inventory/vault')
  assert.deepEqual(JSON.parse(post.body), { action: 'out', name: 'vault-skill' })
})

test('a global skill keeps its switch and gains a move-in button', async () => {
  const panel = await bootPanel(vaultSnapshot(), { version: 'vault-in-case' })
  const current = openSkillSection(panel)

  const row = rowOf(current, 'global-skill')
  assert.ok(row, 'global skill row missing')
  const control = switchNamed(current, 'global-skill')
  assert.ok(control, 'a global skill must keep its global switch')
  assert.equal(control.props.disabled, false)
  const moveIn = buttonNamed(row, '收进仓库')
  assert.ok(moveIn, 'global skill row has no move-in button')

  moveIn.props.onClick()
  await tick()
  await tick()
  const post = panel.calls.find((call) => call.method === 'POST')
  assert.equal(post.url, '/inventory/vault')
  assert.deepEqual(JSON.parse(post.body), { action: 'in', name: 'global-skill' })

  // A project skill is neither globally switchable nor movable.
  const projectRow = rowOf(current, 'project-skill')
  assert.ok(projectRow, 'project skill row missing')
  assert.equal(buttonNamed(projectRow, '收进仓库'), null, 'a project skill must not offer move-in')
})

test('move-all posts in-all once and reports the moved count', async () => {
  const panel = await bootPanel(vaultSnapshot(), { version: 'vault-all-case' })
  panel.setPost(async () => ({ ok: true, status: 200, json: async () => ({ ok: true, moved: ['global-skill'], skipped: [] }) }))
  const current = openSkillSection(panel)

  const moveAll = buttonNamed(current, '全部收进仓库')
  assert.ok(moveAll, 'move-all button missing')
  moveAll.props.onClick()
  await tick()
  await tick()

  const posts = panel.calls.filter((call) => call.method === 'POST')
  assert.equal(posts.length, 1, 'one POST per move-all click')
  assert.equal(posts[0].url, '/inventory/vault')
  assert.deepEqual(JSON.parse(posts[0].body), { action: 'in-all' })
  assert.match(textOf(panel.tree()), /已移动 1 个/)
})

test('a registered-only MCP row says so instead of reading as mounted', async () => {
  const panel = await bootPanel(vaultSnapshot(), { version: 'registry-only-case' })
  const current = panel.tree()

  const row = rowOf(current, 'legacy')
  assert.ok(row, 'disabled MCP row missing')
  assert.match(textOf(row), /仅注册/)
  assert.match(textOf(row), /停用全局挂载后，在工作区页按工作区启用/)

  const control = switchNamed(current, 'legacy')
  assert.ok(control, 'the registered-only row must still offer a switch to turn it on')
  assert.equal(control.props['aria-checked'], 'false')
  assert.equal(control.props.disabled, false)
})

test('the default workspace is badged in the list and on its detail page', async () => {
  const { tree } = await bootPanel(workspaceSnapshot(), { version: 'default-workspace-case' })
  findNode(tree(), (node) => node.type === 'button' && node.props?.['aria-label'] === '工作区').props.onClick()

  let current = tree()
  const defaultCard = findNode(current, (node) => node.props?.role === 'button' && textOf(node).includes('Demo Workspace'))
  assert.ok(defaultCard, 'default workspace card missing')
  assert.match(textOf(defaultCard), /默认工作区/, 'the default card must carry the badge')
  const otherCard = findNode(current, (node) => node.props?.role === 'button' && textOf(node).includes('Second Workspace'))
  assert.ok(otherCard, 'second workspace card missing')
  assert.doesNotMatch(textOf(otherCard), /默认工作区/, 'a non-default card must not carry the badge')

  defaultCard.props.onClick()
  current = tree()
  const title = findNode(current, (node) => node.type === 'h3' && textOf(node) === 'Demo Workspace')
  assert.ok(title, 'detail title missing')
  const hero = findParent(current, title)
  assert.ok(hero, 'detail hero missing')
  assert.match(textOf(hero), /默认工作区/, 'the detail title must carry the default badge')
})

/**
 * The panel answers "what did I install". First-party `@deepseek-ai/*` bundles are
 * noise there, so they stay hidden until the toolbar switch is on. The switch
 * must bring them back and hide them again within the same session — and the
 * statistics follow the visible set, not the raw snapshot.
 */
test('official DSH packages are hidden until the toolbar switch is turned on', async () => {
  const snapshot = {
    ...SNAPSHOT,
    packages: [
      { name: '@deepseek-ai/dsh-base', declaredBy: ['bundles'], installed: true, loaded: true, orphan: false },
      { name: 'dsh-tool-search', version: '0.1.8', declaredBy: ['dependencies', 'bundles'], installed: true, loaded: true, orphan: false },
    ],
  }
  const { tree } = await bootPanel(snapshot, { version: 'official-case' })

  let current = tree()
  assert.doesNotMatch(textOf(current), /@deepseek-ai\/dsh-base/, 'official package must be hidden by default')
  assert.match(textOf(current), /dsh-tool-search/, 'third-party package must stay visible')
  // The overview is three sections: packages, MCP servers, skills. Nothing else.
  assert.doesNotMatch(textOf(current), /插件加载行/, 'loader rows are not a section any more')
  assert.doesNotMatch(textOf(current), /\b工具\b/, 'tools are not a section any more')

  findNode(current, (node) => node.type === 'button' && textOf(node) === '显示官方').props.onClick()
  current = tree()
  assert.match(textOf(current), /@deepseek-ai\/dsh-base/, 'the switch must bring official packages back')

  findNode(current, (node) => node.type === 'button' && textOf(node) === '隐藏官方').props.onClick()
  assert.doesNotMatch(textOf(tree()), /@deepseek-ai\/dsh-base/, 'the switch must hide them again')
})

/**
 * The overview's statistic strip counts exactly the three sections below it: the
 * visible packages, the MCP servers, the skills, and then the workspaces. A
 * number with no section under it would be a promise the page does not keep.
 */
test('the overview statistics match the three sections', async () => {
  const { tree } = await bootPanel(SNAPSHOT, { version: 'stats-case' })
  const current = tree()

  // Only VISIBLE nodes count. Since #509 the live views (providers, credentials,
  // prompt, sync) stay mounted but hidden with `display:none`, so their buttons
  // are still in the tree — counting them here measured a view the user cannot
  // see, and made the statistic assertion depend on unrelated views.
  const visible = (node) => node.props?.style?.display !== 'none' && node.props?.hidden !== true

  const cells = []
  const walk = (node, shown) => {
    if (node === null || node === undefined || typeof node !== 'object') return
    if (Array.isArray(node)) {
      for (const child of node) walk(child, shown)
      return
    }
    const nowShown = shown && visible(node)
    // #532: statistic cells carry the card's own vertical padding (11 / 10).
    if (nowShown && node.props?.style?.padding === '11px 16px 10px') cells.push(textOf(node))
    walk(node.children, nowShown)
  }
  walk(current, true)

  assert.equal(cells.length, 4, `expected 4 statistic cells, got ${cells.length}: ${cells.join(' | ')}`)
  assert.deepEqual(
    cells.map((cell) => cell.replace(/\d+\s*/, '')),
    ['插件包', 'MCP 服务器', '技能', '工作区'],
    'the statistics must name exactly the sections on the page',
  )
  assert.doesNotMatch(cells.join(' '), /工具/, 'no tools statistic any more')
})

/**
 * A skill on a machine-wide root already reaches every workspace. The detail
 * page must say so and lock the row: linking it into the project root only
 * duplicated the skill, and for a globally shadowed skill the switch read "on"
 * while the model still could not see it. Only vaulted skills — which no root
 * scans — keep a workspace switch.
 */
test('workspace detail locks globally reachable skills and only switches vault skills', async () => {
  const snapshot = workspaceSnapshot()
  snapshot.skills = [
    ...snapshot.skills,
    { name: 'office', description: 'office router', source: 'user-dsh', global: true, vaulted: false, disabled: false, edges: [] },
    { name: 'office-docx', description: 'stub', source: 'user-dsh', global: true, vaulted: false, disabled: true, edges: [] },
    { name: 'vault-skill', description: 'parked', source: 'vault', global: false, vaulted: true, disabled: false, edges: [] },
  ]
  const panel = await bootPanel(snapshot, { version: 'global-skill-case' })
  findNode(panel.tree(), (node) => node.type === 'button' && node.props?.['aria-label'] === '工作区').props.onClick()
  findNode(panel.tree(), (node) => node.props?.role === 'button' && textOf(node).includes('Demo Workspace')).props.onClick()

  // Globally reachable skills sit behind one collapsed header: they have no
  // switch, so they must not push the workspace's own rows down the page.
  const collapsed = panel.tree()
  assert.equal(rowOf(collapsed, 'office'), null, 'global skills must start folded away')
  const fold = findNode(
    collapsed,
    (node) => node.type === 'button' && node.props?.['aria-expanded'] !== undefined && textOf(node).includes('全局已可用'),
  )
  assert.ok(fold, 'the global skills fold is missing')
  assert.equal(fold.props['aria-expanded'], 'false')
  fold.props.onClick()
  const current = panel.tree()
  assert.equal(
    findNode(current, (node) => node.type === 'button' && textOf(node).includes('全局已可用')).props['aria-expanded'],
    'true',
    'the fold must open',
  )

  const officeRow = rowOf(current, 'office')
  assert.ok(officeRow, 'global skill row missing')
  assert.equal(switchIn(officeRow), null, 'a globally available skill must not offer a workspace switch')
  assert.match(textOf(officeRow), /全局可用/)
  assert.match(textOf(officeRow), /总览/)

  const stubRow = rowOf(current, 'office-docx')
  assert.ok(stubRow, 'globally shadowed skill row missing')
  assert.equal(switchIn(stubRow), null, 'a globally shadowed skill must not offer a switch that cannot work')
  assert.match(textOf(stubRow), /全局已禁用/)
  assert.match(textOf(stubRow), /已屏蔽/)

  const vaultRow = rowOf(current, 'vault-skill')
  assert.ok(vaultRow, 'vault skill row missing')
  const vaultSwitch = switchIn(vaultRow)
  assert.ok(vaultSwitch, 'a vaulted skill must keep its workspace switch')
  assert.equal(vaultSwitch.props['aria-checked'], 'false')

  // The hint keeps the same on/total set the workspace card counts, then says
  // how many of those are provided by the machine rather than by this workspace.
  const skillsHeader = findNode(
    current,
    (node) => node.type === 'button' && node.props?.['aria-expanded'] !== undefined && textOf(node).trim().startsWith('技能'),
  )
  assert.ok(skillsHeader, 'skills section header missing')
  assert.match(textOf(skillsHeader), /已开启 3\/6/)
  assert.match(textOf(skillsHeader), /全局 2/, 'the hint must say how many rows are global')

  vaultSwitch.props.onClick()
  await tick()
  const post = panel.calls.find((call) => call.method === 'POST')
  assert.ok(post, 'switching a vault skill must POST')
  assert.deepEqual(JSON.parse(post.body), { workspace: 'D:/demo', kind: 'skill', action: 'add', name: 'vault-skill' })
})

/**
 * The web-search provider manager and the prompt editor used to be their own
 * sidebar entries. They live on the Tools page now, so this panel owns two more
 * host routes besides the inventory snapshot; a broken route literal or a
 * missing dictionary key would silently leave the section empty.
 */
const PROVIDER_STATE = {
  ok: true,
  generatedAt: 1,
  providers: [
    {
      id: 'tavily', kind: 'tavily', label: 'Tavily', enabled: true, rank: 1, keyPresent: true,
      balance: { status: 'ok', remaining: 800, total: 1000, unit: 'credits', ratio: 0.8, fetchedAt: 1, source: 'api', resetKind: 'period-end', resetsAt: Date.parse('2026-11-17T03:43:17.842Z') },
      cooldown: { active: false, until: 0, reason: '', message: '' },
      stats: { calls: 12, successes: 11, failures: 1, lastUsedAt: '2026-10-24T10:00:00.000Z' },
    },
    {
      id: 'exa', kind: 'exa', label: 'Exa', enabled: true, rank: 2, keyPresent: false,
      balance: { status: 'ok', remaining: 200, total: 500, unit: 'usd', ratio: null, fetchedAt: 1, source: 'api', resetKind: 'monthly-first', resetsAt: null },
      cooldown: { active: false, until: 0, reason: '', message: '' },
      stats: { calls: 0, successes: 0, failures: 0, lastUsedAt: null },
    },
  ],
}

/**
 * The provider manager used to be its own sidebar entry; it now lives on the
 * Tools page, so this panel owns the provider routes besides the inventory one.
 */
let providerBootCount = 0

async function bootProviders(state) {
  let current = state
  const calls = []
  const { React, render } = makeReactRuntime()
  globalThis.window = { __ModuleLoader__: { load: (definition) => (globalThis.window.loaded = definition) } }
  // 每次 boot 一个新模块实例:固定 query 会命中 ES 模块缓存,第二次 boot 拿不到 window.loaded。
  providerBootCount += 1
  await import(new URL('../client.js?v=providers-case-' + providerBootCount, import.meta.url).href)
  const module = globalThis.window.loaded.factory(() => React)
  const registrations = []
  const dictionary = {}
  module.apply({
    effect: (fn) => fn(),
    locale: { register: (ns, dict) => Object.assign(dictionary, dict.zh), bind: () => (key) => dictionary[key] ?? key },
    layout: { selectPanel() {} },
    slots: {
      inject: (name, factory) => registrations.push(factory()),
      register: (spec, component) => ({ spec, component }),
    },
  })
  // Only the live routes are exercised; both components still route their own
  // fetches through the shared fetch, so the stub answers by path.
  globalThis.fetch = async (url, options = {}) => {
    const method = String(options.method ?? 'GET').toUpperCase()
    const path = String(url).split('?')[0]
    calls.push({ url: path, method, body: options.body })
    const json = (value) => ({ ok: true, status: 200, json: async () => value })
    if (path === '/inventory/snapshot') return json(SNAPSHOT)
    if (path.endsWith('/api/order')) {
      const order = JSON.parse(options.body).order
      current = { ...current, providers: order.map((id, index) => ({ ...current.providers.find((row) => row.id === id), rank: index + 1 })) }
      return json(current)
    }
    if (path.startsWith('/websearch-failover/api/')) return json(current)
    return { ok: false, status: 404, json: async () => ({ ok: false }) }
  }
  // Drive the section component itself: mounting the whole panel would remount
  // the hook state between assertions.
  const tree = () => resolveTree(render(module.__webSearchProviders, { t: (key) => dictionary[key] ?? key }))
  tree()
  await new Promise((resolve) => setTimeout(resolve, 0))
  // `dictionary` goes out with the boot so assertions can name a copy key instead
  // of hardcoding today's Chinese string.
  return { calls, tree, dictionary }
}

/** Same boot, but for the prompt editor: the live route answers with `text`. */
let promptBootCount = 0

async function bootPrompt(initial) {
  let text = initial
  const calls = []
  const dictionary = {}

  const { React, render } = makeReactRuntime()
  globalThis.window = { __ModuleLoader__: { load: (definition) => (globalThis.window.loaded = definition) } }
  // Each boot needs a fresh module instance: a fixed query hits the ES module
  // cache on the second call, leaving `window.loaded` unset from the previous
  // boot's window object.
  promptBootCount += 1
  await import(new URL(`../client.js?v=prompt-case-${promptBootCount}`, import.meta.url).href)
  const module = globalThis.window.loaded.factory(() => React)
  const registrations = []
  module.apply({
    effect: (fn) => fn(),
    locale: { register: (ns, dict) => Object.assign(dictionary, dict.zh), bind: () => (key) => dictionary[key] ?? key },
    layout: { selectPanel() {} },
    slots: {
      inject: (name, factory) => registrations.push(factory()),
      register: (spec, component) => ({ spec, component }),
    },
  })
  globalThis.fetch = async (url, options = {}) => {
    const method = String(options.method ?? 'GET').toUpperCase()
    const path = String(url).split('?')[0]
    calls.push({ url: path, method, body: options.body })
    const json = (value) => ({ ok: true, status: 200, json: async () => value })
    if (path === '/inventory/snapshot') return json(SNAPSHOT)
    if (path === '/prompt-inject/state' && method === 'GET') return json({ text })
    if (path === '/prompt-inject/state' && method === 'POST') {
      text = JSON.parse(options.body).text
      return json({ ok: true })
    }
    return { ok: false, status: 404, json: async () => ({ ok: false }) }
  }
  const open = () => resolveTree(render(module.__promptInjector, { t: (key) => dictionary[key] ?? key }))
  open()
  await new Promise((resolve) => setTimeout(resolve, 0))
  return { calls, open }
}

test('the tools page lists web-search providers with balances, priority order and detail', async () => {
  const { calls, tree } = await bootProviders(PROVIDER_STATE)
  const text = textOf(tree())

  assert.match(text, /Tavily/)
  assert.match(text, /800 额度/, 'balance renders in the provider billing unit')
  assert.match(text, /200 美元/, 'a second unit is not coerced to the first one')
  assert.match(text, /180 额度|重置/, 'the detail pane shows the reset rule')
  assert.match(text, /顺序即调用优先级/, 'the priority rule is spelled out')
  assert.ok(calls.some((call) => call.url === '/websearch-failover/api/state'), 'provider state comes from the host route')

  // Selecting a provider shows its reset rule, key state and call statistics.
  const exaRow = findNode(tree(), (node) => node.props?.['aria-label'] === 'Exa · 优先级 2')
  assert.ok(exaRow, 'provider row missing its priority label')
  findNode(exaRow, (node) => typeof node.props?.onClick === 'function').props.onClick()
  const detail = textOf(tree())
  assert.match(detail, /每月 1 日重置/)
  assert.match(detail, /从未调用/)
  assert.match(detail, /未配置密钥/)
  assert.match(detail, /调用次数/)

  // Arrows POST the full id array in the new priority order.
  const moveDown = findNode(tree(), (node) => node.props?.['aria-label'] === '下移，降低优先级' && typeof node.props?.onClick === 'function')
  assert.ok(moveDown, 'priority arrows missing')
  moveDown.props.onClick({ preventDefault() {}, stopPropagation() {} })
  await new Promise((resolve) => setTimeout(resolve, 0))
  const order = calls.filter((call) => call.method === 'POST' && call.url === '/websearch-failover/api/order')
  assert.equal(order.length, 1)
  assert.deepEqual(JSON.parse(order[0].body).order, ['exa', 'tavily'])

  // Bar geometry: a host-supplied ratio wins, otherwise remaining is normalised
  // against the largest remaining, and an unknown balance renders no fill.
  // (Moved here from dsh-websearch-failover's smoke test when the old sidebar
  // Page was deleted — the behaviour is unchanged, only its home is.)
  const widths = []
  const collectWidths = (node) => {
    if (node === null || node === undefined || typeof node !== 'object') return
    if (Array.isArray(node)) { for (const child of node) collectWidths(child); return }
    if (typeof node.type === 'function') { collectWidths(node.type(node.props)); return }
    const width = node.props?.style?.width
    if (typeof width === 'string' && width.includes('%')) widths.push(width)
    collectWidths(node.children)
    if (node.props && typeof node.props === 'object') {
      for (const [key, value] of Object.entries(node.props)) {
        if (key === 'children' || key === 'style' || key === 'key') continue
        if (value !== null && typeof value === 'object') collectWidths(value)
      }
    }
  }
  collectWidths(tree())
  // Tavily carries a host-supplied ratio (0.8); Exa only a remaining amount
  // (200 of a 800 max) so it must be normalised. A provider whose balance is
  // unknown renders an empty track rather than NaN.
  assert.ok(widths.includes('80.00%'), `ratio-sourced bar width missing: ${JSON.stringify(widths)}`)
  assert.ok(widths.includes('25.00%'), `normalised-vs-max bar width missing: ${JSON.stringify(widths)}`)
  assert.ok(!widths.some((w) => w.includes('NaN')), `a bar must never render NaN%: ${JSON.stringify(widths)}`)

  // Refresh all providers is the only path that hits /refresh (billing per call).
  const refreshAll = findNode(tree(), (node) => node.type === 'button' && textOf(node) === '刷新余额')
  refreshAll.props.onClick()
  await new Promise((resolve) => setTimeout(resolve, 0))
  const refreshes = calls.filter((call) => call.method === 'POST' && call.url === '/websearch-failover/api/refresh')
  assert.equal(refreshes.length, 1)
  assert.deepEqual(JSON.parse(refreshes[0].body), {})
})

test('a timed-out balance probe renders its reason and is not dressed up as a cooldown (#246)', async () => {
  const state = {
    ok: true,
    generatedAt: 1,
    providers: [
      {
        id: 'firecrawl', kind: 'firecrawl', label: 'Firecrawl', enabled: true, rank: 1, keyPresent: true,
        balance: {
          status: 'timeout', remaining: null, total: null, used: null, unit: 'unknown', ratio: null,
          source: 'none', detail: 'balance probe timeout after 60ms', fetchedAt: 1, resetKind: 'period-end', resetsAt: null,
        },
        cooldown: { active: false, until: 0, reason: '', message: '' },
        stats: { calls: 3, successes: 3, failures: 0, lastUsedAt: null },
      },
    ],
  }
  const { tree, dictionary } = await bootProviders(state)
  const rendered = tree()
  assert.match(textOf(rendered), /balance probe timeout after 60ms/, 'the probe reason must reach the panel')
  assert.match(textOf(rendered), new RegExp(dictionary.providerBalanceFailed), 'and it says the read failed, not that the provider has no balance API')
  // 状态点文案来自 providerStatus();余额探测超时不是搜索冷却,不能画成 cooldown。
  assert.equal(findNode(rendered, (node) => node.props?.title === dictionary.providerStatusCooldown), null,
    'a probe timeout is not a search cooldown')
  assert.ok(findNode(rendered, (node) => node.props?.title === dictionary.providerStatusUnknown),
    'the timeout keeps the neutral state')
})

test('a failed balance probe is shown as unknown with its reason, never as a cooldown (#246)', async () => {
  // The other half of #246: a probe that fails outright (HTTP 500, DNS) used to
  // be painted as "cooling down" while the cooldown column next to it read "—".
  const state = {
    ok: true,
    generatedAt: 1,
    providers: [
      {
        id: 'firecrawl', kind: 'firecrawl', label: 'Firecrawl', enabled: true, rank: 1, keyPresent: true,
        balance: {
          status: 'error', remaining: null, total: null, used: null, unit: 'unknown', ratio: null,
          source: 'none', detail: 'HTTP 500 from the balance endpoint', fetchedAt: 1, resetKind: 'period-end', resetsAt: null,
        },
        cooldown: { active: false, until: 0, reason: '', message: '' },
        stats: { calls: 1, successes: 1, failures: 0, lastUsedAt: null },
      },
    ],
  }
  const { tree, dictionary } = await bootProviders(state)
  const rendered = tree()
  assert.match(textOf(rendered), /HTTP 500 from the balance endpoint/, 'the failure reason must reach the panel')
  assert.equal(findNode(rendered, (node) => node.props?.title === dictionary.providerStatusCooldown), null,
    'a balance probe failure is not a search cooldown')
  assert.ok(findNode(rendered, (node) => node.props?.title === dictionary.providerStatusUnknown),
    'it reads as unknown, alongside its reason')
})
test('the prompt section loads, saves and rejects an empty injection', async () => {
  const { calls, open } = await bootPrompt('原来的注入文本')
  const textarea = () => findNode(open(), (node) => node.type === 'textarea')
  assert.ok(textarea(), 'prompt textarea is not on the tools page')
  assert.equal(textarea().props.value, '原来的注入文本')

  textarea().props.onChange({ target: { value: '新的注入文本' } })
  findNode(open(), (node) => node.type === 'button' && textOf(node) === '保存提示词').props.onClick()
  await new Promise((resolve) => setTimeout(resolve, 0))
  const posts = calls.filter((call) => call.method === 'POST' && call.url === '/prompt-inject/state')
  assert.equal(posts.length, 1)
  assert.deepEqual(JSON.parse(posts[0].body), { text: '新的注入文本' })
  assert.match(textOf(open()), /已保存/)

  // An all-whitespace body never reaches the host: it would wipe the section.
  textarea().props.onChange({ target: { value: '   ' } })
  findNode(open(), (node) => node.type === 'button' && textOf(node) === '保存提示词').props.onClick()
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(calls.filter((call) => call.method === 'POST' && call.url === '/prompt-inject/state').length, 1, 'empty text must not be submitted')
  assert.match(textOf(open()), /不能为空/)
})

/**
 * The credential vault moved onto the Tools page too: the `credential` tool is
 * listed a few pixels above the entries it reads, so the manager renders the
 * masked list, the detail card, the add form and the audit log from the vault's
 * own routes — never from the inventory snapshot.
 */
test('pressing Enter in the prompt editor inserts a newline instead of submitting', async () => {
  // The editor must never treat Enter as "save": a system prompt is multi-line,
  // and saving on Enter would silently truncate it. (This behaviour used to be
  // asserted against the old sidebar panel; it moved here with the component.)
  const { calls, open } = await bootPrompt('原来的注入文本')
  const textarea = findNode(open(), (node) => node.type === 'textarea')
  assert.ok(textarea, 'prompt textarea is not on the tools page')

  const before = calls.filter((call) => call.method === 'POST').length
  // A textarea without an onKeyDown handler lets the browser insert the newline;
  // if one is ever added it must not submit.
  const handler = textarea.props.onKeyDown
  if (typeof handler === 'function') {
    let prevented = false
    handler({ key: 'Enter', shiftKey: false, preventDefault() { prevented = true }, stopPropagation() {} })
    await new Promise((resolve) => setTimeout(resolve, 0))
    assert.equal(prevented, false, 'Enter must not be swallowed')
  }
  const after = calls.filter((call) => call.method === 'POST').length
  assert.equal(after, before, 'Enter must not submit the prompt')
})

test('the prompt editor rejects an empty text locally, without a request', async () => {
  const { calls, open } = await bootPrompt('原来的注入文本')
  const textarea = findNode(open(), (node) => node.type === 'textarea')
  textarea.props.onChange({ target: { value: '   ' } })
  const before = calls.filter((call) => call.method === 'POST').length

  const save = findNode(open(), (node) => node.type === 'button' && textOf(node) === '保存提示词')
  assert.ok(save, 'save button missing')
  save.props.onClick()
  await new Promise((resolve) => setTimeout(resolve, 0))

  const after = calls.filter((call) => call.method === 'POST').length
  assert.equal(after, before, 'whitespace-only text must not reach the host')
})

test('the prompt editor disables saving while a save is in flight', async () => {
  const { open } = await bootPrompt('原来的注入文本')
  const textarea = findNode(open(), (node) => node.type === 'textarea')
  textarea.props.onChange({ target: { value: '新的注入文本' } })

  const save = findNode(open(), (node) => node.type === 'button' && textOf(node) === '保存提示词')
  assert.ok(save, 'save button missing')
  save.props.onClick()
  // The button must refuse a second click before the first POST settles.
  const during = findNode(open(), (node) => node.type === 'button' && /保存/.test(textOf(node)))
  assert.ok(during.props.disabled === true, 'a second save must be blocked while one is in flight')
  await new Promise((resolve) => setTimeout(resolve, 0))
})

test('the credential vault lists masked entries, saves a new one and records the audit', async () => {
  const { calls, open } = await bootCredentialVault()
  const text = textOf(open())
  assert.match(text, /github-token/)
  assert.match(text, /gho_…un/, 'only the masked preview is shown')
  assert.doesNotMatch(text, /ghp_realsecretvalue/, 'the panel must never receive the plaintext')
  assert.match(text, /使用日志/)

  // Selecting an entry shows its detail card.
  findNode(open(), (node) => node.props?.role === 'button' && textOf(node).includes('github-token')).props.onClick({ preventDefault() {}, stopPropagation() {} })
  assert.match(textOf(open()), /已加密保存/)

  // Adding one posts the form to /set and then re-reads the list.
  buttonByTextIn(open(), '新增凭据').props.onClick()
  const nameInput = findNode(open(), (node) => node.type === 'input' && node.props?.placeholder === '例如 github-token、prod-server')
  assert.ok(nameInput, 'name input missing')
  nameInput.props.onChange({ target: { value: 'new-token' } })
  const secretInput = findNode(open(), (node) => node.type === 'input' && node.props?.type === 'password')
  secretInput.props.onChange({ target: { value: 'ghp_realsecretvalue' } })
  // The form is a component instance: call its own submit entry, which is what
  // pressing the primary button does.
  findNode(open(), (node) => node.type === 'form' && typeof node.props?.onSubmit === 'function').props.onSubmit({ preventDefault() {} })
  await new Promise((resolve) => setTimeout(resolve, 0))

  const sets = calls.filter((call) => call.method === 'POST' && call.url === '/credential-vault/api/set')
  assert.equal(sets.length, 1)
  assert.deepEqual(JSON.parse(sets[0].body), {
    name: 'new-token',
    kind: 'other',
    secret: 'ghp_realsecretvalue',
    service: '',
    aliases: [],
    username: '',
    url: '',
    note: '',
  })
  assert.ok(calls.some((call) => call.url === '/credential-vault/api/list'), 'the list is re-read after saving')
})

/** First button whose own children spell `label` exactly. */
function buttonByTextIn(tree, label) {
  const hits = []
  eachNode(tree, (node) => {
    if (node.type === 'button' && textOf(node) === label) hits.push(node)
  })
  assert.ok(hits.length > 0, `button "${label}" not found`)
  // The raw element tree may still carry the component element (`RowButton`);
  // expand once more before handing a clickable node back.
  const clickable = hits.filter((hit) => typeof hit.props?.onClick === 'function').pop()
  if (clickable !== undefined) return clickable
  return findNode(resolveTree(hits[hits.length - 1]), (node) => typeof node.props?.onClick === 'function')
}

let vaultBootCount = 0

async function bootCredentialVault() {
  vaultBootCount += 1
  const calls = []
  const entries = [
    { name: 'github-token', kind: 'token', hasSecret: true, preview: 'gho_…un', username: null, url: null, note: null, createdAt: '2026-11-02T18:38:21.111Z', updatedAt: '2026-11-02T18:38:21.111Z' },
  ]
  const { React, render } = makeReactRuntime()
  globalThis.window = {
    __ModuleLoader__: { load: (definition) => (globalThis.window.loaded = definition) },
    confirm: () => true,
  }
  await import(new URL(`../client.js?v=vault-case-${vaultBootCount}`, import.meta.url).href)
  const module = globalThis.window.loaded.factory(() => React)
  const dictionary = {}
  module.apply({
    effect: (fn) => fn(),
    locale: { register: (ns, dict) => Object.assign(dictionary, dict.zh), bind: () => (key) => dictionary[key] ?? key },
    layout: { selectPanel() {} },
    slots: { inject: (name, factory) => factory(), register: (spec, component) => ({ spec, component }) },
  })
  globalThis.fetch = async (url, options = {}) => {
    const method = String(options.method ?? 'GET').toUpperCase()
    const path = String(url).split('?')[0]
    calls.push({ url: path, method, body: options.body })
    const json = (value) => ({ ok: true, status: 200, json: async () => value })
    if (path === '/credential-vault/api/list') return json({ ok: true, entries })
    if (path === '/credential-vault/api/audit') return json({ ok: true, records: [{ at: '2026-11-02T19:00:00.000Z', name: 'github-token', outcome: 'revealed', source: 'tool' }] })
    if (path === '/credential-vault/api/set') {
      const body = JSON.parse(options.body)
      entries.push({
        name: body.name,
        kind: body.kind,
        service: body.service || null,
        aliases: body.aliases ?? [],
        hasSecret: true,
        preview: 'ghp_…alue',
        updatedAt: '2026-11-03T00:00:00.000Z',
      })
      return json({ ok: true, name: body.name, created: true })
    }
    return json({ ok: true })
  }
  const open = () => resolveTree(render(module.__credentialVault, { t: (key) => dictionary[key] ?? key }))
  open()
  await new Promise((resolve) => setTimeout(resolve, 0))
  return { calls, open }
}

test('cancelling the delete confirmation sends no request and keeps the error state', async () => {
  // A destructive action that is cancelled must be a no-op. The old handler put
  // the confirm() INSIDE run(), so cancelling still flipped to "busy", wiped the
  // visible failure, and fired a reload.
  const calls = []
  const entries = [
    { name: 'github-token', kind: 'token', hasSecret: true, preview: 'gho_…un', username: null, url: null, note: null, createdAt: '2026-11-02T18:38:21.111Z', updatedAt: '2026-11-02T18:38:21.111Z' },
  ]
  const { React, render } = makeReactRuntime()
  globalThis.window = {
    __ModuleLoader__: { load: (definition) => (globalThis.window.loaded = definition) },
    // The user clicks "Cancel".
    confirm: () => false,
  }
  await import(new URL('../client.js?v=vault-cancel', import.meta.url).href)
  const module = globalThis.window.loaded.factory(() => React)
  const dictionary = {}
  module.apply({
    effect: (fn) => fn(),
    locale: { register: (ns, dict) => Object.assign(dictionary, dict.zh), bind: () => (key) => dictionary[key] ?? key },
    layout: { selectPanel() {} },
    slots: { inject: (name, factory) => factory(), register: (spec, component) => ({ spec, component }) },
  })
  let listShouldFail = false
  globalThis.fetch = async (url, options = {}) => {
    const method = String(options.method ?? 'GET').toUpperCase()
    const path = String(url).split('?')[0]
    calls.push({ url: path, method, body: options.body })
    const json = (value) => ({ ok: true, status: 200, json: async () => value })
    if (path === '/credential-vault/api/list') {
      if (listShouldFail) return { ok: false, status: 500, json: async () => ({ ok: false, error: 'boom' }) }
      return json({ ok: true, entries })
    }
    if (path === '/credential-vault/api/audit') return json({ ok: true, records: [] })
    return json({ ok: true })
  }
  const open = () => resolveTree(render(module.__credentialVault, { t: (key) => dictionary[key] ?? key }))
  open()
  await new Promise((resolve) => setTimeout(resolve, 0))

  // Enter the error state by forcing a failed reload, then retry is not needed:
  // drive a delete that gets cancelled and assert nothing changed on the wire.
  // The delete control only exists once an entry is selected.
  const row = findNode(open(), (node) => node.props?.['aria-pressed'] !== undefined && node.props?.role === 'button')
  assert.ok(row, 'credential row missing')
  row.props.onClick()
  await new Promise((resolve) => setTimeout(resolve, 0))

  const before = calls.length
  const deleteButton = findNode(open(), (node) => node.type === 'button' && /删除/.test(textOf(node)))
  assert.ok(deleteButton, 'delete button missing')
  deleteButton.props.onClick()
  await new Promise((resolve) => setTimeout(resolve, 0))

  const after = calls.slice(before)
  assert.deepEqual(after, [], 'a cancelled delete must not touch the network')
  assert.match(textOf(open()), /gho_…un/, 'the entry must still be listed')
})

test('the dictionary carries no keys the panel never reads', async () => {
  // Dead copy rots: translators keep it alive, and a later "fix" of a key nobody
  // renders is pure noise. Every key must be reached by some t('...') call.
  const source = await import('node:fs').then((fs) => fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8'))

  const zhStart = source.indexOf("    const zh = {")
  const enStart = source.indexOf("    const en = {")
  assert.ok(zhStart > 0 && enStart > zhStart, 'dictionaries not found')
  const zhBlock = source.slice(zhStart, enStart)
  const enBlock = source.slice(enStart)
  const enEnd = enBlock.indexOf("\n    }\n")
  const enText = enBlock.slice(0, enEnd)

  const keysOf = (block) => {
    const keys = new Set()
    for (const match of block.matchAll(/^\s{6}([A-Za-z_][A-Za-z0-9_]*):/gm)) keys.add(match[1])
    return keys
  }
  const zhKeys = keysOf(zhBlock)
  const enKeys = keysOf(enText)
  assert.deepEqual([...zhKeys].sort(), [...enKeys].sort(), 'zh and en must carry the same keys')

  // Anything outside the dictionary blocks that mentions the key as a literal.
  const usage = source.slice(0, zhStart) + source.slice(enStart + enText.length)
  const dead = [...zhKeys].filter((key) => !new RegExp(`['\"\`]${key}['\"\`]`).test(usage))

  // A handful of keys predate the Tools page and are tracked separately; this
  // list may only shrink. Adding a NEW unused key fails the test.
  // #531 t9 (review C11): the 24 historical dead keys were deleted, so the
  // whitelist is empty. It may only ever shrink from here.
  const KNOWN_DEAD = new Set([])
  const newDead = dead.filter((key) => !KNOWN_DEAD.has(key))
  assert.deepEqual(newDead, [], `new dictionary keys nobody reads: ${newDead.join(', ')}`)
})

test('the credential editor offers database, service, aliases and a slug preview', async () => {
  // Issue #36 (T6): the user cannot be expected to invent a "professional" name,
  // so the editor must (a) offer the database classification, (b) accept a service
  // id and free-form aliases, and (c) show what the typed name normalizes to.
  const { calls, open } = await bootCredentialVault()

  const addButton = findNode(open(), (node) => node.type === 'button' && /新增凭据/.test(textOf(node)))
  assert.ok(addButton, 'add-credential button missing')
  addButton.props.onClick()
  await new Promise((resolve) => setTimeout(resolve, 0))

  let tree = open()
  const optionValues = []
  eachNode(tree, (node) => {
    if (node.type === 'option') optionValues.push(node.props.value)
  })
  assert.ok(optionValues.includes('database'), `kind options missing database: ${optionValues.join(', ')}`)

  const findInput = (pattern) =>
    findNode(tree, (node) => node.type === 'input' && pattern.test(String(node.props.placeholder ?? '')))
  const nameInput = findInput(/github-token/)
  const serviceInput = findInput(/aliyun-ecs/)
  const aliasesInput = findInput(/gh,/)
  const secretInput = findNode(tree, (node) => node.type === 'input' && node.props?.type === 'password')
  assert.ok(nameInput, 'name input missing')
  assert.ok(serviceInput, 'service input missing')
  assert.ok(aliasesInput, 'aliases input missing')
  assert.ok(secretInput, 'secret input missing')

  const type = (node, value) => node.props.onChange({ target: { value } })
  type(nameInput, 'GitHub Token')
  type(secretInput, 'ghp_paneltest')
  type(serviceInput, 'github')
  type(aliasesInput, 'gh, git, ,GitHub_Token')
  await new Promise((resolve) => setTimeout(resolve, 0))

  tree = open()
  assert.match(textOf(tree), /github-token/, 'the normalized slug preview must be rendered from the typed name')

  const form = findNode(tree, (node) => node.type === 'form')
  assert.ok(form, 'editor form missing')
  const before = calls.length
  form.props.onSubmit({ preventDefault() {} })
  await new Promise((resolve) => setTimeout(resolve, 0))

  const posted = calls.slice(before).filter((call) => call.url === '/credential-vault/api/set')
  assert.equal(posted.length, 1, 'saving must post exactly once')
  const body = JSON.parse(posted[0].body)
  assert.equal(body.service, 'github')
  assert.deepEqual(body.aliases, ['gh', 'git', 'GitHub_Token'])
  assert.equal(body.kind, 'other')

  // The saved metadata must come back on screen: the list row shows the service,
  // and the detail card shows the service plus one chip per alias.
  const listText = textOf(open())
  assert.match(listText, /github/, 'the row subtitle must show the service')
  const row = findNode(open(), (node) => node.props?.['aria-pressed'] !== undefined && node.props?.role === 'button')
  assert.ok(row, 'credential row missing')
  row.props.onClick()
  await new Promise((resolve) => setTimeout(resolve, 0))
  const detailText = textOf(open())
  assert.match(detailText, /github/, 'the detail card must show the service')
  assert.match(detailText, /GitHub_Token/, 'the detail card must show the alias chips')
})

test('the update slots stay silent for a package this checkout does not carry', async () => {
  // Rendered, not inspected: both entries must produce nothing for a package that
  // is not in this checkout's bundle list, which is what keeps every other
  // plugin's page pixel-identical. Official bundles are excluded before any
  // request is made, so opening their pages costs nothing.
  const { React, render } = makeReactRuntime()
  let loaded = null
  globalThis.window = { __ModuleLoader__: { load: (definition) => (loaded = definition) } }
  await import(new URL(`../client.js?v=update-slots`, import.meta.url).href)
  const plugin = loaded.factory(() => React)

  const requests = []
  globalThis.fetch = async (url) => {
    requests.push(String(url))
    return { ok: true, status: 200, json: async () => ({ ok: true, bundles: [], last: null }) }
  }
  const t = (key) => key
  const action = plugin.__pluginUpdateAction
  const badge = plugin.__pluginUpdateBadge
  assert.equal(typeof action, 'function')
  assert.equal(typeof badge, 'function')

  for (const subject of [
    { kind: 'bundle', pkg: { name: '@deepseek-ai/dsh-base', installed: true } },
    { kind: 'item', id: 'settings' },
    { kind: 'row', pkg: { name: 'dsh-inventory', installed: true }, row: { rowId: 'x', moduleName: 'y', enabled: true } },
    { kind: 'bundle', pkg: { name: 'dsh-inventory', installed: false } },
  ]) {
    assert.equal(resolveTree(render(action, { subject, t })), null, `action rendered for ${JSON.stringify(subject)}`)
    assert.equal(resolveTree(render(badge, { subject, t })), null, `badge rendered for ${JSON.stringify(subject)}`)
  }
  assert.deepEqual(requests, [], 'a foreign or official page must not trigger a request')
})

test('the update action offers the target version once the host reports one', async () => {
  const { React, render, seedState } = makeReactRuntime()
  let loaded = null
  globalThis.window = { __ModuleLoader__: { load: (definition) => (loaded = definition) } }
  await import(new URL(`../client.js?v=update-action`, import.meta.url).href)
  const plugin = loaded.factory(() => React)
  // The real dictionary renders "更新到 {version}"; a key-echoing `t` would make
  // the version assertion vacuous.
  const dictionary = { updateTo: 'update to {version}', updateCurrent: 'already current', updateDone: 'updated' }
  const t = (key) => dictionary[key] ?? key
  const subject = { kind: 'bundle', pkg: { name: 'dsh-inventory', installed: true } }

  // What the host answers for a checkout that is one version behind.
  const status = {
    ok: true,
    bundles: [{ name: 'dsh-inventory', version: '0.6.0', nextVersion: '0.7.0', updatable: true }],
    last: null,
  }

  // The component also fetches on mount; answer with the same status so the
  // render loop settles on it rather than on a stale stub from another test.
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => status })

  seedState([status])
  const tree = resolveTree(render(plugin.__pluginUpdateAction, { subject, t }))
  assert.match(textOf(tree), /update to 0\.7\.0/, 'the button must name the target version')

  // Up to date: no button, and the page says so instead of showing nothing.
  seedState([{ ...status, bundles: [{ ...status.bundles[0], nextVersion: '0.6.0', updatable: false }] }])
  const current = resolveTree(render(plugin.__pluginUpdateAction, { subject, t }))
  assert.match(textOf(current), /already current/)
})

// ---- issue #51: export/import UI ------------------------------------------

async function bootVaultWithExportSpy() {
  const { calls, open } = await bootCredentialVault()
  return { calls, open }
}

test('#51 the export flow downloads via the injectable saveFile with no plaintext in transit', async () => {
  const base = await bootCredentialVault()
  // Re-boot with a saveFile spy: bootCredentialVault always builds its own ctx,
  // so we drive the component directly here instead.
  const saved = []
  const { React, render } = makeReactRuntime()
  const entries = [
    { name: 'github-token', kind: 'token', service: 'github', aliases: ['gh'], hasSecret: true, preview: 'gho_…un', username: null, url: null, note: null, updatedAt: '2026-11-04T00:00:00.000Z' },
  ]
  globalThis.window = { __ModuleLoader__: { load: (d) => (globalThis.window.loaded = d) }, confirm: () => true }
  await import(new URL(`../client.js?v=export-${Date.now()}`, import.meta.url).href)
  const module = globalThis.window.loaded.factory(() => React)
  const dictionary = {}
  module.apply({
    effect: (fn) => fn(),
    locale: { register: (ns, dict) => Object.assign(dictionary, dict.zh), bind: () => (key) => dictionary[key] ?? key },
    layout: { selectPanel() {} },
    slots: { inject: (name, factory) => factory(), register: (spec, component) => ({ spec, component }) },
  })
  const calls = []
  globalThis.fetch = async (url, options = {}) => {
    const path = String(url).split('?')[0]
    calls.push({ url: path, method: String(options.method ?? 'GET').toUpperCase(), body: options.body })
    const json = (value) => ({ ok: true, status: 200, json: async () => value })
    if (path === '/credential-vault/api/list') return json({ ok: true, entries })
    if (path === '/credential-vault/api/audit') return json({ ok: true, records: [] })
    if (path === '/credential-vault/api/export') {
      return json({ ok: true, filename: 'vault-20261104.dsvault', content: JSON.stringify({ format: 'dsh-credential-vault-export', payload: 'CIPHERTEXT' }) })
    }
    return json({ ok: true })
  }

  const tree = () => resolveTree(render(module.__credentialVault, {
    t: (key) => dictionary[key] ?? key,
    saveFile: (file) => { saved.push(file); return true },
  }))
  tree()
  await new Promise((resolve) => setTimeout(resolve, 0))

  // Open the export form.
  const exportButton = findNode(tree(), (node) => node.type === 'button' && /导出/.test(textOf(node)))
  assert.ok(exportButton, 'export button missing')
  exportButton.props.onClick()
  await new Promise((resolve) => setTimeout(resolve, 0))

  // Fill the two passphrase fields.
  let current = tree()
  const passInput = findNode(current, (node) => node.type === 'input' && node.props?.placeholder === '口令（至少 12 个字符）')
  const confirmInput = findNode(current, (node) => node.type === 'input' && node.props?.placeholder === '再输一遍口令')
  assert.ok(passInput && confirmInput, 'passphrase fields missing')
  passInput.props.onChange({ target: { value: 'correct horse battery' } })
  confirmInput.props.onChange({ target: { value: 'correct horse battery' } })
  await new Promise((resolve) => setTimeout(resolve, 0))

  const before = calls.filter((call) => call.url === '/credential-vault/api/export').length
  const form = findNode(tree(), (node) => node.type === 'form')
  form.props.onSubmit({ preventDefault() {} })
  await new Promise((resolve) => setTimeout(resolve, 0))

  assert.equal(saved.length, 1, 'saveFile must be called once')
  assert.equal(saved[0].filename, 'vault-20261104.dsvault')
  assert.ok(saved[0].text.includes('CIPHERTEXT'), 'the envelope ciphertext must be saved')
  // The envelope is ciphertext; the mocked list entry value must never appear.
  assert.equal(saved[0].text.includes('gho_…un'), false)
})

test('#51 mismatched passphrases block the export request entirely', async () => {
  const { React, render } = makeReactRuntime()
  const entries = []
  globalThis.window = { __ModuleLoader__: { load: (d) => (globalThis.window.loaded = d) }, confirm: () => true }
  await import(new URL(`../client.js?v=export-mismatch-${Date.now()}`, import.meta.url).href)
  const module = globalThis.window.loaded.factory(() => React)
  const dictionary = {}
  module.apply({
    effect: (fn) => fn(),
    locale: { register: (ns, dict) => Object.assign(dictionary, dict.zh), bind: () => (key) => dictionary[key] ?? key },
    layout: { selectPanel() {} },
    slots: { inject: (name, factory) => factory(), register: (spec, component) => ({ spec, component }) },
  })
  const calls = []
  const saved = []
  globalThis.fetch = async (url, options = {}) => {
    const path = String(url).split('?')[0]
    calls.push({ url: path, method: String(options.method ?? 'GET').toUpperCase(), body: options.body })
    const json = (value) => ({ ok: true, status: 200, json: async () => value })
    if (path === '/credential-vault/api/list') return json({ ok: true, entries })
    if (path === '/credential-vault/api/audit') return json({ ok: true, records: [] })
    return json({ ok: true })
  }
  const tree = () => resolveTree(render(module.__credentialVault, {
    t: (key) => dictionary[key] ?? key,
    saveFile: (file) => { saved.push(file); return true },
  }))
  tree()
  await new Promise((resolve) => setTimeout(resolve, 0))

  const exportButton = findNode(tree(), (node) => node.type === 'button' && /导出/.test(textOf(node)))
  exportButton.props.onClick()
  await new Promise((resolve) => setTimeout(resolve, 0))

  const passInput = findNode(tree(), (node) => node.type === 'input' && node.props?.placeholder === '口令（至少 12 个字符）')
  const confirmInput = findNode(tree(), (node) => node.type === 'input' && node.props?.placeholder === '再输一遍口令')
  passInput.props.onChange({ target: { value: 'correct horse battery' } })
  confirmInput.props.onChange({ target: { value: 'different pass phrase' } })
  await new Promise((resolve) => setTimeout(resolve, 0))

  const form = findNode(tree(), (node) => node.type === 'form')
  form.props.onSubmit({ preventDefault() {} })
  await new Promise((resolve) => setTimeout(resolve, 0))

  assert.equal(saved.length, 0, 'mismatch must not trigger a download')
  assert.equal(calls.filter((call) => call.url === '/credential-vault/api/export').length, 0, 'mismatch must not reach the network')
})

/**
 * Nav-rail shell (issue #91). The old segmented control is replaced by a left
 * navigation rail: two groups (概览 / 配置) holding the six views, each item a
 * button with a count where one exists. Pure shell — the views themselves and
 * the `view` state machine are unchanged.
 */
test('nav rail renders two groups with counts and highlights the current view', async () => {
  const { tree } = await bootPanel(SNAPSHOT, { version: 'rail-case' })

  const current = tree()
  // The segmented control is gone.
  assert.equal(findNode(current, (node) => node.props?.role === 'group' && node.props?.['aria-label'] === '工具管理'), null, 'the segmented control must not survive the rail')
  // The rail exists and carries the six items in two labelled groups.
  const rail = findNode(current, (node) => node.props?.['aria-label'] === '工具管理导航')
  assert.ok(rail, 'nav rail missing')
  assert.match(textOf(rail), /概览/)
  assert.match(textOf(rail), /配置/)
  // Rail items are reachable by view name (`aria-label` carries the label
  // without the count), so tests never depend on the count text to find them.
  const railItem = (view) =>
    findNode(rail, (node) => node.type === 'button' && node.props?.['aria-label'] === view)
  const overview = railItem('总览')
  assert.ok(overview, 'overview rail item missing')
  // Exact counts, so a wrong number turns the test red: this fixture shows
  // 3 packages + 1 MCP + 2 skills = 6, and the base snapshot has no workspaces.
  // #532: a rail row now starts with a 16px icon whose empty <path> elements add
  // whitespace to this file's naive textOf (arrays join with a space), so the
  // label+count are compared with whitespace normalised.
  const railText = (node) => textOf(node).replace(/\s+/g, ' ').trim()
  assert.equal(railText(overview), '总览 6', 'overview count must read packages+mcp+skills')
  assert.equal(overview.props['aria-current'], 'page', 'overview must be the highlighted default')
  assert.equal(railText(railItem('工作区')), '工作区 0', 'workspaces item must carry its zero count')
  assert.equal(railItem('工作区').props['aria-current'], 'false', 'workspaces must not be highlighted while overview is active')
  // The four config items carry no count and are not highlighted either.
  for (const label of ['同步', 'Web 搜索提供方', '提示词注入', '凭据保险库']) {
    const item = railItem(label)
    assert.ok(item, `${label} rail item missing`)
    assert.equal(item.props['aria-current'], 'false', `${label} must not be highlighted while overview is active`)
  }
  // Exact enumeration of the six views by aria-label (issue #93): the count
  // must not depend on the aria-current shape, nor on other labelled buttons
  // appearing inside the rail later.
  const railViews = ['总览', '工作区', '同步', 'Web 搜索提供方', '提示词注入', '凭据保险库']
  for (const view of railViews) {
    assert.ok(railItem(view), `${view} rail item missing`)
  }
  const railButtons = []
  eachNode(rail, (node) => {
    if (node.type === 'button' && railViews.includes(node.props?.['aria-label'])) railButtons.push(node)
  })
  assert.equal(railButtons.length, 6, `expected exactly the six named views, got ${railButtons.length}`)
})

test('nav rail switches views and keeps the workspace highlight through the detail page', async () => {
  const { tree } = await bootPanel(workspaceSnapshot(), { version: 'rail-flow' })

  // Rail collection enumerates the six views by name (issue #93) instead of
  // counting any labelled button — decoupled from the aria-current shape.
  const railViews = ['总览', '工作区', '同步', 'Web 搜索提供方', '提示词注入', '凭据保险库']
  const railItems = (current) => {
    const rail = findNode(current, (node) => node.props?.['aria-label'] === '工具管理导航')
    const found = []
    eachNode(rail, (node) => {
      if (node.type === 'button' && railViews.includes(node.props?.['aria-label'])) found.push(node)
    })
    return found
  }

  // Rail click routes to the workspace list, same as the old tab did.
  findNode(tree(), (node) => node.type === 'button' && node.props?.['aria-label'] === '工作区').props.onClick()
  let current = tree()
  assert.match(textOf(current), /Demo Workspace/, 'rail click must open the workspace list')
  // Exact count: this fixture declares two workspaces.
  let ws = railItems(current).find((node) => node.props?.['aria-label'] === '工作区')
  assert.equal(ws.props['aria-current'], 'page', 'workspaces must be highlighted on the list')
  assert.equal(textOf(ws).replace(/\s+/g, ' ').trim(), '工作区 2', 'workspaces item must carry the workspace count')

  // Opening a detail page keeps the highlight on 工作区.
  findNode(current, (node) => node.props?.role === 'button' && textOf(node).includes('Demo Workspace')).props.onClick()
  current = tree()
  assert.match(textOf(current), /工作区列表/, 'detail page missing')
  ws = railItems(current).find((node) => node.props?.['aria-label'] === '工作区')
  assert.equal(ws.props['aria-current'], 'page', 'workspaces must stay highlighted on the detail page')

  // Back on the rail: a config view mounts its own panel. The harness resolves
  // leaf components in their own hook namespaces (issue #93), so the vault
  // body itself must come up inside the panel tree: its mount fetch settles
  // and the empty state replaces the loading state. The routing assertion is
  // the resolved rail's aria-current — the behaviour a browser actually shows.
  findNode(current, (node) => node.type === 'button' && node.props?.['aria-label'] === '凭据保险库').props.onClick()
  current = tree() // mounts the vault view; its mount fetch fires during expansion
  await tick()
  current = tree() // re-render with the settled vault state
  const vaultItem = railItems(current).find((node) => node.props?.['aria-label'] === '凭据保险库')
  assert.ok(vaultItem, 'credentials rail item missing')
  assert.equal(vaultItem.props['aria-current'], 'page', 'credentials must be highlighted on the resolved tree')
  assert.match(textOf(current), /还没有保存的凭据/, 'the vault body must resolve in the panel tree and reach its idle empty state')
  assert.equal(textOf(current).includes('正在读取凭据'), false, 'the vault must not stay stuck in the loading state')
})

// ---- #178: a row whose badges overflow must not clip its switch ------------

test('every overview switch sits in a row that can wrap instead of clipping', async () => {
  // The card clips with overflow:hidden, and both the badges and the switch are
  // flexShrink:0. A row with many badges therefore pushes the switch past the
  // card edge, where it is silently cut off — invisible and unclickable. Wrapping
  // is the invariant that keeps it reachable.
  //
  // Scope: the overview only. The workspace detail page renders its rows through
  // S.row, which still has no flexWrap — #178 leaves that out of scope, so this
  // test must not claim to cover "every switch in the app".
  const panel = await bootPanel(toggleSnapshot({
    mcp: [
      mcpRow('long', { transport: 'stdio', source: 'home-patch', enabled: false, toolCount: 12, toggleable: false, disabledReason: 'no-writable-profile' }),
    ],
    skills: [
      skillRow('long-skill', { source: 'user-dsh', vaulted: false, global: true, edges: [{ kind: 'tool', id: 'a' }] }),
    ],
  }), { version: 'wrap-case' })
  const current = openSkillSection(panel)

  // An exact label set, not a lower bound: a `length >= 2` check stays green
  // even if the MCP switch disappears from the fixture, which would quietly
  // shrink what this test covers.
  const labels = switchesIn(current).map((node) => node.props['aria-label']).sort()
  assert.deepEqual(labels, ['long', 'long-skill'], 'the fixture must render exactly one MCP and one skill switch')

  const offenders = []
  eachNode(current, (node, parent) => {
    if (node.props?.role !== 'switch') return
    const style = parent?.props?.style ?? {}
    if (style.flexWrap !== 'wrap') {
      offenders.push((node.props['aria-label'] ?? '(unnamed)') + ' -> flexWrap=' + String(style.flexWrap))
    }
  })
  assert.deepEqual(offenders, [], 'a switch in a non-wrapping row can be clipped by the card')
})

test('provider detail shows the aborted-attempt counter (#340)', async () => {
  const state = {
    ok: true,
    generatedAt: 1,
    providers: [
      {
        id: 'tavily', kind: 'tavily', label: 'Tavily', enabled: true, rank: 1, keyPresent: true,
        balance: null,
        cooldown: { active: false, until: 0, reason: '', message: '' },
        stats: { calls: 5, successes: 3, failures: 1, aborts: 4, lastUsedAt: '2026-11-30T05:00:00.000Z' },
      },
      {
        id: 'exa', kind: 'exa', label: 'Exa', enabled: true, rank: 2, keyPresent: true,
        balance: null,
        cooldown: { active: false, until: 0, reason: '', message: '' },
        // An older runtime.json has no aborts field: it must render 0, not blank.
        stats: { calls: 1, successes: 0, failures: 1, lastUsedAt: null },
      },
    ],
  }
  const { tree } = await bootProviders(state)
  const pick = (label) => {
    const row = findNode(tree(), (node) => node.props?.['aria-label'] === label)
    assert.ok(row, `provider row ${label} missing`)
    findNode(row, (node) => typeof node.props?.onClick === 'function').props.onClick()
  }

  pick('Tavily · 优先级 1')
  assert.ok(
    findNode(tree(), (node) => textOf(node) === '中止 4'),
    'the detail pane must show the aborts label and its count',
  )

  pick('Exa · 优先级 2')
  assert.ok(
    findNode(tree(), (node) => textOf(node) === '中止 0'),
    'a missing aborts field renders as 0',
  )
})

// issue 499 / 528: the sync panel (仓库管理页面) renders as liquid-glass panes.
//
// The three cards in SyncPanel (config, diff, actions) must carry the glass
// surface class and no inline surface. The functional elements (config form,
// diff rows, action buttons) must still render — the glass is a visual layer,
// no routing, API or state logic changes.

test('sync panel renders liquid glass panels with functional elements intact', async () => {
  // Sync panel reads /inventory/sync, not the snapshot; provide diff data so
  // the diff card renders real rows (not the empty state).
  const syncPayload = {
    rows: [
      { key: 'plugin:dsh-tool-search', name: 'dsh-tool-search', kind: 'plugin', version: '0.1.8', status: 'outdated', requires: [] },
      { key: 'skill:officecli', name: 'officecli', kind: 'skill', version: null, status: 'missing', requires: [] },
      { key: 'mcp:officecli', name: 'officecli', kind: 'mcp', version: null, status: 'current', requires: [] },
    ],
    counts: { missing: 1, outdated: 1, blocked: 0, current: 1 },
    state: { repo: 'owner/repo', repoUrl: '', mode: 'github', ref: 'main', path: 'dsh-manifest.json', hasToken: false, machineId: 'test-machine' },
    capabilities: { canPull: true, canPublish: true },
    manifest: { fleetMachines: 1, publishedByThisMachine: true },
  }
  const { tree, calls } = await bootPanel(SNAPSHOT, {
    version: 'sync-glass',
    get: (url) => {
      if (String(url).startsWith('/inventory/sync')) return { ok: true, status: 200, json: () => syncPayload }
      return null
    },
  })

  // Navigate to the sync view via the rail.
  const rail = findNode(tree(), (node) => node.props?.['aria-label'] === '工具管理导航')
  assert.ok(rail, 'nav rail missing')
  const syncItem = findNode(rail, (node) => node.type === 'button' && node.props?.['aria-label'] === '同步')
  assert.ok(syncItem, 'sync rail item missing')
  syncItem.props.onClick()
  // The sync panel fetches /inventory/sync in an effect; let the async
  // fetch chain resolve before asserting. The test runtime's async scheduling
  // means the payload may or may not land; the glass card and config/action
  // assertions below are payload-independent.
  await tick()
  await tick()

  const current = tree()
  // The sync panel heading is present.
  assert.match(textOf(current), /跨机同步/, 'sync view heading must render')

  // Exactly three glass cards: config, diff, actions. Cards from the hidden
  // persistent hosts are skipped — they belong to other views.
  const glassCards = visibleCards(current)
  assert.equal(glassCards.length, 3, `expected exactly 3 glass cards, got ${glassCards.length}`)
  for (const card of glassCards) {
    assertGlassCard(card)
  }

  // The config card still renders its form fields (mode select + repo input).
  assert.match(textOf(current), /同步方式/, 'config form label must render')
  assert.match(textOf(current), /清单仓库/, 'repo field label must render')

  // The diff card renders with its title. Whether individual diff rows appear
  // depends on the async /inventory/sync fetch resolving in the test runtime;
  // the diff card itself (title + empty/populated state) is always rendered.
  assert.match(textOf(current), /清单差异/, 'diff card title must render (its own title, not the page title)')

  // The actions card still renders its buttons.
  assert.match(textOf(current), /保存配置/, 'save button must render')
  assert.match(textOf(current), /安装选中/, 'install button must render')
  assert.match(textOf(current), /发布本机清单/, 'publish button must render')
})

// issue 500 / 528: every view that renders a card gets the same surface for
// free, because the surface is one stylesheet class. This proves the overview
// shares it with the sync page — the "whole panel unified" requirement.
test('every card in the panel overview uses the same glass surface', async () => {
  const { tree } = await bootPanel(SNAPSHOT, { version: 'glass-all' })
  const current = tree()

  // The overview is the default view; its sections render cards with `inv-card`.
  const cards = visibleCards(current)
  assert.ok(cards.length >= 2, `the overview must render at least 2 cards, got ${cards.length}`)
  for (const card of cards) {
    assertGlassCard(card)
  }
})

// issue 501 / 528: blocks nested *inside* a glass card (prompt editor, provider
// stat grid) must NOT be glass — glass on glass has nothing left to refract and
// reads as a dirty smudge. They are `inv-inset`: a flat fill with a hairline.
//
// The old version of this test regex-matched the stylesheet source, which could
// not fail: the bug was in the two *call sites*, and the S.insetCard definition
// stayed intact when they regressed. This drives the real view instead.
test('inset blocks inside a glass card drop the glass traits', async () => {
  const { tree } = await bootPanel(SNAPSHOT, {
    version: 'inset-surface',
    get: (url) => {
      if (String(url).startsWith('/prompt-inject/state')) return { ok: true, status: 200, json: () => ({ text: 'hello' }) }
      return null
    },
  })

  const rail = findNode(tree(), (node) => node.props?.['aria-label'] === '工具管理导航')
  assert.ok(rail, 'nav rail missing')
  const promptItem = findNode(rail, (node) => node.type === 'button' && node.props?.['aria-label'] === '提示词注入')
  assert.ok(promptItem, 'prompt rail item missing')
  promptItem.props.onClick()
  await tick()
  await tick()

  const insets = []
  eachNode(tree(), (node) => {
    if (node.type === 'div' && String(node.props?.className ?? '').includes('inv-inset')) insets.push(node)
  })
  // If a call site regresses to `...S.card`, this block loses its `inv-inset`
  // marker and the count drops to 0 — the test goes red instead of silently
  // passing.
  assert.ok(insets.length >= 1, `the prompt view must render its inset editor block, got ${insets.length}`)
  for (const block of insets) {
    assert.doesNotMatch(
      String(block.props?.className ?? ''),
      /inv-glass/,
      'an inset block must not carry inv-glass: glass on glass has nothing left to refract',
    )
    const style = block.props?.style ?? {}
    for (const property of ['background', 'backgroundColor', 'border', 'boxShadow', 'backdropFilter']) {
      assert.equal(
        style[property],
        undefined,
        `an inset block keeps its surface in .inv-inset, but it declares inline ${property}`,
      )
    }
  }
})
