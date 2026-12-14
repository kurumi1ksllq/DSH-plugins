import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { bootPanel, findNode, textOf } from './support/panel-boot.mjs'

/**
 * #531 t5 — 总览与工作区视图重做（D1/D2/D3/D4/D7/D12）。
 *
 * 这份断言钉的是**归属与形状**，不是文案：
 *
 *   1. 两个 chip 属于它们过滤的段，不属于页面工具栏（D1/D2）。判定标准来自
 *      spec §4.1：切到工作区列表 / 同步 / 配置视图时，工具栏里不存在该 chip。
 *   2. 注意事项用 Notice 渲染在它真正相关的段里，8 条以上折叠并说明还有几条（D4）。
 *   3. MCP 段在真实行数（本机 6 条）下渲染正常：计数、行标题、状态徽标。
 *   4. 行内控件顺序固定（D7）：chevron → 主信息 → 徽标 → 行内按钮 → 开关 → 忙态。
 *   5. 新增代码的间距只用 token（两视图源码里没有裸 px；1px 边框也不在视图里）。
 *   6. 列表与详情之间的标题/工具栏/查询词一致且不丢（D12/#509）。
 *
 * 反向验证：把 chip 挪回页面工具栏、或把 Notice 挪回页面顶部、或把开关排到
 * 行内按钮前面，本文件都会变红。
 */

const HIDDEN_KEY = 'dsh-inventory:hidden-skills'
const read = (file) => readFileSync(new URL(`../client/30-views/${file}`, import.meta.url), 'utf8')

const MCP_NAMES = ['codegraph', 'rea', 'forma', 'qwen-image', 'davinci-resolve', 'blender']

/** Six MCP servers — the shape this machine actually reports (t12). */
const MCP_ROWS = MCP_NAMES.map((name, index) => ({
  entryId: 'mcp-' + name,
  server: name,
  transport: index % 2 === 0 ? 'stdio' : 'http',
  command: index % 2 === 0 ? `npx -y ${name}-mcp` : undefined,
  url: index % 2 === 0 ? undefined : `http://127.0.0.1:${7100 + index}/mcp`,
  enabled: index !== MCP_NAMES.length - 1,
  fiberPhase: 'active',
  status: index === 0 ? 'failed' : index === MCP_NAMES.length - 1 ? 'disabled' : 'connected',
  toolCount: index + 1,
  toolNames: index === 0 ? [] : [`${name}_tool`],
  source: 'home-patch',
  toggleable: true,
}))

const WARNINGS = [
  ...Array.from({ length: 10 }, (_, index) => ({ code: 'skill-ref-missing', message: `技能引用缺失：skill-${index} → refs/missing-${index}.md` })),
  { code: 'orphan-package', message: 'dsh-websearch-failover@0.9.0 is installed but no profile declares it' },
  { code: 'mcp-failed', message: 'MCP 服务器 rea 的连接条目启动失败' },
  { code: 'sessions-unreadable', message: '最近会话日志全部解析失败' },
]

const SNAPSHOT = {
  generatedAt: 1_767_000_000_000,
  profile: { dir: 'C:/p/desktop', bundles: ['dsh-inventory'] },
  packages: [
    { name: 'dsh-tool-search', version: '0.1.8', declaredBy: ['bundles'], installed: true, loaded: true, orphan: false, rowless: false, fiberPhase: 'active' },
    { name: '@deepseek-ai/dsh-base', version: '0.3.0', declaredBy: ['bundles'], installed: true, loaded: true, orphan: false, rowless: false, fiberPhase: 'active' },
  ],
  rows: [],
  mcp: MCP_ROWS,
  skills: [
    {
      name: 'office',
      description: 'Office documents through officecli',
      source: 'user-dsh',
      disabled: false,
      global: true,
      toggleable: true,
      edges: [{ id: 'officecli', kind: 'cli', confidence: 'high' }],
    },
    { name: 'office-docx', description: 'stub', source: 'user-dsh', disabled: true, global: true, toggleable: true, edges: [] },
    { name: 'vault-skill', description: 'parked', source: 'vault', vaulted: true, global: false, toggleable: true, edges: [] },
  ],
  tools: [],
  edges: [],
  workspaces: [
    {
      id: 'ws-1',
      title: 'Demo Workspace',
      path: 'D:/demo',
      default: true,
      available: true,
      mcp: { status: 'ok', servers: [{ name: 'codegraph', transport: 'stdio' }] },
      skills: [
        {
          source: 'project-dsh',
          dir: 'D:/demo/.dsh/skills',
          rank: 100,
          exists: true,
          skills: [{ name: 'office', description: 'Office documents through officecli', shadowed: false, linked: true }],
          diagnostics: [],
        },
      ],
      counts: { declared: 1, projectSkills: 1, sharedSkills: 0 },
    },
  ],
  globalMcp: [],
  gateServerNameSuffix: '-ws',
  workspaceRegistryAvailable: true,
  counts: { packages: 2, mcp: MCP_ROWS.length, skills: 3, workspaces: 1 },
  warnings: WARNINGS,
  globalToggle: { mcp: true, skill: true },
}

const RAIL = {
  workspaces: '工作区',
  sync: '同步',
  providers: 'Web 搜索提供方',
  prompt: '提示词注入',
  credentials: '凭据保险库',
}

/** Live-route stubs the persistent hosts fetch on mount. */
function live(url) {
  const text = String(url)
  if (text.startsWith('/inventory/sync')) {
    return { ok: true, status: 200, json: async () => ({ rows: [], counts: {}, state: {}, capabilities: {}, manifest: null }) }
  }
  if (text.startsWith('/prompt-inject')) return { ok: true, status: 200, json: async () => ({ text: '' }) }
  if (text.startsWith('/websearch-failover/api')) return { ok: true, status: 200, json: async () => ({ ok: true, providers: [], generatedAt: 1 }) }
  if (text.startsWith('/credential-vault/api')) return { ok: true, status: 200, json: async () => ({ ok: true, entries: [], records: [] }) }
  return null
}

let boots = 0
async function boot(extra = {}) {
  boots += 1
  return bootPanel({
    version: 't5-' + boots,
    snapshot: structuredClone(SNAPSHOT),
    get: live,
    ...extra,
  })
}

/** Depth-first walk with parent tracking (arrays keep their enclosing parent). */
function walk(node, visit, parent = null) {
  if (node === null || node === undefined || typeof node !== 'object') return
  if (Array.isArray(node)) {
    for (const child of node) walk(child, visit, parent)
    return
  }
  visit(node, parent)
  for (const child of node.children ?? []) walk(child, visit, node)
}

const classesOf = (node) => String(node.props?.className ?? '').split(/\s+/).filter(Boolean)
const hasClass = (node, name) => classesOf(node).includes(name)

/** Every node carrying a `data-action`, with its ancestor chain. */
function actionsWithPath(tree) {
  const found = []
  walk(tree, (node, parent) => {
    const id = node.props?.['data-action']
    if (typeof id === 'string') found.push({ id, node, parent })
  })
  return found
}

/** The `.inv-section` wrapper whose bar starts with `title`. */
function section(tree, title) {
  let hit = null
  walk(tree, (node) => {
    if (hit !== null) return
    if (!hasClass(node, 'inv-section')) return
    const bar = findNode(node, (child) => child.type === 'button' && hasClass(child, 'inv-section-head'))
    if (bar !== null && textOf(bar).trim().startsWith(title)) hit = node
  })
  return hit
}

/** The head band (bar + its tools) of a section. */
function headOf(sectionNode) {
  return (sectionNode.children ?? []).find((child) => child !== null && typeof child === 'object' && !hasClass(child, 'inv-section-body'))
}

/** `data-action`s that live inside one section's head band. */
function sectionActions(sectionNode) {
  const band = headOf(sectionNode)
  const found = []
  walk(band, (node) => {
    const id = node.props?.['data-action']
    if (typeof id === 'string') found.push(id)
  })
  return found
}

/** The page column's own blocks (toolbar, body blocks, hosts). */
function pageColumn(tree) {
  return findNode(tree, (node) => node.props?.style?.maxWidth !== undefined && node.props.style.maxWidth.endsWith('px'))
}

/** The toolbar's declared action ids. */
function toolbarActions(tree) {
  const bar = findNode(tree, (node) => node.props?.['data-toolbar'] === 'controls')
  if (bar === null) return null
  const found = []
  walk(bar, (node) => {
    const id = node.props?.['data-action']
    if (typeof id === 'string') found.push(id)
  })
  return found
}

test('#531 t5 chip 归属：页面工具栏没有 chip，两个 chip 各自在自己段的工具位', async () => {
  const panel = await boot({ storage: [[HIDDEN_KEY, JSON.stringify(['office-docx'])]] })
  const tree = panel.tree()

  // The page toolbar: refresh (nav) only. No chip of any view, and since #532
  // the generated-at stamp moved into the hero row.
  assert.deepEqual(toolbarActions(tree), [], 'the overview page toolbar must not carry a chip or a stamp')

  const packages = section(tree, '插件包')
  assert.ok(packages, 'packages section missing')
  assert.deepEqual(sectionActions(packages), ['official'], '显示官方条目 must be the packages section’s own tool')

  const skills = section(tree, '技能')
  assert.ok(skills, 'skills section missing')
  assert.ok(
    sectionActions(skills).includes('hiddenSkills'),
    '显示已隐藏 must be a tool of the skills section, not of the page',
  )
  // And it counts the hidden set, so it is the same control that used to live in
  // the toolbar.
  const chip = findNode(skills, (node) => node.props?.['data-action'] === 'hiddenSkills')
  assert.match(textOf(chip), /显示已隐藏 1/, 'the chip must count the hidden skills')
})

test('#531 t5 chip 不外溢：工作区列表 / 同步 / 配置视图的工具栏里没有它', async () => {
  const panel = await boot({ storage: [[HIDDEN_KEY, JSON.stringify(['office-docx'])]] })

  const assertNoChip = (label) => {
    const tree = panel.tree()
    const bar = findNode(tree, (node) => node.props?.['data-toolbar'] === 'controls')
    const ids = []
    walk(bar, (node) => {
      const id = node.props?.['data-action']
      if (typeof id === 'string') ids.push(id)
    })
    assert.deepEqual(ids.filter((id) => id === 'hiddenSkills' || id === 'official'), [], `${label} must not carry a skills chip`)
  }

  for (const [view, label] of Object.entries(RAIL)) {
    const entry = findNode(panel.tree(), (node) => node.type === 'button' && node.props?.['aria-label'] === label)
    assert.ok(entry, `rail entry missing: ${label}`)
    entry.props.onClick()
    panel.render()
    await new Promise((resolve) => setTimeout(resolve, 20))
    assertNoChip(view)
    // The workspace detail is a skill surface: it DOES declare the chip.
    if (view === 'workspaces') {
      const card = findNode(panel.tree(), (node) => node.props?.role === 'button' && textOf(node).includes('Demo Workspace'))
      assert.ok(card, 'workspace card missing')
      card.props.onClick()
      panel.render()
      await new Promise((resolve) => setTimeout(resolve, 20))
      const detailSkills = section(panel.tree(), '技能')
      assert.ok(detailSkills, 'detail skills section missing')
      assert.ok(
        sectionActions(detailSkills).includes('hiddenSkills'),
        'the workspace detail’s skills section must declare 显示已隐藏',
      )
      assert.deepEqual(
        toolbarActions(panel.tree()).filter((id) => id === 'hiddenSkills'),
        [],
        'nor may the detail page put it back in the toolbar',
      )
    }
  }
})

test('#531 t5 注意事项：Notice 落在相关段内，超过 3 条折叠并说明还有几条', async () => {
  const panel = await boot()

  // #532: a section's warnings live in its own pane, so the folded skills
  // section shows a `⚠ N` chip instead of the notice. Expand it first.
  const closed = findNode(section(panel.tree(), '技能'), (node) => hasClass(node, 'inv-section-head'))
  closed.props.onClick()
  panel.render()
  await new Promise((resolve) => setTimeout(resolve, 10))

  const tree = panel.tree()

  const skills = section(tree, '技能')
  const skillNotice = findNode(skills, (node) => hasClass(node, 'inv-notice'))
  assert.ok(skillNotice, 'the skills section must render its own notice')
  assert.match(textOf(skillNotice), /技能引用缺失/, 'skill-reference warnings must land in the skills section')

  const packages = section(tree, '插件包')
  const packageNotice = findNode(packages, (node) => hasClass(node, 'inv-notice'))
  assert.ok(packageNotice, 'the packages section must render its own notice')
  assert.match(textOf(packageNotice), /no profile declares/, 'package warnings must land in the packages section')

  const mcp = section(tree, 'MCP 服务器')
  assert.match(textOf(findNode(mcp, (node) => hasClass(node, 'inv-notice')) ?? { children: '' }), /rea/, 'MCP warnings must land in the MCP section')

  // Neither section-scoped notice may also sit on the page itself: the page keeps
  // only the warnings that name no section (here: the unreadable session logs).
  const column = pageColumn(tree)
  const pageNotices = (column.children ?? []).filter((child) => child !== null && typeof child === 'object' && hasClass(child, 'inv-notice'))
  assert.equal(pageNotices.length, 1, 'exactly one page-level notice: the warning no section owns')
  assert.match(textOf(pageNotices[0]), /会话日志/, 'the page-level notice is the session-scan warning')

  // 10 entries, limit 3 (#532: an in-section strip shows three and counts the rest).
  const rows = []
  walk(skillNotice, (node) => {
    if (node.type === 'li') rows.push(node)
  })
  assert.equal(rows.length, 3, 'the strip folds past three entries')
  const more = findNode(skillNotice, (node) => node.type === 'button' && /还有 7 条/.test(textOf(node)))
  assert.ok(more, 'the fold must say how many entries are left')
  more.props.onClick()
  panel.render()
  const expanded = []
  walk(findNode(section(panel.tree(), '技能'), (node) => hasClass(node, 'inv-notice')), (node) => {
    if (node.type === 'li') expanded.push(node)
  })
  assert.equal(expanded.length, 10, 'expanding must show every entry')
  const collapse = findNode(section(panel.tree(), '技能'), (node) => node.type === 'button' && textOf(node).trim() === '收起')
  assert.ok(collapse, 'the expanded notice must offer 收起')
  collapse.props.onClick()
  panel.render()
  const folded = []
  walk(findNode(section(panel.tree(), '技能'), (node) => hasClass(node, 'inv-notice')), (node) => {
    if (node.type === 'li') folded.push(node)
  })
  assert.equal(folded.length, 3, '收起 must fold it back to the limit')
})

test('#531 t5 MCP 段在 6 条真实行下渲染正常（计数 / 标题 / 状态徽标）', async () => {
  const panel = await boot()
  const tree = panel.tree()

  const mcp = section(tree, 'MCP 服务器')
  assert.ok(mcp, 'MCP section missing')
  const bar = findNode(mcp, (node) => node.type === 'button' && hasClass(node, 'inv-section-head'))
  assert.match(textOf(bar), new RegExp(`6\\s*项`), 'the section count must be the six real rows')

  const switches = []
  walk(mcp, (node) => {
    if (node.props?.role === 'switch') switches.push(node.props['aria-label'])
  })
  assert.deepEqual(switches.sort(), [...MCP_NAMES].sort(), 'every MCP row must render its own named switch')

  for (const name of MCP_NAMES) {
    const row = findNode(mcp, (node) => node.props?.style?.minHeight === '56px' && findNode(node, (child) => child.type === 'span' && textOf(child) === name) !== null)
    assert.ok(row, `row for ${name} missing`)
    const rowText = textOf(row)
    assert.match(rowText, /\d+ 个工具/, `row ${name} has no tool-count badge`)
    assert.match(rowText, /stdio|http/, `row ${name} has no transport badge`)
  }
  // The three states present in the fixture each get their own badge.
  assert.match(textOf(mcp), /失败/, 'the failed server must read as 失败')
  assert.match(textOf(mcp), /已连接/, 'a connected server must read as 已连接')
  assert.match(textOf(mcp), /已停用/, 'a disabled server must read as 已停用')
})

test('#531 t5 行内控件顺序固定：chevron → 主信息 → 徽标 → 行内按钮 → 开关 → 忙态', async () => {
  const panel = await boot({ storage: [[HIDDEN_KEY, JSON.stringify(['office-docx'])]] })
  const open = (title) => {
    const bar = findNode(panel.tree(), (node) => node.type === 'button' && hasClass(node, 'inv-section-head') && textOf(node).trim().startsWith(title))
    assert.ok(bar, `${title} section header missing`)
    bar.props.onClick()
    panel.render()
  }
  open('技能')
  const tree = panel.tree()
  const skills = section(tree, '技能')
  const row = findNode(
    skills,
    (node) => node.props?.style?.minHeight === '56px' && findNode(node, (child) => child.type === 'span' && textOf(child) === 'vault-skill') !== null,
  )
  assert.ok(row, 'vaulted skill row missing')
  const head = (row.children ?? [])[0]
  assert.ok(typeof head === 'object' && head !== null, 'row head missing')

  const slots = head.children.filter((child) => child !== null && typeof child === 'object')
  assert.ok(hasClass(slots[0], 'inv-chev'), 'the first slot must be the chevron')
  assert.equal(slots[1].props?.style?.flexDirection, 'column', 'the second slot must be the main information column')
  assert.equal(slots[2].props?.style?.flexWrap, 'wrap', 'the badge slot must be the one that wraps')
  // Trailing, in order: the inline text button (move-out), then the hide icon.
  const texts = slots.slice(3)
  assert.match(textOf(texts[0]), /移回全局根/, 'the inline button must come before the switch')
  assert.equal(texts[1].type, 'button', 'the hide control must be a button')
  // A vaulted row has no global switch; a switchable row puts its switch last.
  // (The MCP section is open from the first paint — clicking it would fold it.)
  const mcpRow = findNode(
    section(panel.tree(), 'MCP 服务器'),
    (node) => node.props?.style?.minHeight === '56px' && findNode(node, (child) => child.type === 'span' && textOf(child) === 'codegraph') !== null,
  )
  assert.ok(mcpRow, 'MCP row missing')
  const mcpSlots = mcpRow.children[0].children.filter((child) => child !== null && typeof child === 'object')
  const switchAt = mcpSlots.findIndex((child) => child.props?.role === 'switch')
  assert.equal(switchAt, mcpSlots.length - 1, 'the switch is the last control of its row (only a busy spinner may follow)')
  assert.ok(hasClass(mcpSlots[0], 'inv-chev'), 'the MCP row must start with its chevron')
})

test('#531 t5 间距只用 token：两个视图分片里没有裸 px', () => {
  for (const file of ['10-overview.js', '20-workspaces.js']) {
    const source = read(file)
    assert.doesNotMatch(source, /\d+(\.\d+)?px/, `${file} carries a bare pixel value; spacing and type must come from the tokens`)
  }
  // The rhythm is one definition per gap: the pane sits 8px under its own head
  // band (#532), and the head band carries no separator of its own — the page
  // column's 16px gap is the block rhythm.
  const styles = readFileSync(new URL('../client/10-design/10-styles.js', import.meta.url), 'utf8')
  assert.match(styles, /\.inv-section-body \{ margin-block-start: var\(--inv-section-gap\); \}/, 'the bar-to-pane gap must come from --inv-section-gap')
  assert.doesNotMatch(styles, /S\.sectionHeadRow = \{[^}]*marginTop/, 'the head band must not own a second block separator')
})

test('#531 t5 列表 ↔ 详情：标题与工具栏一致，详情折叠状态不丢', async () => {
  const panel = await boot()
  const entry = findNode(panel.tree(), (node) => node.type === 'button' && node.props?.['aria-label'] === RAIL.workspaces)
  entry.props.onClick()
  panel.render()
  await new Promise((resolve) => setTimeout(resolve, 20))

  const listToolbar = toolbarActions(panel.tree())
  const input = findNode(panel.tree(), (node) => node.type === 'input' && node.props?.['aria-label'] === '搜索工作区')
  assert.ok(input, 'the list page has no search field')
  input.props.onChange({ target: { value: 'demo' } })
  panel.render()

  const card = findNode(panel.tree(), (node) => node.props?.role === 'button' && textOf(node).includes('Demo Workspace'))
  assert.ok(card, 'the filtered workspace card is missing')
  card.props.onClick()
  panel.render()
  await new Promise((resolve) => setTimeout(resolve, 20))

  // Same declared toolbar actions (refresh + stamp), a search field in the same
  // slot, and the way back. Entering a workspace clears the LIST query on
  // purpose: the detail's search filters MCP servers and skills, not workspaces,
  // so carrying "demo" over would filter a list it was never meant for.
  assert.deepEqual(toolbarActions(panel.tree()), listToolbar, 'the detail page must declare the same toolbar as the list')
  const detailInput = findNode(panel.tree(), (node) => node.type === 'input' && node.props?.['aria-label'] === '搜索 MCP 与技能')
  assert.ok(detailInput, 'the detail page has no search field')
  assert.equal(detailInput.props.value, '', 'the detail page starts with its own, empty query')
  assert.match(textOf(panel.tree()), /MCP 服务器/, 'the detail page must render its MCP section')

  // The detail's own state survives a round trip: folding its MCP section away,
  // leaving, and coming back must not re-open it (the shell owns the state, the
  // view only reads it).
  const mcpBar = findNode(panel.tree(), (node) => node.type === 'button' && hasClass(node, 'inv-section-head') && textOf(node).trim().startsWith('MCP 服务器'))
  mcpBar.props.onClick()
  panel.render()

  const back = findNode(panel.tree(), (node) => node.type === 'button' && textOf(node).includes('工作区列表'))
  assert.ok(back, 'the detail page has no way back')
  back.props.onClick()
  panel.render()
  await new Promise((resolve) => setTimeout(resolve, 20))
  const backInput = findNode(panel.tree(), (node) => node.type === 'input' && node.props?.['aria-label'] === '搜索工作区')
  assert.ok(backInput, 'the list must come back with its own search field')
  assert.deepEqual(toolbarActions(panel.tree()), listToolbar, 'the list must come back with its own toolbar')

  // Re-enter: the fold we closed is still closed (state not lost).
  const cardAgain = findNode(panel.tree(), (node) => node.props?.role === 'button' && textOf(node).includes('Demo Workspace'))
  cardAgain.props.onClick()
  panel.render()
  await new Promise((resolve) => setTimeout(resolve, 20))
  const reopened = findNode(panel.tree(), (node) => node.type === 'button' && hasClass(node, 'inv-section-head') && textOf(node).trim().startsWith('MCP 服务器'))
  assert.equal(reopened.props['aria-expanded'], 'false', 'the detail page must keep its fold state across a round trip')
})
