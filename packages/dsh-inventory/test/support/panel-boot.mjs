/**
 * Shared boot harness for the dsh-inventory client tests.
 *
 * The browser half is a single built artifact (`client.js`) served by the host
 * `dsh.client` contract. These tests render it in node against the same minimal
 * React hooks runtime used by `test/client.test.mjs`, with a stub module loader,
 * a stub Cordis context and a route-aware `fetch`. Keeping the bootstrap here
 * lets each issue's test file stay focused on its own assertion instead of
 * re-pasting the same ~60 lines.
 */
import { makeReactRuntime } from './react-runtime.mjs'

/** Flatten a rendered tree to its text. */
export function textOf(node) {
  if (node === null || node === undefined || node === false) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  return textOf(node.children)
}

/** Depth-first search for the first node matching a predicate. */
export function findNode(node, predicate) {
  if (node === null || node === undefined || typeof node !== 'object') return null
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = findNode(child, predicate)
      if (hit !== null) return hit
    }
    return null
  }
  if (predicate(node)) return node
  return findNode(node.children, predicate)
}

/** Depth-first walk visiting every node. */
export function eachNode(node, visit) {
  if (node === null || node === undefined || typeof node !== 'object') return
  if (Array.isArray(node)) {
    for (const child of node) eachNode(child, visit)
    return
  }
  visit(node)
  eachNode(node.children, visit)
}

/** Expand function components into their rendered element tree. */
export function resolveTree(node) {
  if (node === null || node === undefined || typeof node !== 'object') return node
  if (Array.isArray(node)) return node.map(resolveTree)
  if (typeof node.type === 'function') return resolveTree(node.type({ ...node.props, children: node.children }))
  return { ...node, children: (node.children ?? []).map(resolveTree) }
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

const json = (value) => ({ ok: true, status: 200, json: async () => value })

/**
 * Minimal document so `installStyles()` has somewhere to put its stylesheet.
 * Without it the panel skips the CSS half entirely, and a test that needs to
 * read a token (`--inv-section-gap`) or a rule body has nothing to read.
 */
function makeDocument() {
  const head = {
    children: [],
    appendChild(node) {
      this.children.push(node)
      node.parentNode = this
      return node
    },
    removeChild(node) {
      this.children = this.children.filter((child) => child !== node)
    },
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

/** Default shapes for the live sections' GET routes, so a test that only cares
 * about the overview does not have to stub them one by one. */
function defaultRoute(path) {
  if (path.startsWith('/credential-vault/api/')) return json({ ok: true, entries: [], records: [] })
  if (path.startsWith('/prompt-inject')) return json({ text: '' })
  if (path === '/inventory/sync') return json({ rows: [], state: {}, counts: {}, capabilities: {}, manifest: null })
  if (path.startsWith('/websearch-failover/api')) return json({ ok: true, providers: [], generatedAt: 0 })
  return null
}

/**
 * Boot the inventory panel against `snapshot`.
 *
 * @param {object} [options]
 * @param {object} [options.snapshot]  payload returned for `/inventory/snapshot`.
 * @param {function} [options.get]     per-route GET override `(url, init) => response | null`.
 * @param {function} [options.post]    POST handler `(url, init) => response`.
 * @param {string} [options.version]   cache-busting query, so repeated boots in one file re-import.
 * @param {Array<[string, string]>} [options.storage]  pre-seeded localStorage entries.
 * @param {object} [options.windowExtras]  extra `window` members (e.g. a `confirm`).
 * @param {object} [options.document]  document stub to install (defaults to a minimal one).
 * @returns {Promise<{calls:Array, storage:Map, tree:Function, render:Function, setPost:Function,
 *   module:object, css:Function}>}
 */
export async function bootPanel(options = {}) {
  const { snapshot, get, post, version = 'boot', storage: seedStorage, windowExtras } = options
  const { React, render, seedState } = makeReactRuntime()
  if (options.seed) seedState(options.seed)

  let loaded = null
  const storage = new Map(seedStorage ?? [])
  const doc = options.document ?? makeDocument()
  globalThis.window = {
    __ModuleLoader__: { load: (definition) => (loaded = definition) },
    confirm: () => true,
    localStorage: {
      getItem: (key) => (storage.has(key) ? storage.get(key) : null),
      setItem: (key, value) => storage.set(key, String(value)),
      removeItem: (key) => storage.delete(key),
    },
    ...(windowExtras ?? {}),
  }
  // The panel registers its one stylesheet from `apply()`; the stub has to be
  // in place before the module is imported or the CSS half never runs.
  globalThis.document = doc

  await import(new URL(`../../client.js?v=${version}`, import.meta.url).href)
  const module = loaded.factory(() => React)
  const dictionary = {}
  const injections = []
  const registrations = []
  module.apply({
    effect: (fn) => fn(),
    locale: {
      register: (ns, dict) => Object.assign(dictionary, dict.zh),
      bind: () => (key) => dictionary[key] ?? key,
    },
    layout: { selectPanel() {} },
    slots: {
      inject: (name, factory) => injections.push({ name, factory }),
      register: (spec, component) => registrations.push({ spec, component }),
    },
  })
  for (const injection of injections) injection.factory()
  const main = registrations.find((entry) => entry.spec.name === 'main')
  if (!main) throw new Error('main panel not registered')

  const calls = []
  const state = {
    post: post ?? (async () => ({ ok: true, status: 200, json: async () => ({ ok: true }) })),
  }
  globalThis.fetch = async (url, init = {}) => {
    const method = String(init.method ?? 'GET').toUpperCase()
    calls.push({ url: String(url), method, body: init.body })
    if (method === 'POST') return state.post(String(url), init)
    const path = String(url).split('?')[0]
    // A per-test `get` override wins over the built-in default shapes, so a
    // test can stub a live route (e.g. the credential audit log) without the
    // default empty response shadowing it.
    if (typeof get === 'function') {
      const custom = await get(String(url), init)
      if (custom) return custom
    }
    const fallback = defaultRoute(path)
    if (fallback) return fallback
    return json(snapshot)
  }

  const injected = main.spec.inject()
  render(main.component, injected)
  await tick()
  const css = () => (doc.head.children ?? []).map((node) => node.textContent).join('\n')
  return {
    calls,
    storage,
    module,
    css,
    tree: () => resolveTree(render(main.component, injected)),
    render: () => render(main.component, injected),
    setPost: (impl) => (state.post = impl),
  }
}

/** Click the nav entry whose `aria-label` is `label`, then re-render. */
export async function navigate(panel, label) {
  const entry = findNode(panel.tree(), (node) => node.type === 'button' && node.props?.['aria-label'] === label)
  if (!entry) throw new Error(`nav entry not found: ${label}`)
  entry.props.onClick()
  panel.render()
  await new Promise((resolve) => setTimeout(resolve, 10))
}
