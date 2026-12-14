import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { bootPanel, findNode, resolveTree, textOf } from './support/panel-boot.mjs'

/**
 * #532 — 设计层契约：段间距、告警归位、实时设置合卡、统计四等分、左栏几何。
 *
 * 这些断言是**先红的契约**，钉的是 spec §2 冻结的数值与归属，不是实现细节：
 *
 *   1. 块间距 16 只由页面列给；段头 → 面板 8 有自己的 token；段头行不再自带
 *      marginTop（33px 的成因）。视图里不允许出现 `8px` / `16px` 字面量。
 *   2. 告警是 body 的第一行（展开态）或 bar 上的 `⚠ N` 芯片（折叠态），
 *      不再有独立的 notice 槽。
 *   3. 三个实时设置入口是**一张卡 + 3 行**，不是 3 张独立的 link bar。
 *   4. 统计卡片是 4 格，格间 1px hairline，第一格没有左边线。
 *   5. 左栏 200 / 8 / 36 / 12，选中 10% 填充 + 2px 蓝轨，组标题 11px/600，
 *      组间分隔线只在第二组前，六项图标由 `groups[].items[].icon` 下发。
 *
 * 反向验证：把 `S.sectionHeadRow.marginTop` 加回 16、把告警槽挪回段头下、
 * 把三个 link 拆回三张 bar、统计改回 auto-fit、左栏改回 204/10/22，本文件都会变红。
 */

const MCP_ROWS = [
  {
    entryId: 'mcp-codegraph',
    server: 'codegraph',
    transport: 'stdio',
    command: 'npx -y codegraph-mcp',
    enabled: true,
    fiberPhase: 'active',
    status: 'failed',
    toolCount: 0,
    toolNames: [],
    source: 'home-patch',
    toggleable: true,
  },
  {
    entryId: 'mcp-rea',
    server: 'rea',
    transport: 'http',
    url: 'http://127.0.0.1:7100/mcp',
    enabled: true,
    fiberPhase: 'active',
    status: 'connected',
    toolCount: 2,
    toolNames: ['rea_a', 'rea_b'],
    source: 'home-patch',
    toggleable: true,
  },
  {
    entryId: 'mcp-blender',
    server: 'blender',
    transport: 'stdio',
    command: 'npx -y blender-mcp',
    enabled: false,
    fiberPhase: 'active',
    status: 'disabled',
    toolCount: 0,
    toolNames: [],
    source: 'home-patch',
    toggleable: true,
  },
]

/** Three warnings that belong to the MCP section — the fixture the chip counts. */
const MCP_WARNINGS = [
  { code: 'mcp-failed', message: 'boom-1: MCP 服务器 codegraph 启动失败' },
  { code: 'mcp-failed', message: 'boom-2: MCP 服务器 blender 启动失败' },
  { code: 'mcp-failed', message: 'boom-3: MCP 服务器 rea 无工具' },
]

function snapshotOf(warnings) {
  return {
    generatedAt: 1_767_000_000_000,
    profile: { dir: 'C:/p/desktop', bundles: ['dsh-inventory'] },
    packages: [
      {
        name: 'dsh-tool-search',
        version: '0.1.8',
        declaredBy: ['bundles'],
        installed: true,
        loaded: true,
        orphan: false,
        rowless: false,
        fiberPhase: 'active',
      },
    ],
    rows: [],
    mcp: structuredClone(MCP_ROWS),
    skills: [
      { name: 'office', description: 'Office documents', source: 'user-dsh', disabled: false, global: true, toggleable: true, edges: [] },
    ],
    tools: [],
    edges: [],
    workspaces: [],
    globalMcp: [],
    counts: { packages: 1, mcp: MCP_ROWS.length, skills: 1, workspaces: 0 },
    warnings: structuredClone(warnings ?? []),
    globalToggle: { mcp: true, skill: true },
  }
}

let boots = 0
function boot(warnings) {
  boots += 1
  return bootPanel({ version: 'issue532-' + boots, snapshot: snapshotOf(warnings) })
}

// ---- tree helpers ---------------------------------------------------------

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

/** Flatten a children array that mixes nodes and arrays of nodes. */
function flatten(children) {
  const out = []
  for (const child of children ?? []) {
    if (Array.isArray(child)) out.push(...flatten(child))
    else if (child !== null && child !== undefined) out.push(child)
  }
  return out
}

const classesOf = (node) => String(node.props?.className ?? '').split(/\s+/).filter(Boolean)
const hasClass = (node, name) => classesOf(node).includes(name)
const allWithClass = (node, name) => {
  const found = []
  walk(node, (child) => {
    if (hasClass(child, name)) found.push(child)
  })
  return found
}

/** The `.inv-section` whose bar is labelled `title`. */
function sectionByTitle(tree, title) {
  let hit = null
  walk(tree, (node) => {
    if (hit !== null || !hasClass(node, 'inv-section')) return
    const bar = findNode(node, (child) => child.type === 'button' && child.props?.['aria-label'] === title)
    if (bar !== null) hit = node
  })
  return hit
}

/** The rendered children of a node, nulls dropped. */
const nodeChildren = (node) => (node?.children ?? []).filter((child) => child !== null && child !== undefined)

// ---- stylesheet helpers ---------------------------------------------------

/** Comments out of the way, so a rule body can be matched literally. */
const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '')

/** Every body declared under exactly `selector` (`selector { … }`). */
function ruleBodies(css, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const bodies = []
  for (const match of css.matchAll(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`, 'g'))) bodies.push(match[1])
  return bodies
}

/** A cell's left divider, inline or via one of its own classes. */
function declaredBorderLeft(node, css) {
  const inline = node.props?.style?.borderLeft
  if (typeof inline === 'string') return inline
  for (const name of classesOf(node)) {
    for (const body of ruleBodies(css, '.' + name)) {
      const found = /border-left:\s*([^;]+);/.exec(body)
      if (found !== null) return found[1].trim()
    }
  }
  return null
}

// ---- 1. 间距 token --------------------------------------------------------

test('#532 块间距 16 只由页面列给，段头行不再自带 marginTop', async () => {
  const panel = await boot()
  const tree = panel.tree()

  const page = findNode(tree, (node) => node.props?.style?.maxWidth === '820px')
  assert.ok(page, '页面列没渲染出来')
  assert.equal(page.props.style.gap, '16px', '块间距必须是页面列的 16px，一处定义')

  const mcp = sectionByTitle(tree, 'MCP 服务器')
  assert.ok(mcp, 'MCP 段没渲染出来')
  const headRow = nodeChildren(mcp)[0]
  assert.ok(headRow, '段头行缺失')
  assert.equal(headRow.props?.style?.marginTop, undefined, 'S.sectionHeadRow 不得再自带 16px：块间距只有页面列一个 owner')
})

test('#532 段头 → 面板 = 8px，来自唯一 token --inv-section-gap', async () => {
  const panel = await boot()
  const css = stripComments(panel.css())

  const definitions = [...css.matchAll(/--inv-section-gap\s*:\s*([^;]+);/g)]
  assert.equal(definitions.length, 1, '--inv-section-gap 必须只有一处定义')
  const value = definitions[0][1].trim()
  assert.ok(
    value === '8px' || value === 'var(--inv-space-sm)',
    `--inv-section-gap 必须是 8（8px 或 --inv-space-sm），实际 ${value}`,
  )

  const bodies = ruleBodies(css, '.inv-section-body')
  assert.ok(
    bodies.some((body) => /margin-block-start:\s*var\(--inv-section-gap\)/.test(body)),
    '.inv-section-body 的段头→面板间距必须取 --inv-section-gap',
  )
  // The block rhythm keeps its own 16: one gap, one token, no sharing.
  assert.match(css, /--inv-rhythm:\s*var\(--inv-space-lg\);/, '--inv-rhythm 仍是块间距 16，不能拿去当 8 用')
})

test('#532 视图与 rail 里没有 8px / 16px 字面量', async () => {
  const sources = ['../client/30-views/10-overview.js', '../client/20-shell/10-rail.js']
  for (const source of sources) {
    const text = readFileSync(new URL(source, import.meta.url), 'utf8')
    assert.doesNotMatch(text, /['"`](?:8|16)px['"`]/, `${source} 不得自带 8/16px 字面量：间距只经 token`)
  }
})

// ---- 2. 告警归位 ----------------------------------------------------------

test('#532 展开段：告警是 body 的第一个子节点，段内没有独立的 notice 槽', async () => {
  const panel = await boot(MCP_WARNINGS)
  const mcp = sectionByTitle(panel.tree(), 'MCP 服务器')
  assert.ok(mcp, 'MCP 段没渲染出来')

  const children = nodeChildren(mcp)
  assert.equal(children.length, 2, '展开段只应有「段头行 + body」两块，告警不得独立成槽')
  const body = children[1]
  assert.ok(hasClass(body, 'inv-section-body'), '第二块必须是 body 面板')

  const first = nodeChildren(body)[0]
  assert.ok(first, 'body 里没有任何行')
  assert.ok(hasClass(first, 'inv-notice'), 'body 的首个子节点必须是告警条')
  assert.equal(first.props?.['data-tone'], 'warning', '告警条必须是 warning 语气')
  assert.match(textOf(first), /boom-1/, '告警内容必须属于这一段')
})

test('#532 折叠段：body 不渲染，bar 上给出 ⚠ N 芯片且计数正确', async () => {
  const panel = await boot(MCP_WARNINGS)
  const mcp = sectionByTitle(panel.tree(), 'MCP 服务器')
  const bar = findNode(mcp, (node) => node.type === 'button' && hasClass(node, 'inv-section-head'))
  assert.ok(bar, '段头 bar 缺失')

  bar.props.onClick()
  panel.render()
  await new Promise((resolve) => setTimeout(resolve, 10))

  const collapsed = sectionByTitle(panel.tree(), 'MCP 服务器')
  assert.equal(nodeChildren(collapsed).length, 1, '折叠段只应剩段头行')
  assert.equal(findNode(collapsed, (node) => hasClass(node, 'inv-section-body')), null, '折叠段不得渲染 body')
  assert.equal(findNode(collapsed, (node) => hasClass(node, 'inv-notice')), null, '折叠段不得再渲染告警条')

  const chip = findNode(collapsed, (node) => hasClass(node, 'inv-warn-chip'))
  assert.ok(chip, '折叠段的 bar 上必须有告警计数芯片')
  const chipText = textOf(chip).trim()
  const mark = findNode(chip, (node) => node.type === 'svg')
  // The mark is the ALERT glyph at 12px (the frozen sample's SVG), not any
  // vaguely-iconic svg: a chevron at 18px would satisfy "an svg exists" and say
  // nothing about the warning.
  assert.ok(mark, '芯片必须带告警图标，不能只是数字')
  assert.equal(mark.props.width, 12, '告警图标必须是 12px')
  assert.equal(mark.props.height, 12, '告警图标必须是 12px')
  const shapes = (mark.children ?? []).filter((child) => child !== null && child !== undefined)
  assert.equal(shapes.length, 3, 'alert 图标 = 三角形轮廓 + 竖线 + 点')
  assert.ok(
    shapes.some((node) => node.type === 'path' && /^M12 4\.5/.test(String(node.props?.d))),
    'alert 图标的三角形轮廓缺失',
  )
  assert.ok(
    shapes.some((node) => node.type === 'path' && /^M12 10v/.test(String(node.props?.d))),
    'alert 图标的竖线缺失',
  )
  assert.ok(
    shapes.some((node) => node.type === 'circle' && node.props?.fill === 'currentColor'),
    'alert 图标的点缺失',
  )
  assert.match(chipText, /3/, '芯片必须显示这一段的三条告警')
})

test('#532 段内告警条标题给的是总数，折叠行只给剩余数', async () => {
  const panel = await boot(
    Array.from({ length: 6 }, (_, index) => ({ code: 'mcp-failed', message: `boom-${index + 1}: MCP 服务器启动失败` })),
  )
  const mcp = sectionByTitle(panel.tree(), 'MCP 服务器')
  const notice = findNode(mcp, (node) => hasClass(node, 'inv-notice'))
  assert.ok(notice, '展开的 MCP 段必须有告警条')

  // 6 entries, 3 shown: the caption counts the TOTAL, the fold counts the rest.
  assert.match(textOf(notice), /注意事项 · 6 条/, '告警条标题必须写总数 6，而不是折叠后剩下的 3')
  const rows = []
  walk(notice, (node) => {
    if (node.type === 'li') rows.push(node)
  })
  assert.equal(rows.length, 3, '收起态只渲染 3 条')
  assert.ok(
    findNode(notice, (node) => node.type === 'button' && /还有 3 条/.test(textOf(node))) !== null,
    '折叠行必须说还有 3 条',
  )
})

test('#532 没有告警时不占位：既不出槽也不出芯片', async () => {
  const panel = await boot([])
  const tree = panel.tree()
  assert.deepEqual(allWithClass(tree, 'inv-warn-chip'), [], '无告警时不得出现计数芯片')
  const mcp = sectionByTitle(tree, 'MCP 服务器')
  assert.equal(findNode(mcp, (node) => hasClass(node, 'inv-notice')), null, '无告警时段内不得出现告警条')
  assert.equal(nodeChildren(mcp).length, 2, '无告警时展开段仍只有段头行 + body')
})

test('#532 页面级告警仍按默认 8 条折叠：10 条 → 8 行 + 还有 2 条', async () => {
  const panel = await boot(
    Array.from({ length: 10 }, (_, index) => ({ code: 'sessions-unreadable', message: `page-${index + 1}: 会话日志解析失败` })),
  )
  const tree = panel.tree()

  // No section owns `sessions-unreadable`, so the warn list is a page-level block
  // — a direct child of the page column, and it keeps the roomier default limit
  // (8), not the strip's 3. (The hidden live hosts render their own loading
  // notices, which are not warnings and are not page-column children.)
  const page = findNode(tree, (node) => node.props?.style?.maxWidth === '820px')
  assert.ok(page, '页面列缺失')
  const notices = (page.children ?? []).filter((child) => hasClass(child, 'inv-notice'))
  assert.equal(notices.length, 1, '这一份 fixture 只应有页面级告警条')
  const notice = notices[0]
  const rows = []
  walk(notice, (node) => {
    if (node.type === 'li') rows.push(node)
  })
  assert.equal(rows.length, 8, '页面级告警默认折叠到 8 条')
  assert.ok(
    findNode(notice, (node) => node.type === 'button' && /还有 2 条/.test(textOf(node))) !== null,
    '页面级折叠行必须说还有 2 条',
  )
  const title = findNode(notice, (node) => node.type === 'strong')
  assert.ok(title, '页面级告警必须有标题')
  assert.equal(textOf(title), '注意事项', '页面级标题仍是纯文案，不带计数（只有段内条带带总数）')
})

// ---- 3. 实时设置合卡 ------------------------------------------------------

const LIVE_ROWS = [
  { view: 'providers', title: 'Web 搜索提供方' },
  { view: 'credentials', title: '凭据保险库' },
  { view: 'prompt', title: '提示词注入' },
]

test('#532 三个实时设置入口是同一张卡里的 3 行', async () => {
  const panel = await boot()
  const tree = panel.tree()

  const live = findNode(tree, (node) => node.props?.['data-live-links'] !== undefined)
  assert.ok(live, '实时设置需要一个 data-live-links 容器')
  assert.ok(hasClass(live, 'inv-card'), '实时设置必须是一张卡（.inv-card）')

  const rows = []
  walk(live, (node) => {
    if (node.type === 'button' && typeof node.props?.['data-view'] === 'string') rows.push(node)
  })
  assert.deepEqual(rows.map((row) => row.props['data-view']).sort(), LIVE_ROWS.map((row) => row.view).sort(), '三个入口必须在同一张卡里')

  for (const expected of LIVE_ROWS) {
    const row = rows.find((candidate) => candidate.props['data-view'] === expected.view)
    assert.ok(row, `缺少 ${expected.view} 行`)
    assert.equal(row.props['aria-label'], expected.title, `行必须按目标视图命名：${expected.title}`)
    assert.match(textOf(row), new RegExp(expected.title), `行文本必须带标题 ${expected.title}`)
    const chevron = findNode(row, (node) => node.type === 'svg')
    assert.ok(chevron, `${expected.view} 行尾缺少 chevron`)
    assert.equal(chevron.props?.['aria-hidden'], 'true', '行尾 chevron 必须 aria-hidden')
  }

  // And they are NOT the three old link bars: the page keeps exactly the three
  // fold sections as section heads.
  const bars = []
  walk(tree, (node) => {
    if (node.type === 'button' && hasClass(node, 'inv-section-head')) bars.push(node.props?.['aria-label'])
  })
  assert.deepEqual(bars.filter((label) => LIVE_ROWS.some((row) => row.title === label)), [], '实时设置不得再渲染成 link bar')
  assert.equal(bars.length, 3, `页面只应有三个折叠段段头，实际 ${bars.join(' / ')}`)
})

test('#532 生成时间并入 hero 行，toolbar 不再有 stamp', async () => {
  const panel = await boot()
  const tree = panel.tree()

  const stamp = findNode(tree, (node) => node.props?.['data-stamp'] === 'generated')
  assert.ok(stamp, 'hero 行必须渲染生成时间')
  assert.match(textOf(stamp), /生成于|Generated/, `生成时间必须保留文案，实际 ${textOf(stamp)}`)

  // The stamp's own parent is the hero ROW: it must carry the title too, and it
  // must be bottom-aligned (the shell places it, the view only supplies text).
  let heroRow = null
  walk(tree, (node, parent) => {
    if (heroRow === null && node.props?.['data-stamp'] === 'generated') heroRow = parent
  })
  assert.ok(heroRow, '找不到 hero 行')
  assert.ok(findNode(heroRow, (node) => node.type === 'h3'), '生成时间必须与标题在同一行')
  assert.equal(heroRow.props?.style?.alignItems, 'flex-end', 'hero 行必须底对齐')

  const toolbar = findNode(tree, (node) => node.props?.['data-toolbar'] === 'controls')
  assert.ok(toolbar, 'toolbar 缺失')
  assert.equal(findNode(toolbar, (node) => node.props?.['data-stamp'] === 'generated'), null, 'toolbar 不得再出现 stamp')
})

// ---- 4. 统计四等分 --------------------------------------------------------

test('#532 统计卡片是 4 格，格间 1px hairline、第一格无左边线', async () => {
  const panel = await boot()
  const tree = panel.tree()
  const css = stripComments(panel.css())

  const stats = findNode(tree, (node) => node.props?.['data-stats'] === 'overview')
  assert.ok(stats, '统计卡片没渲染出来')
  assert.equal(stats.props.style.gridTemplateColumns, 'repeat(4, minmax(0, 1fr))', '统计必须四等分')

  const cells = nodeChildren(stats)
  assert.equal(cells.length, 4, '统计必须有 4 格')
  const firstBorder = declaredBorderLeft(cells[0], css)
  assert.ok(
    firstBorder === null || /^(?:none|0|0px)$/.test(firstBorder),
    `第一格不得有左边线，实际 ${firstBorder}`,
  )
  for (const cell of cells.slice(1)) {
    assert.equal(declaredBorderLeft(cell, css), '1px solid var(--inv-hairline)', '格间分隔线必须取 --inv-hairline')
  }
})

// ---- 5. 左栏 --------------------------------------------------------------

test('#532 左栏几何取 token：200 / 8 / 36 / 12，选中 10% 填充 + 2px 蓝轨', async () => {
  const panel = await boot()
  const tree = panel.tree()
  const css = stripComments(panel.css())

  const rail = findNode(tree, (node) => node.type === 'nav' && node.props?.['aria-label'] === '工具管理导航')
  assert.ok(rail, '左栏没渲染出来')
  assert.equal(rail.props.style.width, '200px', '轨道宽 200')
  assert.equal(rail.props.style.padding, '8px', '轨道内边距 8')

  const items = allWithClass(rail, 'inv-rail-item')
  assert.equal(items.length, 6, '左栏应有六项')
  for (const item of items) {
    assert.equal(item.props.style.minHeight, '36px', '项高 36')
    assert.ok(findNode(item, (node) => node.type === 'svg'), `${item.props['aria-label']} 缺少 16px 图标`)
  }

  // Radius: the tab takes the control radius through the one tab token.
  assert.match(css, /--inv-radius-tab:\s*var\(--inv-radius-control\);/, '左栏项圆角必须跟随 --inv-radius-control（12）')
  const itemBodies = ruleBodies(css, '.inv-rail-item')
  assert.ok(itemBodies.some((body) => /border-radius:\s*var\(--inv-radius-tab\)/.test(body)), '左栏项圆角必须取 --inv-radius-tab')

  const active = items.find((item) => item.props['aria-label'] === '总览')
  assert.ok(active, '总览项缺失')
  assert.equal(active.props['aria-current'], 'page', '选中项必须 aria-current=page')
  assert.ok(hasClass(active, 'inv-rail-active'), '选中项必须带 inv-rail-active')
  assert.equal(active.props.style.fontWeight, 600, '选中项字重 600')

  assert.match(
    css,
    /--inv-rail-active-bg:\s*rgba\(255,\s*255,\s*255,\s*(?:0?\.10?|10%)\)/,
    '选中填充必须是 10% 的单一 token',
  )
  const activeBodies = ruleBodies(css, '.inv-rail-active')
  assert.ok(activeBodies.some((body) => /background:\s*var\(--inv-rail-active-bg\)/.test(body)), '选中态填充必须取 --inv-rail-active-bg')
  assert.ok(
    activeBodies.some((body) => /inset 2px 0 0 var\(--inv-(?:focus|accent)/.test(body)),
    '选中态必须有 2px 蓝色左轨',
  )
  assert.ok(activeBodies.every((body) => !/--inv-body-bg-hover/.test(body)), '选中态不得再用 11% 的 body hover 填充')
})

test('#532 左栏组标题 11px/600/.08em，组间分隔线只在第二组前出现一次', async () => {
  const panel = await boot()
  const rail = findNode(panel.tree(), (node) => node.type === 'nav' && node.props?.['aria-label'] === '工具管理导航')

  const captions = allWithClass(rail, 'inv-rail-group')
  assert.deepEqual(captions.map((caption) => textOf(caption).trim()), ['概览', '配置'], '左栏仍是两组')
  for (const caption of captions) {
    assert.equal(caption.props.style.fontSize, '11px', '组标题 11px')
    assert.equal(caption.props.style.fontWeight, 600, '组标题 600')
    assert.equal(caption.props.style.letterSpacing, '0.08em', '组标题 letter-spacing .08em')
  }

  const dividers = allWithClass(rail, 'inv-rail-divider')
  assert.equal(dividers.length, 1, '组间分隔线只出现在第二组前，且只有一条')

  const sequence = flatten(rail.children)
  const lastOverview = sequence.findIndex((node) => node.props?.['aria-label'] === '工作区')
  const dividerAt = sequence.indexOf(dividers[0])
  const configCaption = sequence.findIndex((node) => hasClass(node, 'inv-rail-group') && textOf(node).trim() === '配置')
  assert.ok(lastOverview >= 0 && dividerAt === lastOverview + 1, '分隔线必须紧跟在第一组最后一项之后')
  assert.ok(dividerAt < configCaption, '分隔线必须在第二组标题之前')
})

test('#532 左栏图标随 groups 数据下发，无 icon 时不留空列', async () => {
  const panel = await boot()
  const tree = panel.tree()
  const rail = findNode(tree, (node) => node.type === 'nav' && node.props?.['aria-label'] === '工具管理导航')

  // Six 16px line icons, aria-hidden, currentColor — one per view.
  for (const item of allWithClass(rail, 'inv-rail-item')) {
    const icon = findNode(item, (node) => node.type === 'svg')
    assert.ok(icon, `${item.props['aria-label']} 缺少图标`)
    assert.equal(icon.props.width, 16, '图标 16px')
    assert.equal(icon.props.height, 16, '图标 16px')
    assert.equal(icon.props['aria-hidden'], 'true', '图标必须 aria-hidden')
    assert.equal(icon.props.fill, 'none', '图标是线性图标')
    assert.equal(icon.props.viewBox, '0 0 24 24', '图标沿用 24 viewBox')
    const path = findNode(icon, (node) => node.type === 'path' || node.type === 'rect' || node.type === 'circle')
    assert.ok(path, `${item.props['aria-label']} 的图标没有路径`)
    assert.equal(path.props.stroke, 'currentColor', '图标 stroke 取 currentColor')
    assert.equal(path.props.strokeWidth, 1.8, '图标 stroke-width 1.8')
  }

  // The rail carries no key→icon table of its own: the shell passes the name.
  const railSource = readFileSync(new URL('../client/20-shell/10-rail.js', import.meta.url), 'utf8')
  assert.doesNotMatch(railSource, /\bicon\s*:\s*['"]/, 'rail 不得自建 key→icon 映射，图标由 groups 数据下发')

  const NavRail = panel.module?.__navRail
  assert.equal(typeof NavRail, 'function', 'client 需要导出 __navRail，供「无 icon 不留空列」的契约测试直接渲染')
  const rendered = resolveTree(
    NavRail({
      label: 'nav',
      groups: [
        {
          title: '组',
          items: [
            { key: 'with', label: '带头像', icon: 'grid' },
            { key: 'without', label: '没有头像' },
          ],
        },
      ],
      active: 'without',
      onSelect: () => {},
    }),
  )
  const buttons = flatten(rendered.children).filter((node) => node.type === 'button')
  assert.equal(buttons.length, 2, '两个 rail 项都要渲染')
  assert.ok(findNode(buttons[0], (node) => node.type === 'svg'), '有 icon 的项必须渲染图标')
  assert.equal(findNode(buttons[1], (node) => node.type === 'svg'), null, '没有 icon 的项不得渲染占位图标')
  const first = flatten(buttons[1].children)[0]
  assert.equal(textOf(first), '没有头像', '没有 icon 时首个子节点就是文字，不留空列')
  assert.equal(first.props?.style?.width, undefined, '没有 icon 时不得有 16px 占位列')
})
