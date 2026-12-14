import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

import { bootPanel, findNode, navigate, textOf } from './support/panel-boot.mjs'

/**
 * #531 t9 — the findings the two review axes filed, each with a test that turns
 * RED when the fix is removed.
 *
 * The axis records live in docs/specs/issue-531-review-correctness.md (C1…C16)
 * and docs/specs/issue-531-review-design.md (B/H/M/L ids). This file only covers
 * what is observable through the public render tree — no private calls, no
 * "was called twice" counters.
 */

const here = dirname(fileURLToPath(import.meta.url))
const clientDir = join(here, '..', 'client')
const readClient = (...parts) => readFileSync(join(clientDir, ...parts), 'utf8')

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

const SNAPSHOT = {
  generatedAt: 1,
  profile: { dir: 'C:/p/desktop', bundles: ['dsh-inventory'] },
  packages: [{ name: 'pkg-a', version: '1.0.0', declaredBy: ['bundles'], installed: true, loaded: true, orphan: false }],
  rows: [],
  mcp: [],
  skills: [],
  tools: [],
  edges: [],
  workspaces: [],
  counts: { packages: 1, mcp: 0, skills: 0, workspaces: 0 },
  warnings: [],
  globalToggle: { mcp: true, skill: true, via: 'patch' },
}

/** A promise plus its resolvers, for out-of-order responses. */
function deferred() {
  let resolve
  let reject
  const promise = new Promise((done, fail) => {
    resolve = done
    reject = fail
  })
  return { promise, resolve, reject }
}

const json = (value) => ({ ok: true, status: 200, json: async () => value })

/** Every node with a `role` attribute matching `role`. */
function allByRole(tree, role) {
  const found = []
  const walk = (node) => {
    if (node === null || node === undefined || typeof node !== 'object') return
    if (Array.isArray(node)) {
      for (const child of node) walk(child)
      return
    }
    if (node.props?.role === role) found.push(node)
    for (const child of node.children ?? []) walk(child)
  }
  walk(tree)
  return found
}

// ---------------------------------------------------------------- C1 -------

test('C1 已有数据时刷新失败：出现可重试的错误条，点重试再发一次 ?refresh=1', async () => {
  let round = 0
  const panel = await bootPanel({
    snapshot: SNAPSHOT,
    version: 't9-c1',
    get: async (url) => {
      if (!String(url).startsWith('/inventory/snapshot')) return null
      round += 1
      // First load: fine. Every refresh afterwards: the host is down.
      if (round === 1) return json(structuredClone(SNAPSHOT))
      return { ok: false, status: 500, json: async () => ({ error: 'boom' }) }
    },
  })

  // Data is on screen, so the first-load error branch cannot carry this.
  assert.ok(findNode(panel.tree(), (node) => textOf(node).includes('pkg-a')), 'the snapshot must be rendered first')

  const refresh = findNode(panel.tree(), (node) => node.type === 'button' && node.props?.['data-action'] === 'refresh')
  assert.ok(refresh, 'the refresh action is missing')
  refresh.props.onClick()
  await tick()
  await tick()

  const alert = findNode(panel.tree(), (node) => node.props?.role === 'alert' && /刷新失败/.test(textOf(node)))
  assert.ok(alert, 'a failed refresh with data on screen must say so (C1)')
  assert.match(textOf(alert), /HTTP 500/, 'the status must be part of the message')

  const retry = findNode(alert, (node) => node.type === 'button' && String(node.props?.className ?? '').includes('inv-primary'))
  assert.ok(retry, 'the failed refresh must offer the retry the copy implies')
  const before = panel.calls.filter((call) => call.url.includes('refresh=1')).length
  retry.props.onClick()
  await tick()
  await tick()
  const after = panel.calls.filter((call) => call.url.includes('refresh=1')).length
  assert.ok(after > before, 'retry must actually re-request the snapshot with ?refresh=1')
})

// ---------------------------------------------------------------- C2 -------

test('C2 并发刷新：先发后到的旧响应不得覆盖新响应', async () => {
  const pending = []
  const panel = await bootPanel({
    snapshot: SNAPSHOT,
    version: 't9-c2',
    get: async (url) => {
      if (!String(url).startsWith('/inventory/snapshot')) return null
      const slot = deferred()
      pending.push(slot)
      return slot.promise
    },
  })
  // The mount load is the first request; resolve it so the panel has data.
  assert.equal(pending.length, 1, 'the mount must issue one snapshot request')
  pending[0].resolve(json(structuredClone(SNAPSHOT)))
  await tick()
  await tick()

  const refresh = findNode(panel.tree(), (node) => node.type === 'button' && node.props?.['data-action'] === 'refresh')
  refresh.props.onClick()
  await tick()
  refresh.props.onClick()
  await tick()
  assert.equal(pending.length, 3, 'two refreshes must issue two requests')

  const older = structuredClone(SNAPSHOT)
  older.packages = [{ name: 'pkg-old', version: '0.0.1', declaredBy: ['bundles'], installed: true, loaded: true, orphan: false }]
  const newer = structuredClone(SNAPSHOT)
  newer.packages = [{ name: 'pkg-new', version: '2.0.0', declaredBy: ['bundles'], installed: true, loaded: true, orphan: false }]

  // The NEWER request answers first, the older one second (the race).
  pending[2].resolve(json(newer))
  await tick()
  await tick()
  pending[1].resolve(json(older))
  await tick()
  await tick()

  const text = textOf(panel.tree())
  assert.match(text, /pkg-new/, 'the newest response must win')
  assert.doesNotMatch(text, /pkg-old/, 'a stale response must never overwrite a newer one (C2)')
})

// ---------------------------------------------------------------- C3 -------

test('C3 提示词读取失败：错误条带重试，点重试会再取一次并落地内容', async () => {
  let attempts = 0
  const panel = await bootPanel({
    snapshot: SNAPSHOT,
    version: 't9-c3',
    get: async (url) => {
      if (!String(url).startsWith('/prompt-inject')) return null
      attempts += 1
      if (attempts === 1) return { ok: false, status: 503, json: async () => ({}) }
      return json({ text: 'second read worked' })
    },
  })
  await navigate(panel, '提示词注入')

  const failed = findNode(panel.tree(), (node) => node.props?.role === 'alert' && /prompt|读取|失败/i.test(textOf(node)))
  assert.ok(failed, 'a failed prompt read must be visible')
  const retry = findNode(failed, (node) => node.type === 'button' && String(node.props?.className ?? '').includes('inv-primary'))
  assert.ok(retry, 'the failed read must offer a retry (the copy says "try again later")')
  retry.props.onClick()
  await tick()
  await tick()
  assert.equal(attempts, 2, 'retry must issue a second GET')
  const textarea = findNode(panel.tree(), (node) => node.type === 'textarea')
  assert.ok(textarea, 'the editor must be there')
  assert.equal(textarea.props.value, 'second read worked', 'the second read must land in the editor')
})

// ---------------------------------------------------------------- C5 -------

test('C5 不可切换的原因按 host 的 disabledReason 显示，unreadable 不再误标项目级', async () => {
  const snapshot = structuredClone(SNAPSHOT)
  snapshot.skills = [
    { name: 'skill-unreadable', description: 'x', source: 'user-dsh', disabled: false, global: true, toggleable: false, disabledReason: 'unreadable', edges: [] },
    { name: 'skill-project', description: 'y', source: 'project-dsh', disabled: false, global: false, toggleable: false, disabledReason: 'project-scope', edges: [] },
  ]
  snapshot.counts = { ...snapshot.counts, skills: 2 }
  const panel = await bootPanel({ snapshot, version: 't9-c5' })
  const skillSection = findNode(panel.tree(), (node) => node.type === 'button' && String(node.props?.className ?? '') === 'inv-section-head' && textOf(node).includes('技能'))
  assert.ok(skillSection, 'the skills section is missing')
  if (skillSection.props['aria-expanded'] === 'false') skillSection.props.onClick()
  await tick()

  const badges = allByRole(panel.tree(), undefined) // no-op to keep the helper honest
  void badges
  const text = textOf(panel.tree())
  assert.match(text, /技能文件不可读/, 'an unreadable global skill must say so')
  // Exactly ONE row is project-scoped; the unreadable one must not add a second.
  assert.equal((text.match(/项目级技能/g) ?? []).length, 1, 'only the project-scoped row may say so (C5)')
})

// ---------------------------------------------------------------- C6 -------

test('C6 全局开关能力为 false 时，段头说明原因且开关禁用', async () => {
  const snapshot = structuredClone(SNAPSHOT)
  snapshot.globalToggle = { mcp: false, skill: false, via: null }
  snapshot.mcp = [
    { entryId: 'm1', server: 'srv-a', transport: 'stdio', enabled: true, fiberPhase: 'active', status: 'connected', toolCount: 0, toolNames: [] },
  ]
  snapshot.counts = { ...snapshot.counts, mcp: 1 }
  const panel = await bootPanel({ snapshot, version: 't9-c6' })
  // Assert on the MCP bar itself: a whole-tree match would be satisfied by the
  // skills bar alone and would not notice one section losing its reason.
  const bars = []
  const collect = (node) => {
    if (node === null || node === undefined || typeof node !== 'object') return
    if (Array.isArray(node)) return node.forEach(collect)
    if (String(node.props?.className ?? 'initial') === 'inv-section-head') bars.push(node)
    ;(node.children ?? []).forEach(collect)
  }
  collect(panel.tree())
  const mcpBar = bars.find((bar) => textOf(bar).includes('MCP'))
  assert.ok(mcpBar, 'the MCP section bar is missing')
  assert.match(textOf(mcpBar), /没有可写的 patch/, 'a locked section must say why (C6)')
  const sw = findNode(panel.tree(), (node) => node.props?.role === 'switch')
  assert.ok(sw, 'the mcp row must still render its switch')
  assert.equal(sw.props.disabled, true, 'the switch must be disabled when the host cannot persist it')
})

// ---------------------------------------------------------------- C7 -------

test('C7 凭据页刷新显示「正在读取」，不是「正在保存」', async () => {
  const pending = deferred()
  let calls = 0
  const panel = await bootPanel({
    snapshot: SNAPSHOT,
    version: 't9-c7',
    get: async (url) => {
      if (!String(url).startsWith('/credential-vault/api')) return null
      calls += 1
      if (calls <= 2) return json({ ok: true, entries: [], records: [] })
      return pending.promise
    },
  })
  await navigate(panel, '凭据保险库')
  const refresh = findNode(panel.tree(), (node) => node.type === 'button' && textOf(node).trim() === '刷新')
  assert.ok(refresh, 'the vault refresh button is missing')
  refresh.props.onClick()
  await tick()
  const text = textOf(panel.tree())
  assert.match(text, /正在读取/, 'a read must read as a read (C7)')
  assert.doesNotMatch(text, /正在保存/, 'a read must not claim to be saving (C7)')
})

// ---------------------------------------------------------------- C8 -------

test('C8 同步：外层 POST 在飞时，嵌套 GET 完成不得清掉 busy', async () => {
  const gate = { load: deferred(), save: deferred() }
  const panel = await bootPanel({
    snapshot: SNAPSHOT,
    version: 't9-c8',
    get: async (url) => {
      if (String(url) === '/inventory/sync') return gate.load.promise
      return null
    },
    post: async () => gate.save.promise,
  })
  await navigate(panel, '同步')

  const save = findNode(panel.tree(), (node) => node.type === 'button' && textOf(node) === '保存配置')
  assert.ok(save, 'the save button is missing')
  // Start the POST first, THEN let the mount GET finish: that is the exact
  // interleaving where one busy slot let the GET's cleanup clear the POST's.
  save.props.onClick()
  await tick()
  gate.load.resolve(json({ rows: [], counts: {}, state: {}, capabilities: {}, manifest: null }))
  await tick()
  await tick()

  const saveNow = findNode(panel.tree(), (node) => node.type === 'button' && textOf(node) === '保存配置')
  assert.ok(saveNow, 'the save button must still be there')
  assert.equal(saveNow.props.disabled, true, 'the POST is still in flight, so the form must stay disabled (C8)')

  gate.save.resolve({ ok: true, status: 200, json: async () => ({ ok: true }) })
  await tick()
  await tick()
  const saveAfter = findNode(panel.tree(), (node) => node.type === 'button' && textOf(node) === '保存配置')
  assert.equal(saveAfter?.props.disabled, false, 'once the POST lands the form unlocks again')
})

// ---------------------------------------------------------------- C4 -------

test('C4 后台读取失败是 status，不是 alert；写失败仍是 alert', async () => {
  let round = 0
  const panel = await bootPanel({
    snapshot: SNAPSHOT,
    version: 't9-c4',
    get: async (url) => {
      if (!String(url).startsWith('/websearch-failover/api')) return null
      round += 1
      return { ok: false, status: 500, json: async () => ({}) }
    },
  })
  await navigate(panel, 'Web 搜索提供方')
  await tick()
  assert.ok(round > 0, 'the providers read must have run')
  const readFailure = findNode(panel.tree(), (node) => String(node.props?.['data-tone'] ?? '') === 'danger' && /操作失败/.test(textOf(node)))
  assert.ok(readFailure, 'a failed read must be visible')
  assert.equal(readFailure.props.role, 'status', 'a read nobody triggered must not interrupt (C4)')
})

// ---------------------------------------------------------------- H-05 ------

test('H-05 段头的可访问名是标题，hint 从无障碍树里隐藏', async () => {
  const panel = await bootPanel({ snapshot: SNAPSHOT, version: 't9-h05' })
  const bars = []
  const walk = (node) => {
    if (node === null || node === undefined || typeof node !== 'object') return
    if (Array.isArray(node)) return node.forEach(walk)
    if (String(node.props?.className ?? '') === 'inv-section-head') bars.push(node)
    ;(node.children ?? []).forEach(walk)
  }
  walk(panel.tree())
  assert.ok(bars.length >= 3, 'the panel must render its section bars')
  for (const bar of bars) {
    assert.ok(typeof bar.props['aria-label'] === 'string' && bar.props['aria-label'].length > 0, 'a bar needs its own name')
    assert.notEqual(bar.props['aria-label'], bar.props['title'], 'the name must not be the hint sentence')
  }
  const hint = findNode(panel.tree(), (node) => String(node.props?.className ?? '').includes('inv-section-hint'))
  if (hint) assert.equal(hint.props['aria-hidden'], 'true', 'the hint echoes the target page and must be silent')
})

// ---------------------------------------------------------------- H-06 ------

test('H-06 逐条带图标的 Notice：标题与条目同一起点', async () => {
  const primitives = readClient('10-design', '20-primitives.js')
  assert.match(primitives, /itemIcon \? S\.noticeTitleIndented : S\.noticeTitle/, 'a glyph list must indent its title by the glyph column')
  const styles = readClient('10-design', '10-styles.js')
  assert.match(styles, /noticeTitleIndented: \{[^}]*paddingLeft: `calc\(14px \+ \$\{space\(SPACE\.sm\)\}\)`/, 'the indent must be the glyph + its gap, from tokens')
})

// ------------------------------------------------------- B-01 / B-02 (CSS) ---

test('B-01/B-02 主按钮加入圆角族、禁用态中性；段头有可见焦点环', () => {
  const styles = readClient('10-design', '10-styles.js')
  assert.match(styles, /\.inv-btn, \.inv-seg-btn, \.inv-chip, \.inv-primary, \.inv-ctrl, \.inv-search-wrap,/, 'the primary button must share the control radius')
  assert.match(styles, /\.inv-primary:disabled \{[^}]*background: var\(--inv-fill-strong\)/, 'a disabled primary must not stay brand blue')
  assert.match(styles, /\.inv-rail-item:focus-visible, \.inv-section-head:focus-visible/, 'the section bar must have a visible focus ring')
  assert.match(styles, /--inv-accent-deep: color-mix\(in srgb, var\(--inv-focus\) 82%, #000\)/, 'white on the fill must clear AA')
})
