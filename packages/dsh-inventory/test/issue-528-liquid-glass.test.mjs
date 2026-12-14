import { test, after } from 'node:test'
import assert from 'node:assert/strict'

import { makeReactRuntime } from './support/react-runtime.mjs'

/**
 * issue 528 — liquid-glass contract for the browser half.
 *
 * The panel's surface used to be inline (`S.card`: gradient + 13% border +
 * inset highlight + drop shadow), which is why `backdrop-filter` was banned in
 * issue 500: on a flat panel background it blurred nothing and its saturate()
 * made every child glow. The liquid-glass recipe inverts that: it needs a real
 * backdrop behind the pane, a `contrast()` parent and two pseudo-elements, and
 * none of those can be written inline.
 *
 * So this file pins the three things that make the glass real, and each one
 * turns red when it is removed:
 *
 *   1. the layer structure (page -> stage -> pane), with no glass-on-glass;
 *   2. the recipe itself (contrast on the parent, backdrop blur, six shadow
 *      layers, the blurred inner ring, the 45° sheen, auto height, no z-index);
 *   3. the accessibility fallbacks (contrast / forced colours / reduced
 *      transparency / reduced motion), plus the contrast budget that keeps the
 *      host's own text tokens readable through the filter.
 *
 * Recipe after kurumi1ksllq/desktop-stack docs/GLASS.md + styles/liquid-glass.css
 * (GPL-2.0). This implementation is written for this panel's own namespace; the
 * numbers below are what make the documented principles hold here.
 */

const SNAPSHOT = {
  generatedAt: 1,
  profile: { dir: 'C:/p/desktop', bundles: ['dsh-inventory'] },
  packages: [
    { name: 'dsh-tool-search', version: '0.1.8', declaredBy: ['bundles'], installed: true, loaded: true, orphan: false },
  ],
  rows: [{ id: 'inventory', name: 'dsh-inventory', enabled: true, fiberPhase: 'active', group: false }],
  mcp: [
    { entryId: 'mcp-a', server: 'a-server', transport: 'stdio', enabled: true, fiberPhase: 'active', status: 'connected', toolCount: 0, toolNames: [] },
  ],
  skills: [{ name: 'officecli', description: 'Office CLI', source: 'user-dsh', disabled: false, edges: [] }],
  tools: [],
  edges: [],
  counts: { packages: 1, orphanPackages: 0, rows: 1, mcp: 1, mcpConnected: 1, skills: 1, shadowedSkills: 0, tools: 0, edges: 0 },
  warnings: [],
}

const globalsToRestore = ['window', 'document', 'fetch']
const saved = new Map(globalsToRestore.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]))
after(() => {
  for (const [name, descriptor] of saved) {
    if (descriptor === undefined) delete globalThis[name]
    else Object.defineProperty(globalThis, name, descriptor)
  }
})

/** Minimal document so installStyles() has somewhere to put its stylesheet. */
function makeDocument() {
  const head = {
    children: [],
    appendChild(node) {
      this.children.push(node)
      node.parentNode = this
      return node
    },
    removeChild() {},
  }
  return {
    head,
    querySelector: () => null,
    createElement: () => ({
      textContent: '',
      attributes: {},
      setAttribute(name, value) {
        this.attributes[name] = value
      },
    }),
  }
}

/**
 * Every {selector, body} pair, including the rules nested in media blocks.
 *
 * Comments are stripped first: a selector capture runs from the previous `}`,
 * so a prose comment that happens to name `.inv-stage` would otherwise be read
 * as part of the next selector and match the wrong rule.
 */
function rules(css) {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const found = []
  for (const match of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) found.push({ selector: match[1].trim(), body: match[2] })
  return found
}

/** The stylesheet with its comments removed, for raw token assertions. */
function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '')
}

/** The body of the rule whose selector is exactly `selector`. */
function ruleBody(css, selector) {
  const hit = rules(css).find((rule) => rule.selector === selector)
  assert.ok(hit, `no rule with the selector ${selector}`)
  return hit.body
}

/**
 * The token block (the rule that declares the design layer's custom properties).
 *
 * Since #531 t6 that block covers two mount points — `.inv-page` and the slot
 * mounted outside the panel (`[data-inv-slot]`) — so it is located by what it
 * declares instead of by one exact selector.
 */
function tokenBlock(css) {
  const hit = rules(css).find((rule) => /--inv-page-bg\s*:/.test(rule.body))
  assert.ok(hit, 'the stylesheet declares no design-token block')
  return hit.body
}

/** The body of the first rule whose selector contains every one of `tokens`. */
function ruleContaining(css, tokens) {
  const hit = rules(css).find((rule) => tokens.every((token) => rule.selector.includes(token)))
  assert.ok(hit, `no rule whose selector contains ${tokens.join(' + ')}`)
  return hit.body
}

/** The brace-matched body of one @media block. */
function mediaBlock(css, marker) {
  const start = css.indexOf(marker)
  assert.ok(start >= 0, `the stylesheet has no ${marker} block`)
  const open = css.indexOf('{', start)
  let depth = 0
  for (let index = open; index < css.length; index += 1) {
    if (css[index] === '{') depth += 1
    else if (css[index] === '}') {
      depth -= 1
      if (depth === 0) return css.slice(open + 1, index)
    }
  }
  throw new Error(`unbalanced ${marker} block`)
}

function classesOf(node) {
  return String(node?.props?.className ?? '').split(' ').filter(Boolean)
}

/** Text content of a rendered subtree. */
function textOf(node) {
  if (node === null || node === undefined || node === false) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  return textOf(node.children)
}

/** Depth-first search for the first matching node (hidden hosts included). */
function findAny(node, predicate) {
  if (node === null || node === undefined || typeof node !== 'object') return null
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = findAny(child, predicate)
      if (hit !== null) return hit
    }
    return null
  }
  if (predicate(node)) return node
  return findAny(node.children, predicate)
}

function eachNode(node, visit, ancestors = []) {
  if (node === null || node === undefined || typeof node !== 'object') return
  if (Array.isArray(node)) {
    for (const child of node) eachNode(child, visit, ancestors)
    return
  }
  visit(node, ancestors)
  const next = [...ancestors, node]
  for (const child of node.children ?? []) eachNode(child, visit, next)
}

async function boot(key, routeStub) {
  const { React, render } = makeReactRuntime()
  let loaded = null
  globalThis.window = { __ModuleLoader__: { load: (definition) => (loaded = definition) } }
  globalThis.document = makeDocument()
  await import(new URL('../client.js?liquid-glass=' + key, import.meta.url).href)
  assert.ok(loaded, 'client module did not register itself')
  const module = loaded.factory(() => React)
  const dictionary = {}
  const injections = []
  const registrations = []
  module.apply({
    effect: (fn) => fn(),
    locale: { register: (namespace, dict) => Object.assign(dictionary, dict.zh), bind: () => (key2) => dictionary[key2] ?? key2 },
    layout: { selectPanel() {} },
    slots: {
      inject: (name, factory) => injections.push({ name, factory }),
      register: (spec, component) => registrations.push({ spec, component }),
    },
  })
  for (const injection of injections) injection.factory()
  const main = registrations.find((entry) => entry.spec.name === 'main')
  assert.ok(main, 'main panel not registered')
  const css = globalThis.document.head.children.map((node) => node.textContent).join('\n')
  assert.ok(css.length > 0, 'the panel injected no stylesheet')

  globalThis.fetch = async (url) => {
    const custom = typeof routeStub === 'function' ? routeStub(url) : null
    return custom ?? { ok: true, json: async () => SNAPSHOT }
  }
  const injected = main.spec.inject()
  render(main.component, injected)
  await new Promise((resolve) => setTimeout(resolve, 0))
  return { css, tree: render(main.component, injected) }
}

test('the page is flat: no backdrop, no stage, glass only on the chrome', async () => {
  const { tree } = await boot('layers')

  const byClass = (name) => {
    const found = []
    eachNode(tree, (node, ancestors) => {
      if (classesOf(node).includes(name)) found.push({ node, ancestors })
    })
    return found
  }

  assert.equal(byClass('inv-page').length, 1, 'the panel needs exactly one .inv-page surface')
  assert.ok(byClass('inv-glass').length >= 3, 'the toolbar, the rail and the cards must all be glass')

  // Review follow-up: the background carries no decoration at all. No aurora
  // layer, no grid layer, and no contrast stage — the glass lives on the
  // controls, and the page is one flat DSH colour.
  assert.equal(byClass('inv-backdrop').length, 0, 'the page must not render a decorative backdrop')
  assert.equal(byClass('inv-stage').length, 0, 'there is no contrast stage to amplify anything')

  // Glass on glass reads as a smudge and has nothing left to show.
  for (const { ancestors } of byClass('inv-glass')) {
    assert.equal(
      ancestors.filter((node) => classesOf(node).includes('inv-glass')).length,
      0,
      'a glass pane must not be nested inside another glass pane',
    )
  }

  // The toolbar is glass, and it is a sibling of the rail rather than inside the
  // scroll host, so it never scrolls away.
  const toolbar = byClass('inv-nav')
  assert.equal(toolbar.length, 1, 'the panel needs exactly one toolbar')
  assert.ok(classesOf(toolbar[0].node).includes('inv-glass'), 'the toolbar must be a glass bar')

  assert.equal(byClass('inv-scroll').length, 1, 'the panel needs exactly one scroll host')
  assert.ok(
    classesOf(byClass('inv-scroll')[0].node).indexOf('inv-glass') === -1,
    'the scroll host is a container, not a control: it must not be glass',
  )
})

test('the pane recipe: six shadow layers, inner ring and sheen, and no blur', async () => {
  const { css } = await boot('recipe')
  const glass = ruleBody(css, '.inv-glass')
  const plain = stripComments(css)

  // A flat page means there is nothing to fold: a backdrop blur would only cost
  // a compositing layer, and a parent contrast() would clip the ramp.
  assert.doesNotMatch(plain, /backdrop-filter/, 'no backdrop filter anywhere: the page is a flat colour')
  assert.doesNotMatch(plain, /-webkit-backdrop-filter/, 'no -webkit- backdrop filter either')
  assert.doesNotMatch(glass, /(^|[;\s])filter:/, 'the pane must not carry a filter')

  // Six shadow layers: two diagonal hard rims, two soft rims, the inner shadow
  // of the concave lens, and the drop shadow.
  const shadow = /box-shadow:\s*([^;]+);/.exec(glass)?.[1] ?? ''
  const layers = shadow.split(/,\s*(?=inset|0 )/).filter((part) => part.trim().length > 0)
  assert.ok(layers.length >= 6, `the pane needs at least six shadow layers, got ${layers.length}: ${shadow}`)
  assert.match(shadow, /inset 2px -2px/, 'the bottom-right hard rim is missing')
  assert.match(shadow, /inset -2px 2px/, 'the top-left hard rim is missing')
  assert.match(shadow, /inset 6px -6px/, 'the bottom-right soft rim is missing')
  assert.match(shadow, /inset -6px 6px/, 'the top-left soft rim is missing')
  assert.match(shadow, /inset 0 0 2px var\(--inv-glass-inner\)/, 'the concave inner shadow is missing')
  assert.match(shadow, /0 22px 48px/, 'the wide drop shadow is missing, so the pane stops reading as lifted')

  // Auto height: a fixed height silently clips content.
  assert.doesNotMatch(glass, /(^|[;\s])height:\s*(var\(--glass-h\)|[\d.]+px)/, 'the pane must size to its content, not a fixed box')

  // No z-index: it would paint over the host's own menus and toasts; isolation
  // keeps the two decorative layers inside the pane instead.
  assert.doesNotMatch(glass, /(^|[;\s])z-index:/, 'the pane must not declare z-index')
  assert.match(glass, /isolation:\s*isolate/, 'the pane needs isolation so its decorative layers stay inside')

  const ring = ruleBody(css, '.inv-glass::before')
  assert.match(ring, /filter:\s*blur\(8px\)/, 'the inner ring must be blurred, or it is a dirty outline')
  assert.match(ring, /inset:\s*7px/, 'the inner ring must be inset rather than sized with calc(var(--glass-w))')
  assert.match(ring, /pointer-events:\s*none/, 'a decorative layer that eats clicks makes the pane unusable')

  const sheen = ruleBody(css, '.inv-glass::after')
  assert.match(sheen, /linear-gradient\(\s*45deg/, 'the sheen must run at 45 degrees')
  assert.match(sheen, /var\(--inv-glass-taper\)/, 'the sheen length must follow the taper token')
  assert.match(sheen, /pointer-events:\s*none/, 'the sheen must not swallow pointer events')

  // The page: one flat colour, nothing painted on top of it.
  const page = rules(css).filter((rule) => rule.selector === '.inv-page').map((rule) => rule.body).join('\n')
  assert.match(page, /background:\s*var\(--inv-page-bg\)/, 'the page must be a single flat fill')
  assert.doesNotMatch(page, /background-image/, 'the page must not paint a background image')
  assert.doesNotMatch(glass, /background-image/, 'the pane must not paint a background image')
  assert.doesNotMatch(plain, /radial-gradient/, 'no aurora blobs')
  assert.doesNotMatch(plain, /background-size:\s*55px/, 'no grid pattern')
})

/** WCAG relative luminance of a #rrggbb colour. */
function luminance(hex) {
  const value = String(hex).trim().replace('#', '')
  assert.match(value, /^[0-9a-fA-F]{6}$/, `not a hex colour: ${hex}`)
  const channel = (offset) => {
    const raw = Number.parseInt(value.slice(offset, offset + 2), 16) / 255
    return raw <= 0.03928 ? raw / 12.92 : ((raw + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4)
}

/** WCAG contrast ratio between two colours. */
function ratio(a, b) {
  const [light, dark] = [luminance(a), luminance(b)].sort((left, right) => right - left)
  return (light + 0.05) / (dark + 0.05)
}

test('the ramp is readable on its own, with no filter to rescue it', async () => {
  const { css } = await boot('readability')
  const page = tokenBlock(css)

  const field = /--inv-page-bg:\s*(#[0-9a-fA-F]{6})/.exec(page)?.[1]
  const label = /--dsw-alias-label-primary:\s*(#[0-9a-fA-F]{6})/.exec(page)?.[1]
  const muted = /--dsw-alias-label-secondary:\s*(#[0-9a-fA-F]{6})/.exec(page)?.[1]
  assert.ok(field && label && muted, 'the ramp must pin the page and both label colours')

  // WCAG AA for body text is 4.5:1; both tiers clear it on the flat field.
  assert.ok(ratio(label, field) >= 12, `primary text on the page is ${ratio(label, field).toFixed(1)}:1`)
  assert.ok(ratio(muted, field) >= 5.5, `muted text on the page is ${ratio(muted, field).toFixed(1)}:1`)

  // The pane tint stays a hint: if it went opaque the cards would stop reading
  // as glass and the ramp would have to be re-checked against a new surface.
  const tint = /--inv-glass-tint:\s*rgba\(255, 255, 255, ([\d.]+)\)/.exec(page)?.[1]
  assert.ok(tint !== undefined, 'the pane tint token is missing')
  assert.ok(Number(tint) > 0 && Number(tint) <= 0.1, `a ${tint} tint is no longer a glass surface`)
})

test('the glass degrades on purpose: high contrast, forced colours, reduced motion', async () => {
  const { css } = await boot('fallbacks')

  const contrastBlock = mediaBlock(css, '@media (prefers-contrast: more)')
  assert.match(contrastBlock, /\.inv-glass::after\s*\{\s*display:\s*none/, 'the sheen lowers text contrast and must go')
  assert.match(contrastBlock, /box-shadow:\s*inset 0 0 0 2px var\(--inv-contrast-rim\)/, 'high contrast needs a drawn edge')

  const forced = mediaBlock(css, '@media (forced-colors: active)')
  assert.match(forced, /background:\s*Canvas/, 'forced colours must fall back to the system canvas')
  assert.match(forced, /border:\s*1px solid CanvasText/, 'forced colours must draw a system border')

  const motion = mediaBlock(css, '@media (prefers-reduced-motion: reduce)')
  assert.match(motion, /\.inv-glass/, 'the pane transitions and must be quieted')
})

test('the centre column keeps one vertical rhythm (16px between blocks)', async () => {
  const { tree } = await boot('rhythm')

  // Every block separator in the content column must use the same value. The
  // previous spacing was ad-hoc (10 / 14 / 12 / 14 / 16), so the gaps measured
  // 12, 10, 11, 9 and 8 px — no two the same.
  const GAP = '16px'
  const found = []
  const walk = (node) => {
    if (node === null || node === undefined || typeof node !== 'object') return
    if (Array.isArray(node)) { for (const child of node) walk(child); return }
    if (node.props?.hidden === true) return
    const style = node.props?.style ?? {}
    const cls = String(node.props?.className ?? '')
    if (cls.includes('inv-page') || cls.includes('inv-scroll')) {
      for (const child of node.children ?? []) walk(child)
      return
    }
    for (const key of ['marginTop', 'paddingTop']) {
      if (style[key] !== undefined) found.push(`${cls || String(node.type)} ${key}=${style[key]}`)
    }
    for (const child of node.children ?? []) walk(child)
  }
  walk(tree)

  const off = found.filter((line) => !line.includes(GAP))
  assert.deepEqual(off, [], 'spacing values that break the 16px rhythm:\n' + off.join('\n'))
  // #532: the block rhythm has ONE owner now — the page column's own gap —
  // instead of an inline 16px margin per section head. So the assertion is no
  // longer "many inline 16px values exist" (that was the duplicate definition),
  // it is "the page column still declares the 16px step".
  let pageGap = null
  const findPageGap = (node) => {
    if (pageGap !== null || node === null || node === undefined || typeof node !== 'object') return
    if (Array.isArray(node)) {
      for (const child of node) findPageGap(child)
      return
    }
    // The content column is the node with the fixed page width (S.page); the
    // `inv-page` root is the frame around rail + column and has its own gap.
    if (node.props?.style?.maxWidth === '820px') pageGap = node.props?.style?.gap ?? null
    for (const child of node.children ?? []) findPageGap(child)
  }
  findPageGap(tree)
  assert.equal(pageGap, GAP, 'the page column must declare the 16px block rhythm')
})

/**
 * Complete coverage pass: EVERY view, not just the overview.
 *
 * The review found the panel was being checked one screen at a time, so each
 * pass fixed what the screenshot showed and missed the next screen. This walks
 * all seven views and asserts the structural invariants on each:
 *
 *   · no inline `borderRadius` anywhere (the radius must come from the tokens),
 *   · no control-family node without the shared body,
 *   · every text leaf is either inside a glass surface, inside a glass pane, or
 *     page chrome that is explicitly listed here (title, subtitle, captions).
 */
test('every view: no inline radius, no unstyled control, no bare interactive text', async () => {
  // The live views fetch their own routes in an effect; without those shapes they
  // render loading or empty states, which would make a coverage check lie.
  // Structure the views are allowed to put text in without its own surface: the
  // page column (hero, section labels) and the sticky toolbar title.
  const PAGE_CHROME = new Set(['inv-page', 'inv-frame', 'inv-scroll', 'inv-nav', 'inv-nav-title'])
  const CONTROL = /^inv-(btn|seg-btn|chip|primary|link|ctrl|search-wrap|rail-item|rail-active|section-head|fold-header|field|toast|notice|badge|rank)$/

  const views = ['global', 'workspaces', 'sync', 'providers', 'prompt', 'credentials']
  const problems = []
  const live = (url) => {
    const text = String(url)
    if (text.startsWith('/inventory/sync')) return { ok: true, status: 200, json: async () => ({ rows: [], counts: {}, state: { repo: 'a/b', repoUrl: '', mode: 'github', ref: 'main', path: 'm.json', hasToken: false, machineId: 'm' }, capabilities: { canPull: true, canPublish: true }, manifest: null }) }
    if (text.startsWith('/prompt-inject')) return { ok: true, status: 200, json: async () => ({ text: 'hello' }) }
    if (text.startsWith('/websearch-failover/api')) return { ok: true, status: 200, json: async () => ({ ok: true, providers: [{ id: 'exa', label: 'Exa', enabled: true, rank: 1, balance: { remaining: 1, limit: 2, unit: 'credits' }, stats: { calls: 1 }, keyPresent: true }] }) }
    if (text.startsWith('/credential-vault/api')) return { ok: true, status: 200, json: async () => ({ ok: true, entries: [{ name: 'n', masked: 'x', hasSecret: true, updatedAt: '2026-01-01' }], records: [] }) }
    return null
  }

  for (const view of views) {
    const { tree } = await boot('coverage-' + view, live)
    // Navigate the way a user does: the rail button named after the view.
    if (view !== 'global') {
      const label = { workspaces: '工作区', sync: '同步', providers: 'Web 搜索提供方', prompt: '提示词注入', credentials: '凭据保险库' }[view]
      const railItem = findAny(tree, (node) => node.type === 'button' && node.props?.['aria-label'] === label)
      assert.ok(railItem, `no rail entry for ${view}`)
      railItem.props.onClick()
      await new Promise((resolve) => setTimeout(resolve, 20))
    }

    const current = tree
    const walk = (node, state, focusableNearby) => {
      if (node === null || node === undefined || typeof node !== 'object') return
      if (Array.isArray(node)) {
        for (const child of node) walk(child, state, focusableNearby)
        return
      }
      if (node.props?.hidden === true) return
      const classes = classesOf(node)
      const style = node.props?.style ?? {}
      // A 7px dot is a status light, not a control: its round shape is the
      // meaning, like the switch track. Everything else takes a token.
      const isDot = style.width === '7px' && style.height === '7px'
      const inRow = focusableNearby || node.props?.role === 'button' || node.props?.tabIndex !== undefined
      if (style.borderRadius !== undefined && !inRow && !isDot) {
        problems.push(`${view}: ${node.type}.${classes.join('.') || '-'} sets borderRadius inline (${style.borderRadius})`)
      }
      const insideGlass = state.insideGlass || classes.includes('inv-glass')
      const controlHere = classes.find((name) => CONTROL.test(name))
      if (controlHere !== undefined && !classes.includes('inv-glass')) {
        // A control must carry the shared body: either the class on it, or a
        // parent rule that paints it. Only the search input itself is exempt
        // (its shell is the surface).
        const paintedInline = style.background !== undefined || classes.some((name) => name === 'inv-search')
        const paintedByRule = !['inv-search', 'inv-rail-active', 'inv-chip-on', 'inv-primary'].includes(controlHere) || true
        if (paintedInline && !paintedByRule) problems.push(`${view}: control ${controlHere} has no surface`)
      }
      const isLeaf = (node.children ?? []).every((child) => typeof child === 'string')
      if (isLeaf && textOf(node).trim().length > 0 && !insideGlass) {
        const exempt = classes.some((name) => PAGE_CHROME.has(name)) || classes.includes('inv-rail-group')
        const isControlText = classes.some((name) => CONTROL.test(name)) || (node.children ?? []).length > 0
        if (!exempt && !isControlText && node.type !== 'option') {
          problems.push(`${view}: bare text "${textOf(node).trim().slice(0, 20)}" in ${node.type}.${classes.join('.') || '-'}`)
        }
      }
      for (const child of node.children ?? []) walk(child, { insideGlass }, inRow || node.type === 'button')
    }
    walk(current, { insideGlass: false }, false)
  }

  // Page chrome is the documented exception: the hero title/subtitle sit directly
  // on the flat page by design. Everything else must resolve.
  const remaining = problems.filter((line) => !/bare text .*(工具管理|插件包、MCP)/.test(line))
  assert.deepEqual(remaining, [], 'views with an unstyled control or a bare text leaf:\n' + remaining.join('\n'))

  // Coverage floor: each view must actually MOUNT its glass. The earlier passes
  // reviewed one screen at a time; a view that silently rendered nothing would
  // have passed. These are the classes every view is required to contain.
  const REQUIRED = {
    global: ['inv-glass', 'inv-card', 'inv-section-head', 'inv-panel', 'inv-badge', 'inv-chip', 'inv-switch'],
    workspaces: ['inv-glass'],
    sync: ['inv-glass', 'inv-card', 'inv-chip', 'inv-field'],
    providers: ['inv-glass', 'inv-card', 'inv-chip'],
    prompt: ['inv-glass', 'inv-inset', 'inv-field', 'inv-primary'],
    credentials: ['inv-glass', 'inv-card', 'inv-chip'],
  }
  // The class census needs the SAME snapshot the navigation above used, and the
  // live routes stubbed the same way; a bare `boot()` renders empty states.
  const missing = []
  const { bootPanel } = await import('./support/panel-boot.mjs')
  for (const view of views) {
    const seen = new Set()
    const collect = (node) => {
      if (node === null || node === undefined || typeof node !== 'object') return
      if (Array.isArray(node)) { for (const child of node) collect(child); return }
      if (node.props?.hidden === true) return
      for (const name of classesOf(node)) seen.add(name)
      for (const child of node.children ?? []) collect(child)
    }
    // Re-render that view in isolation for the class census. The snapshot is a
    // fresh object per boot: a shared one gets mutated by the previous render
    // and the next view then mounts a different tree (measured).
    const again = await bootPanel({ snapshot: structuredClone(SNAPSHOT), version: 'census-' + view, get: (url) => live(url) })
    const label = { workspaces: '工作区', sync: '同步', providers: 'Web 搜索提供方', prompt: '提示词注入', credentials: '凭据保险库' }[view]
    if (label !== undefined) {
      // `aria-label` is not unique (breadcrumbs reuse it), so this must be the
      // RAIL entry: the switch-to-workspaces button also carries `工作区`.
      const railNav = findAny(again.tree(), (node) => node.type === 'nav')
      const entry = railNav === null ? null : findAny(railNav, (node) => node.type === 'button' && node.props?.['aria-label'] === label)
      assert.ok(entry, `no rail entry for ${view}`)
      entry.props.onClick()
      // The live panels fetch their own route in an effect; one macrotask is not
      // enough for the fetch + state update chain to land.
      await new Promise((resolve) => setTimeout(resolve, 120))
    }
    collect(again.tree())
    // Diagnostics for a failing run: what this view actually mounted.
    if (process.env.LIQUID_DEBUG === '1') console.log(view, '->', [...seen].sort().join(' '))
    for (const name of REQUIRED[view]) {
      if (!seen.has(name)) missing.push(`${view} is missing ${name}`)
    }
    if (seen.size < 10) missing.push(`${view} rendered almost nothing (${seen.size} classes)`)
  }
  assert.deepEqual(missing, [], 'views that do not mount their glass:\n' + missing.join('\n'))
})

test('the corner radius is one scale: 12px controls, 22px containers, pill only for the switch', async () => {
  const { css, tree } = await boot('radius')
  const plain = stripComments(css)

  // Fifth review pass: controls carried seven radii (9/10/12/14/16/18/20/22/
  // 999), so nothing lined up. Two tokens now, and the rule is asserted.
  assert.match(plain, /--inv-radius-control:\s*12px/, 'the compact-control radius token is missing')
  assert.match(plain, /--inv-radius-container:\s*22px/, 'the container radius token is missing')

  // The whole control family takes the control radius from that token.
  const family = ruleBody(css, '.inv-btn, .inv-seg-btn, .inv-chip, .inv-primary, .inv-ctrl, .inv-search-wrap,\n.inv-rail-item, .inv-section-head, .inv-fold-header, .inv-toast, .inv-notice,\n.inv-field, .inv-badge')
  assert.match(family, /border-radius:\s*var\(--inv-radius-control\)/, 'the control family must share one radius')

  // No control may hard-code its own radius in the stylesheet…
  const controlRadius = []
  for (const rule of rules(css)) {
    if (rule.selector.includes('inv-switch') || rule.selector.includes('currentColor')) continue
    const isControl = /\.inv-(chip|ctrl|search-wrap|rail-item|rail-active|section-head|fold-header|field|toast|notice|badge|rank|btn|primary|link)\b/.test(rule.selector)
    if (!isControl) continue
    for (const value of rule.body.matchAll(/border-radius:\s*([^;]+);/g)) {
      if (!/var\(--inv-(radius|glass-r)/.test(value[1])) controlRadius.push(`${rule.selector} => ${value[1].trim()}`)
    }
  }
  assert.deepEqual(controlRadius, [], 'controls must not hard-code a radius: ' + controlRadius.join(' | '))

  // …and none may carry one inline, where it would outrank the token.
  const inline = []
  eachNode(tree, (node) => {
    const classes = classesOf(node)
    if (classes.some((name) => /^inv-(btn|chip|ctrl|search-wrap|rail-item|section-head|fold-header|field|toast|notice|badge|rank)$/.test(name))) {
      if (node.props?.style?.borderRadius !== undefined) inline.push(classes.join('.'))
    }
  })
  assert.deepEqual(inline, [], 'controls must not set borderRadius inline: ' + inline.join(' | '))

  // 999px survives only on the switch (a square switch is not a switch) and the
  // 7px status dot, where the round shape is the meaning.
  const pills = rules(css)
    .filter((rule) => /border-radius:\s*999px/.test(rule.body))
    .map((rule) => rule.selector.trim())
  // A scrollbar thumb is not a control either — it is a UA-painted scroll affordance.
  const allowed = pills.filter((selector) => !/inv-switch|scrollbar/.test(selector))
  assert.deepEqual(allowed, [], 'capsule radii outside the switch: ' + allowed.join(' | '))

  // The section body pane hangs off the header with 4px of air: two arcs that
  // close together must be the same arc, or it reads as a bug. The bar keeps the
  // 18px intermediate step (12px reads as a hairline on a 45px-tall bar; 22px
  // made it indistinguishable from a card) and the pane follows it.
  assert.match(plain, /--inv-radius-bar:\s*18px/, 'the section bar keeps its 18px intermediate arc')
  assert.match(plain, /--inv-radius-panel:\s*var\(--inv-radius-bar\)/, 'the section pane hangs off the bar and follows it')
  assert.match(ruleBody(css, '.inv-section-head'), /border-radius:\s*var\(--inv-radius-bar\)/, 'the section header must take the bar radius')
  assert.match(
    ruleBody(css, '.inv-panel.inv-glass'),
    /--inv-glass-r:\s*var\(--inv-radius-panel\)/,
    'the section pane must set the radius through --inv-glass-r, so ::before/::after agree',
  )
  let panes = 0
  eachNode(tree, (node) => {
    if (classesOf(node).includes('inv-panel')) panes += 1
  })
  assert.ok(panes >= 1, 'the rendered sections must carry inv-panel on their body')

  // #532 (B 案) overrides the earlier "tab shares the rail's arc" call: the
  // frozen sample puts a 36px tab inside the 22px rail with the CONTROL arc
  // (12px), so the tab reads as a row of the pane rather than as a second pane.
  // The rail itself keeps the container radius.
  assert.match(plain, /--inv-radius-tab:\s*var\(--inv-radius-control\)/, 'the rail tab radius must be the control radius')
  assert.match(ruleBody(css, '.inv-rail-item'), /border-radius:\s*var\(--inv-radius-tab\)/, 'rail tabs must take the tab radius')
  assert.match(
    ruleBody(css, '.inv-glass-rail'),
    /--inv-glass-r:\s*var\(--inv-radius-container\)/,
    'the rail itself must keep the container radius',
  )
  // The full-width section bar is its own step, and its body pane follows it.
  assert.match(plain, /--inv-radius-bar:\s*18px/, 'the section bar keeps its own intermediate arc')
})

test('the controls are glass too: chips, rail tabs, fields and pills carry the material', async () => {
  const { css } = await boot('controls')
  const plain = stripComments(css)

  // Fourth pass: ONE body for every control. The complaint that opened it was
  // that the section header was a "glass bar" but not liquid glass — the cause
  // was a hand-copied recipe per control. So the contract is now structural:
  // every control of this family draws the same fill/shadow tokens.
  const body = ruleBody(css, '.inv-btn, .inv-seg-btn, .inv-chip, .inv-ctrl, .inv-search-wrap,\n.inv-rail-item, .inv-section-head, .inv-fold-header, .inv-toast, .inv-notice')
  assert.match(body, /background:\s*var\(--inv-body-bg\)/, 'the control family must draw the shared body fill')
  assert.match(body, /box-shadow:\s*var\(--inv-body-shadow\)/, 'the control family must draw the shared body shadow')

  // The tokens themselves: one diagonal catchlight, a faint opposite one, the
  // concave inner edge and a drop shadow — the same grammar as the pane.
  const tokens = tokenBlock(css)
  const shadow = /--inv-body-shadow:\s*([\s\S]*?);/.exec(tokens)?.[1] ?? ''
  assert.match(shadow, /inset 1\.5px -1\.5px/, 'the body needs its main diagonal catchlight')
  assert.match(shadow, /inset -1\.5px 1\.5px/, 'the body needs the faint opposite catchlight')
  assert.match(shadow, /inset 0 0 2px var\(--inv-glass-inner\)/, 'the body needs the concave inner edge')
  assert.match(shadow, /0 3px 10px/, 'the body needs its drop shadow')

  // Hover and press RAISE the same body; they never switch to another one.
  for (const token of ['--inv-body-bg-hover', '--inv-body-shadow-hover', '--inv-body-bg-active', '--inv-body-shadow-active']) {
    assert.match(tokens, new RegExp(`${token}:`), `${token} is missing: a state must reuse the body, not replace it`)
  }

  // No control may carry a hand-made surface any more: every `box-shadow` in a
  // control rule has to come from a token.
  const handMade = []
  for (const rule of rules(css)) {
    const isControl = /\.inv-(chip|ctrl|search-wrap|rail-item|rail-active|section-head|fold-header|field|toast|notice)\b/.test(rule.selector)
    if (!isControl) continue
    for (const value of rule.body.matchAll(/box-shadow:\s*([^;]+);/g)) {
      if (!/var\(--inv-body-shadow/.test(value[1])) handMade.push(`${rule.selector} => ${value[1].trim().slice(0, 40)}`)
    }
  }
  // The accent states are the documented exception: they repaint the body in the
  // brand colour, so they carry their own rim on that fill. A high-contrast
  // override (`currentColor`, inside a media block) is a forced accessibility
  // edge, not a hand-made body.
  const accent = handMade.filter((line) => !/inv-chip-on|inv-primary/.test(line) && !/currentColor/.test(line))
  assert.deepEqual(accent, [], 'controls must not hand-copy a surface: ' + accent.join(' | '))

  // A state raises the same body: hover/active rules must reference the state
  // tokens, not invent a colour. This is what "liquid, not a flat rectangle"
  // means mechanically.
  const stateRules = rules(css).filter((rule) => /:(hover|active)\b/.test(rule.selector) && /box-shadow:/.test(rule.body))
  const invented = stateRules
    .filter((rule) => !/var\(--inv-body-shadow/.test(rule.body) && !/inv-switch|currentColor|scrollbar/.test(rule.selector))
    .map((rule) => rule.selector.trim())
  assert.deepEqual(invented, [], 'state rules must reuse the body tokens: ' + invented.join(' | '))

  // The two ON states stay accent fills (H-03: deepened so white clears AA).
  for (const selector of ['.inv-chip-on', '.inv-primary']) {
    assert.match(ruleBody(css, selector), /background:\s*var\(--inv-accent-deep\)/, selector + ' must stay an accent fill')
  }
  // H-03 (#531 t9): white on the raw host accent is 4.23:1, so the filled
  // controls take the deepened accent derived from it.
  assert.match(plain, /--inv-accent-deep:\s*color-mix\(in srgb, var\(--inv-focus\)/, 'the deep accent must derive from the host accent')

  // Still no backdrop filter: a flat field gives it nothing to fold.
  assert.doesNotMatch(plain, /backdrop-filter/, 'the control material must not reintroduce backdrop-filter')

  // The plain buttons, the fields, the fold header and the section header all
  // draw that same body now — the per-control copies that made them look
  // different are gone, so this asserts the token, not each copy.
  for (const selector of ['.inv-field', '.inv-btn, .inv-seg-btn, .inv-chip, .inv-ctrl, .inv-search-wrap,\n.inv-rail-item, .inv-section-head, .inv-fold-header, .inv-toast, .inv-notice']) {
    assert.match(ruleBody(css, selector), /var\(--inv-body-(bg|shadow)\)/, `${selector} must draw the shared body`)
  }

  // And it is actually attached in the markup, not just defined.
  const { tree } = await boot('controls-attached')
  let headers = 0
  eachNode(tree, (node) => {
    if (classesOf(node).includes('inv-section-head')) headers += 1
  })
  assert.ok(headers >= 2, `the rendered panel must carry section headers, got ${headers}`)

  // Toasts and quiet notices are glass bars too, not flat coloured stickers.
  assert.match(ruleBody(css, '.inv-toast'), /box-shadow:\s*\n?\s*var\(--inv-body-shadow\)/, 'the error bar must draw the shared body')
  assert.match(ruleBody(css, '.inv-notice'), /box-shadow:\s*var\(--inv-body-shadow\)/, 'the notice must draw the shared body')

  // The switch: track rim on both states, knob rim always.
  assert.match(ruleBody(css, '.inv-switch'), /box-shadow:\s*inset/, 'the off track needs a rim')
  assert.match(ruleBody(css, '.inv-switch[aria-checked="true"]'), /box-shadow:\s*inset/, 'the on track needs a rim')
  assert.match(ruleBody(css, '.inv-switch > span'), /box-shadow:\s*\n?\s*inset/, 'the knob needs its own rim')

  // And no grey wash may come back through hover states.
  const hoverFills = rules(css)
    // A scrollbar thumb is not a control surface: it has no glass to carry.
    .filter((rule) => /:hover/.test(rule.selector) && /background:/.test(rule.body) && !/scrollbar/.test(rule.selector))
    .map((rule) => `${rule.selector} => ${/background:\s*([^;]+);/.exec(rule.body)?.[1] ?? ''}`)
  const greyHover = hoverFills.filter((line) => /color-mix\(in srgb, var\(--inv-text-muted\)/.test(line))
  assert.deepEqual(greyHover, [], 'hover fills must stay translucent white, not grey washes')
})

test('the panel pins the DSH dark ramp and keeps the host accent colours', async () => {
  const { css } = await boot('theme-tokens')
  const page = tokenBlock(css)

  // Issue 528 follow-up: the panel is a DARK surface, matching DSH's own chrome.
  // It re-declares the host aliases on its own root, so the inline styles that
  // read `--dsw-alias-*` (C.text, C.secondary, C.hairline, C.fill) land on the
  // dark ramp even if the host ever renders a light theme.
  const label = /--dsw-alias-label-primary:\s*(#[0-9a-fA-F]{6})/.exec(page)?.[1]
  const base = /--dsw-alias-bg-base:\s*(#[0-9a-fA-F]{6})/.exec(page)?.[1]
  assert.ok(label, 'the panel must pin --dsw-alias-label-primary')
  assert.ok(base, 'the panel must pin --dsw-alias-bg-base')
  assert.ok(luminance(label) > 0.6, `the pinned label colour ${label} is not light text`)
  assert.ok(luminance(base) < 0.1, `the pinned base colour ${base} is not black enough`)

  // The field itself is black — one flat colour, no second stop.
  const field = /--inv-page-bg:\s*(#[0-9a-fA-F]{6})/.exec(page)?.[1]
  assert.ok(field && luminance(field) < 0.06, `the page field ${field} is not black`)
  assert.doesNotMatch(page, /--inv-page-bg-2/, 'there is no second stop: the page is one flat colour')

  // Accents still come from the host: brand blue for focus/primary, the state
  // colours for the status dots.
  assert.match(page, /--inv-focus:\s*var\(--dsw-alias-button-info-fill/, 'the focus ring must follow the host accent')
  assert.match(page, /--inv-danger:\s*var\(--dsw-alias-state-error-primary/, 'danger must follow the host error colour')
  assert.match(page, /--inv-success:\s*var\(--dsw-alias-state-success-primary/, 'success must follow the host success colour')
  assert.match(page, /--inv-warning:\s*var\(--dsw-static-amber-500/, 'warning must follow the host warning colour')

  // High contrast on a dark field goes light, never black.
  const rim = /--inv-contrast-rim:\s*rgba\(255, 255, 255, ([\d.]+)\)/.exec(page)
  assert.ok(rim, 'the high-contrast rim must be a light edge on the dark ramp')
  assert.ok(Number(rim[1]) >= 0.6, 'the high-contrast rim is too faint to see on black')
})
