#!/usr/bin/env node
/**
 * ui-harness — render the REAL browser half in headless Chromium.
 *
 * The unit tests render `client.js` against a minimal hooks runtime, which can
 * prove structure but not CSS, not layout, and not "does this actually draw".
 * This harness closes that gap: it serves the committed artifact and a snapshot
 * fixture over HTTP, mounts the panel in a real Chromium (headless — it never
 * touches a visible window), drives it with CDP, and writes PNG screenshots to
 * `.tmp/shots/`.
 *
 * Usage
 *   node scripts/ui-harness.mjs                       # overview, one screenshot
 *   node scripts/ui-harness.mjs --view sync           # navigate by rail label
 *   node scripts/ui-harness.mjs --click '[data-action="official"]'
 *   node scripts/ui-harness.mjs --out .tmp/shots/x.png --width 1100
 *   node scripts/ui-harness.mjs --fixture path.json   # real snapshot payload
 *
 * Dependencies: none added. React/ReactDOM come from the DSH install itself
 * (see "the React gap" below); Chromium is the browser already on the machine.
 *
 * THE REACT GAP (and the minimal substitute)
 * -----------------------------------------
 * The panel's client half needs React and — because something has to mount it —
 * react-dom. This package has NO runtime dependency on either (the host
 * provides `require('react')`), and the repo's node_modules only carries
 * `react@18.3.1` (a devDependency of the tests, no react-dom).
 *
 * So the harness reuses the GUI's own pair from the installed DSH app.asar:
 *
 *   resources/app.asar
 *     /dsh/node_modules/@deepseek-ai/dsh-client-ui-react/lib/client.react.js
 *     …client.react-dom.js, client.react-dom-client.js, client.react-jsx-runtime.js,
 *     …client.rolldown-runtime.js, client.js   (the `provides` map)
 *
 * Those chunks are the host's real module-loader protocol
 * (`window.__ModuleLoader__.load({ id, chunk, deps, factory, provides })`), so
 * the harness's shim is the same contract the GUI runs — not a mock of React.
 * They are extracted once into `.tmp/harness/react/` and reused.
 *
 * If the asar is somewhere unusual, point `DSH_APP_ASAR` at it. If it cannot be
 * found at all, the harness stops with the paths it tried and this fallback:
 * put a `react-dom@18.3.1` (matching the repo's React) UMD build at
 * `.tmp/harness/vendor/react-dom.development.js` and the same
 * `.tmp/harness/vendor/react.development.js`; the loader shim prefers that
 * directory when it exists.
 */
import { createServer } from 'node:http'
import { createReadStream, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { openSync, readSync, closeSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'

const here = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(here, '..')
const tmp = join(repoRoot, '.tmp')
const harnessDir = join(tmp, 'harness')
const reactDir = join(harnessDir, 'react')
const vendorDir = join(harnessDir, 'vendor')
const shotsDir = join(tmp, 'shots')
const fixtureDir = join(tmp, 'fixtures')

const argv = process.argv.slice(2)
const arg = (name, fallback) => {
  const index = argv.indexOf('--' + name)
  return index >= 0 && argv[index + 1] !== undefined ? argv[index + 1] : fallback
}
const flag = (name) => argv.includes('--' + name)

const view = arg('view', null)
const clickSelector = arg('click', null)
const out = resolve(repoRoot, arg('out', join('.tmp', 'shots', 'global.png')))
const width = Number.parseInt(arg('width', '1280'), 10)
const height = Number.parseInt(arg('height', '900'), 10)
const fixturePath = arg('fixture', join(fixtureDir, 'inventory-snapshot.json'))

// ---- the fixture ----------------------------------------------------------
//
// A snapshot payload shaped like GET /inventory/snapshot. The live route needs
// the GUI's session token (401 without it), so the default is a hand-built
// fixture that exercises every section; drop a real payload at
// .tmp/fixtures/inventory-snapshot.json (or pass --fixture) to use it instead.
const DEFAULT_FIXTURE = {
  generatedAt: 1_767_000_000_000,
  profile: { dir: 'C:/p/desktop', bundles: ['dsh-inventory'] },
  packages: [
    { name: 'dsh-tool-search', version: '0.1.8', declaredBy: ['bundles'], installed: true, loaded: true, orphan: false, rowless: false, fiberPhase: 'active' },
    { name: '@deepseek-ai/dsh-core', version: '0.3.0-rc.1', declaredBy: ['dependencies'], installed: true, loaded: true, orphan: false, rowless: false, fiberPhase: 'active' },
  ],
  rows: [{ id: 'inventory', name: 'dsh-inventory', enabled: true, fiberPhase: 'active', group: false }],
  mcp: [
    { entryId: 'mcp-a', server: 'chrome-devtools', transport: 'stdio', command: 'npx -y chrome-devtools-mcp', enabled: true, fiberPhase: 'active', status: 'connected', toolCount: 3, toolNames: ['take_snapshot', 'click', 'type'] },
    { entryId: 'mcp-b', server: 'context7', transport: 'http', url: 'https://mcp.context7.com/mcp', enabled: false, fiberPhase: 'pending', status: 'disabled', toolCount: 0, toolNames: [] },
  ],
  skills: [
    { name: 'office', description: 'Office documents through officecli', source: 'user-dsh', disabled: false, global: true, toggleable: true, edges: [{ id: 'officecli', kind: 'cli', confidence: 'high' }] },
    { name: 'fy-code-animation', description: 'Code animation pipeline', source: 'user-dsh', disabled: false, global: true, toggleable: true, edges: [] },
    { name: 'reverse-engineer-anything', description: 'REA workflows', source: 'user-dsh', disabled: true, global: false, toggleable: true, edges: [] },
  ],
  tools: [],
  edges: [],
  workspaces: [
    { id: 'ws-1', title: 'DSH-plugins', path: 'E:/Project-hub/DSH-plugins', default: true, available: true, counts: { declared: 2, skills: 2 }, mcp: { servers: [{ name: 'chrome-devtools', transport: 'stdio' }] }, skills: [] },
    { id: 'ws-2', title: 'deepseek-harness', path: 'D:/Documents/deepseek-harness', available: false, counts: { declared: 0, skills: 0 }, mcp: { servers: [] }, skills: [] },
  ],
  counts: { packages: 2, mcp: 2, skills: 3, tools: 0, edges: 1, workspaces: 2 },
  warnings: [
    { code: 'orphan-package', message: 'dsh-websearch-failover@0.9.0 is installed but no profile declares it' },
  ],
  globalToggle: { mcp: true, skill: true },
}

const liveSync = {
  rows: [],
  counts: {},
  state: { repo: 'me/dsh-profile', repoUrl: '', mode: 'github', ref: 'main', path: 'manifest.json', hasToken: false, machineId: 'harness' },
  capabilities: { canPull: true, canPublish: true },
  manifest: null,
}

// ---- the React chunks from the GUI ----------------------------------------

const ASAR_CANDIDATES = [
  process.env.DSH_APP_ASAR,
  'E:/DeepSeekHarness/resources/app.asar',
  'C:/Program Files/DeepSeekHarness/resources/app.asar',
  'C:/Program Files (x86)/DeepSeekHarness/resources/app.asar',
  join(tmpdir(), 'DeepSeekHarness/resources/app.asar'),
].filter(Boolean)

const CHUNKS = [
  'client.rolldown-runtime.js',
  'client.react.js',
  'client.react-jsx-runtime.js',
  'client.react-dom.js',
  'client.react-dom-client.js',
  'client.js',
]

/** Read one file out of an asar archive (header JSON + offsets). */
function readAsarEntry(asarPath, wanted) {
  const fd = openSync(asarPath, 'r')
  try {
    const head = Buffer.alloc(16)
    readSync(fd, head, 0, 16, 0)
    const headerSize = head.readUInt32LE(12)
    const header = Buffer.alloc(headerSize)
    readSync(fd, header, 0, headerSize, 16)
    const tree = JSON.parse(header.toString('utf8'))
    const dataStart = 16 + headerSize
    const find = (node, prefix) => {
      for (const [name, entry] of Object.entries(node.files ?? {})) {
        const path = `${prefix}/${name}`
        if (entry.files) {
          const hit = find(entry, path)
          if (hit) return hit
        } else if (path === wanted) return entry
      }
      return null
    }
    const entry = find(tree, '')
    if (entry === null) throw new Error(`${wanted} not in ${asarPath}`)
    const buffer = Buffer.alloc(entry.size)
    readSync(fd, buffer, 0, entry.size, dataStart + Number(entry.offset))
    // These chunk files carry 2 bytes of the previous file's sourcemap tail in
    // front of their own `window.__ModuleLoader__.load(` call (verified against
    // package.json, which decodes cleanly at the same base). Strip anything
    // before the loader call so the browser parses the chunk.
    const text = buffer.toString('utf8')
    const marker = 'window.__ModuleLoader__.load('
    const at = text.indexOf(marker)
    return repairChunk(at > 0 ? text.slice(at) : text)
  } finally {
    closeSync(fd)
  }
}

/**
 * The asar entries for these chunks are stored a couple of bytes off (each one
 * starts with the tail of the previous file's sourcemap comment and therefore
 * ends a couple of bytes early). The prefix is stripped by the caller; the
 * missing tail is at most `)`/`;`/a newline, so try the handful of endings that
 * make the chunk parse and keep the first one that V8 accepts. A chunk that
 * still does not parse is returned as-is and fails loudly in the page.
 */
function repairChunk(text) {
  for (const tail of ['', '\n', ')', ')\n', '})', '})\n', ';', ';\n']) {
    const candidate = text + tail
    try {
      // Parse only: this never runs the chunk, it just proves the source is
      // whole. (The chunk's own `window` call happens in the browser.)
      new Function(candidate)
      return candidate
    } catch {
      /* try the next ending */
    }
  }
  return text
}

function ensureReact() {
  if (existsSync(join(vendorDir, 'react-dom.development.js'))) return { kind: 'vendor', dir: vendorDir }
  const ok = CHUNKS.every((name) => existsSync(join(reactDir, name)))
  if (ok) return { kind: 'gui', dir: reactDir }
  const asar = ASAR_CANDIDATES.find((candidate) => existsSync(candidate))
  if (!asar) {
    console.error('ui-harness: no React source found.')
    console.error('  tried asar:', ASAR_CANDIDATES.join(', '))
    console.error('  fallback: put react.development.js + react-dom.development.js (matching versions) in')
    console.error('            ' + vendorDir)
    process.exit(2)
  }
  mkdirSync(reactDir, { recursive: true })
  const base = '/dsh/node_modules/@deepseek-ai/dsh-client-ui-react/lib'
  for (const name of CHUNKS) {
    writeFileSync(join(reactDir, name), readAsarEntry(asar, `${base}/${name}`))
  }
  return { kind: 'gui', dir: reactDir }
}

// ---- the page -------------------------------------------------------------

function pageHtml(react) {
  const scripts =
    react.kind === 'gui'
      ? CHUNKS.map((name) => `<script src="/react/${name}"></script>`).join('\n')
      : `<script src="/vendor/react.development.js"></script>\n<script src="/vendor/react-dom.development.js"></script>`
  return `<!doctype html>
<html lang="zh"><head><meta charset="utf-8"><title>dsh-inventory harness</title>
<style>html,body{margin:0;height:100%;background:#0b0c10}#root{height:100%}</style>
</head><body><div id="root"></div>
<script>${loaderShim()}</script>
${scripts}
<script src="/client.js"></script>
<script>
  window.__harness = { status: 'loading', error: null }
  try {
    const mod = window.__harnessInstantiate('dsh-inventory')
    const dict = {}
    const injections = []
    const registrations = []
    mod.apply({
      effect: (fn) => fn(),
      locale: { register: (ns, d) => Object.assign(dict, d.zh || {}), bind: () => (key) => dict[key] ?? key },
      layout: { selectPanel() {} },
      slots: {
        inject: (name, factory) => injections.push({ name, factory }),
        register: (spec, component) => registrations.push({ spec, component }),
      },
    })
    for (const injection of injections) injection.factory()
    const main = registrations.find((entry) => entry.spec.name === 'main')
    if (!main) throw new Error('the panel registered no main slot')
    const React = window.__harnessRequire('react')
    const ReactDOM = window.__harnessRequire('react-dom/client')
    ReactDOM.createRoot(document.getElementById('root')).render(
      React.createElement(main.component, main.spec.inject()),
    )
    window.__harness.status = 'ready'
  } catch (error) {
    window.__harness.error = String((error && error.stack) || error)
    window.__harness.status = 'error'
  }
</script>
</body></html>`
}

/**
 * The host's module-loader contract, in ~40 lines.
 *
 * A definition is `{ id, chunk?, deps?, factory(require), provides? }`.
 * `provides` maps a bare specifier ("react", "react-dom/client") to a resolver
 * that is handed a `require` bound to that package's id. Relative specifiers
 * ("./client.react.js") resolve as chunks of the same id. Nothing is fetched:
 * every chunk registers itself by executing its own <script>.
 */
function loaderShim() {
  return `
    (function () {
      const definitions = new Map()
      const instances = new Map()
      const provides = new Map()
      const keyOf = (id, chunk) => id + '::' + (chunk || '<entry>')
      window.__ModuleLoader__ = {
        load(definition) {
          definitions.set(keyOf(definition.id, definition.chunk), definition)
          if (definition.provides) {
            for (const [specifier, resolve] of Object.entries(definition.provides)) {
              provides.set(specifier, { id: definition.id, resolve })
            }
          }
        },
      }
      function requireFrom(id) {
        return function (specifier) {
          if (provides.has(specifier)) {
            const provider = provides.get(specifier)
            return provider.resolve(requireFrom(provider.id))
          }
          if (specifier.startsWith('./')) {
            const key = keyOf(id, specifier.slice(2))
            if (instances.has(key)) return instances.get(key)
            const definition = definitions.get(key)
            if (!definition) throw new Error('no chunk ' + specifier + ' in ' + id + ' (loaded: ' + [...definitions.keys()].join(' ; ') + ')')
            const value = definition.factory(requireFrom(id))
            instances.set(key, value)
            return value
          }
          throw new Error('cannot require ' + specifier)
        }
      }
      window.__harnessRequire = requireFrom('')
      window.__harnessInstantiate = function (id) {
        const key = keyOf(id, undefined)
        if (instances.has(key)) return instances.get(key)
        const definition = definitions.get(key)
        if (!definition) {
          throw new Error('module ' + id + ' did not register itself (loaded: ' + [...definitions.keys()].join(',') + ')')
        }
        const value = definition.factory(requireFrom(id))
        instances.set(key, value)
        return value
      }
    })()
  `
}

// ---- the server -----------------------------------------------------------

function startServer(react) {
  const fixture = existsSync(fixturePath) ? readFileSync(fixturePath, 'utf8') : JSON.stringify(DEFAULT_FIXTURE)
  const clientJs = join(repoRoot, 'packages', 'dsh-inventory', 'client.js')
  const server = createServer((request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1')
    const send = (type, body) => {
      response.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' })
      response.end(body)
    }
    const json = (value) => send('application/json', JSON.stringify(value))
    if (url.pathname === '/') return send('text/html; charset=utf-8', pageHtml(react))
    if (url.pathname === '/client.js') {
      response.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' })
      return createReadStream(clientJs).pipe(response)
    }
    if (url.pathname.startsWith('/react/')) {
      const file = join(react.dir, url.pathname.slice('/react/'.length))
      if (!file.startsWith(react.dir + sep) || !existsSync(file)) return send('text/plain', 'missing ' + file)
      response.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' })
      return createReadStream(file).pipe(response)
    }
    if (url.pathname.startsWith('/vendor/')) {
      const file = join(vendorDir, url.pathname.slice('/vendor/'.length))
      if (!existsSync(file)) return send('text/plain', 'missing ' + file)
      response.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' })
      return createReadStream(file).pipe(response)
    }
    // The plugin's own routes, answered from the fixture.
    if (url.pathname === '/inventory/snapshot') return send('application/json; charset=utf-8', fixture)
    if (request.method === 'POST') return json({ ok: true, changed: true, live: true, moved: [], skipped: [] })
    if (url.pathname === '/inventory/sync') return json(liveSync)
    if (url.pathname === '/inventory/sync/config') return json({ ok: true })
    if (url.pathname === '/inventory/sync/preview') return json({ rows: [], counts: {}, manifest: null })
    if (url.pathname.startsWith('/prompt-inject')) return json({ text: '## Harness prompt\n\nrendered from the real client.js' })
    if (url.pathname.startsWith('/websearch-failover/api')) return json({ ok: true, providers: [], generatedAt: 1 })
    if (url.pathname.startsWith('/credential-vault/api')) return json({ ok: true, entries: [], records: [] })
    json({ ok: true })
  })
  return new Promise((resolveServer) => {
    server.listen(0, '127.0.0.1', () => resolveServer({ server, port: server.address().port }))
  })
}

// ---- Chromium over CDP ----------------------------------------------------

const BROWSER_CANDIDATES = [
  process.env.DSH_HARNESS_BROWSER,
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/microsoft-edge',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean)

function findBrowser() {
  const hit = BROWSER_CANDIDATES.find((candidate) => existsSync(candidate))
  if (!hit) {
    console.error('ui-harness: no Chromium browser found. Tried:')
    for (const candidate of BROWSER_CANDIDATES) console.error('  ' + candidate)
    console.error('Set DSH_HARNESS_BROWSER to a headless-capable Chromium/Edge binary.')
    process.exit(2)
  }
  return hit
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

async function waitForFile(path, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (existsSync(path)) {
      const text = readFileSync(path, 'utf8').trim()
      if (text.length > 0) return text.split('\n')[0]
    }
    await sleep(100)
  }
  throw new Error('timed out waiting for ' + path)
}

/** A tiny CDP client: one socket, one pending map. */
function connectCdp(wsUrl) {
  return new Promise((ready, fail) => {
    const socket = new WebSocket(wsUrl)
    const pending = new Map()
    let nextId = 1
    socket.addEventListener('open', () =>
      ready({
        send(method, params = {}) {
          const id = nextId++
          return new Promise((settle, reject) => {
            pending.set(id, { settle, reject, method })
            socket.send(JSON.stringify({ id, method, params }))
          })
        },
        close: () => socket.close(),
      }),
    )
    socket.addEventListener('error', (event) => fail(new Error('CDP socket error: ' + event.message)))
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data)
      if (message.id === undefined) return
      const entry = pending.get(message.id)
      if (!entry) return
      pending.delete(message.id)
      if (message.error) entry.reject(new Error(entry.method + ': ' + message.error.message))
      else entry.settle(message.result)
    })
  })
}

async function main() {
  const react = ensureReact()
  mkdirSync(shotsDir, { recursive: true })
  mkdirSync(harnessDir, { recursive: true })
  const { server, port } = await startServer(react)
  const base = `http://127.0.0.1:${port}`
  const profile = join(harnessDir, 'profile')
  // A reused profile can hold a stale DevToolsActivePort; the bound port is
  // authoritative only for that one launch.
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 120 })
  } catch {
    // A previous launch may still be releasing the profile; a fresh directory
    // name keeps this run's port file unambiguous.
  }
  mkdirSync(profile, { recursive: true })
  const browser = spawn(
    findBrowser(),
    [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-background-networking',
      '--remote-debugging-port=0',
      '--user-data-dir=' + profile,
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  )
  let stderr = ''
  browser.stderr.on('data', (chunk) => (stderr += String(chunk)))
  try {
    // `--remote-debugging-port=0` picks a free port and reports it on stderr;
    // the file is a second source, but the banner is the one that cannot be
    // stale for this process.
    let devtoolsPort = null
    for (let attempt = 0; attempt < 200 && devtoolsPort === null; attempt += 1) {
      const match = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//.exec(stderr)
      if (match) devtoolsPort = match[1]
      else await sleep(100)
    }
    if (devtoolsPort === null) devtoolsPort = await waitForFile(join(profile, 'DevToolsActivePort'), 20000)
    // The port file appears a beat before the HTTP endpoint answers.
    let targets = null
    let lastError = null
    for (let attempt = 0; attempt < 50; attempt += 1) {
      try {
        targets = await (await fetch(`http://127.0.0.1:${devtoolsPort}/json/list`)).json()
        break
      } catch (error) {
        lastError = error
        await sleep(100)
      }
    }
    if (targets === null) throw new Error(`devtools endpoint on ${devtoolsPort} never answered: ${lastError?.message}\n${stderr}`)
    const target = targets.find((entry) => entry.type === 'page')
    if (!target) throw new Error('no page target: ' + JSON.stringify(targets))
    const cdp = await connectCdp(target.webSocketDebuggerUrl)
    await cdp.send('Page.enable')
    await cdp.send('Runtime.enable')
    await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await cdp.send('Page.navigate', { url: base + '/' })
    // Poll the page's own readiness flag: the mount is synchronous but the
    // snapshot lands in an effect, so "ready" means "the panel drew".
    let status = null
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const probe = await cdp.send('Runtime.evaluate', {
        expression: 'JSON.stringify(window.__harness || null)',
        returnByValue: true,
      })
      status = probe.result.value === undefined || probe.result.value === 'null' ? null : JSON.parse(probe.result.value)
      if (status !== null && status.status === 'error') throw new Error('panel failed to mount:\n' + status.error)
      const hasPanel = await cdp.send('Runtime.evaluate', {
        expression: 'document.querySelectorAll(".inv-page").length',
        returnByValue: true,
      })
      if (status !== null && status.status === 'ready' && Number(hasPanel.result.value) > 0) break
      await sleep(100)
    }
    const evaluate = async (expression) => {
      const result = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
      if (result.exceptionDetails) throw new Error('page error: ' + JSON.stringify(result.exceptionDetails))
      return result.result.value
    }
    if (view !== null) {
      const clicked = await evaluate(`(() => {
        const label = ${JSON.stringify(view)}
        const button = [...document.querySelectorAll('.inv-glass-rail button')].find((node) => node.getAttribute('aria-label') === label)
        if (!button) return false
        button.click()
        return true
      })()`)
      if (clicked !== true) throw new Error(`no rail entry labelled "${view}"`)
      await sleep(250)
    }
    if (clickSelector !== null) {
      const clicked = await evaluate(`(() => {
        const node = document.querySelector(${JSON.stringify(clickSelector)})
        if (!node) return false
        node.click()
        return true
      })()`)
      if (clicked !== true) throw new Error(`no element matches ${clickSelector}`)
      await sleep(250)
    }
    const shot = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true })
    mkdirSync(dirname(out), { recursive: true })
    writeFileSync(out, Buffer.from(shot.data, 'base64'))
    const summary = await evaluate(`(() => {
      const page = document.querySelector('.inv-page')
      const scroll = document.querySelector('.inv-scroll')
      const actions = [...document.querySelectorAll('[data-action]')].map((node) => node.getAttribute('data-action'))
      const sections = [...document.querySelectorAll('.inv-section-head')].map((node) => node.textContent)
      return {
        pageHeight: page ? Math.round(page.getBoundingClientRect().height) : null,
        scrollHeight: scroll ? Math.round(scroll.scrollHeight) : null,
        actions,
        sections,
        classes: page ? [...new Set([...page.querySelectorAll('[class]')].flatMap((node) => [...node.classList]))].length : 0,
      }
    })()`)
    cdp.close()
    console.log('ui-harness: mounted', react.kind === 'gui' ? 'the GUI bundle' : 'the vendored build')
    console.log('  view      ', view ?? 'global')
    console.log('  actions   ', summary.actions.length > 0 ? summary.actions.join(', ') : '(none)')
    console.log('  sections  ', summary.sections.map((text) => text.trim().slice(0, 12)).join(' | '))
    console.log('  classes   ', summary.classes)
    console.log('  page h    ', summary.pageHeight, ' scroll h', summary.scrollHeight)
    console.log('  screenshot', out)
    if (flag('json')) console.log(JSON.stringify(summary, null, 2))
  } finally {
    browser.kill()
    server.close()
    if (flag('verbose') && stderr.trim().length > 0) process.stderr.write(stderr)
  }
}

main().catch((error) => {
  console.error('ui-harness failed:', error.message)
  process.exit(1)
})
