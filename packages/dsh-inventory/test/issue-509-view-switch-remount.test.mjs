import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { makeReactRuntime } from './support/react-runtime.mjs'

/**
 * #509 — 切换视图丢弃未保存输入。
 *
 * ## 为什么这条测试是结构断言
 *
 * React 用「父链 + key」识别一个组件实例。早先的实现把 `PromptInjector` 等
 * 组件同时渲染在总览的 Section 里和专用视图的 wrapper div 里——两条父链不同，
 * 即使 key 相同也是两个实例，导航一次就重挂载、本地状态清零。
 * （`test/support/react-runtime.mjs` 的 hook 槽按组件函数分配，新建 runtime
 * 才等价于新挂载，无法表达「同函数、不同父链」的差异，所以不能用渲染断言
 * 复现这条 React 语义。）
 *
 * ## 真正要钉住的契约
 *
 * 每个有本地状态的组件**只能有一个挂载点**。一个挂载点意味着它不可能因为
 * 换父链而被重挂载，视图切换只能改它的显隐。
 *
 * 反向验证：把任一组件重新渲染到第二个位置（例如在总览分支里再放一份），
 * 本文件即变红。
 */

const PANEL = readFileSync(new URL('../client/20-shell/20-panel.js', import.meta.url), 'utf8')
// #531: the overview's live-settings rows moved into the overview view module.
// The mount points stayed in the shell; the row builders went with their view.
const OVERVIEW = readFileSync(new URL('../client/30-views/10-overview.js', import.meta.url), 'utf8')

/** Count how many times `h(Component,` appears at a render site. */
function mountCount(component) {
  return (PANEL.match(new RegExp(`h\\(${component},`, 'g')) ?? []).length
}

test('#509 有本地状态的组件各只有一个挂载点', () => {
  // 这几个组件各自持有未保存的本地输入，重挂载就会丢失。
  const stateful = ['WebSearchProviders', 'CredentialVault', 'PromptInjector', 'SyncPanel']
  for (const component of stateful) {
    assert.equal(
      mountCount(component),
      1,
      `${component} 必须只有一个挂载点；多个挂载点 = 两条父链 = 切视图重挂载并丢输入`,
    )
  }
})

test('#509 挂载点由常驻宿主承载，按视图切显隐而非增删', () => {
  // 唯一的渲染点必须是 persistentHost(...)，它用 style.display / hidden 控制可见性。
  for (const component of ['WebSearchProviders', 'CredentialVault', 'PromptInjector', 'SyncPanel']) {
    const line = PANEL.split('\n').find((text) => text.includes(`h(${component},`))
    assert.ok(line, `${component} 的渲染点找不到`)
    assert.match(
      line,
      /persistentHost\(/,
      `${component} 必须挂在 persistentHost 里（显隐控制），而不是视图片段的条件分支里`,
    )
  }

  // persistentHost 必须真的隐藏而不是从树里移除（#531：显隐走 inv-hidden 类，
  // 不再用三份内联样式表达可见性）。
  assert.match(PANEL, /const persistentHost = \(key, visible, node\) =>/, 'persistentHost 定义缺失')
  assert.match(PANEL, /className: visible \? 'inv-host' : 'inv-host inv-hidden'/, 'persistentHost 隐藏时必须用 inv-hidden 类，不能返回 null')
  assert.match(PANEL, /hidden: visible \? undefined : true/, 'persistentHost 必须同时设 hidden 属性')
})

test('#509 总览里的 live 入口改成导航，不再原地展开同一组件', () => {
  // 总览里允许出现的是「跳转行」，不是组件本身。
  // #532 D3：三条跳转行收进一张卡（LinkGroup），不再是三个 link 段头 —— 这里
  // 断言「一个组里的三行各自跳转」，仍然不认本地构造器之外的东西。
  const liveBlock = OVERVIEW.slice(OVERVIEW.indexOf('const liveLinks = h(LinkGroup'))
  assert.match(liveBlock, /h\(LinkGroup, \{/, '总览 live 行必须是 LinkGroup 的三行')
  for (const target of ['providers', 'credentials', 'prompt']) {
    assert.match(liveBlock, new RegExp(`state\\.setView\\('${target}'\\)`), `总览 live 行必须跳到 ${target} 视图`)
  }

  // 组件本身绝不能出现在总览视图里：那会造出第二个挂载点。
  for (const component of ['WebSearchProviders', 'CredentialVault', 'PromptInjector']) {
    assert.doesNotMatch(
      OVERVIEW,
      new RegExp(component),
      `总览里不得内嵌 ${component}：那会造出第二个挂载点`,
    )
  }
})

test('#509 同步面板的表单态不会被重挂载重置', () => {
  // SyncPanel 的 seed 由 ref 控制，重挂载会让 ref 归零并重新从服务端 seed。
  // 它的单一挂载点保证了不会发生，这里钉住这个前提。
  const syncSource = readFileSync(new URL('../client/30-views/30-sync.js', import.meta.url), 'utf8')
  assert.match(syncSource, /const seeded = React\.useRef\(false\)/, 'SyncPanel 的表单 seed 由 ref 控制')
  assert.equal(mountCount('SyncPanel'), 1, 'SyncPanel 重挂载即重新 seed，必须只有一个挂载点')
})
// ---- 渲染断言：宿主必须真的在树里且非空 ----
//
// 上面四条读源码的断言抓不到最要命的失效模式：`persistentHost` 隐藏时改成
// `return null`（等于把「隐藏 = 卸载」塞回去），或者 `persistentLiveHosts`
// 只在某个视图下展开——两种都是源码形态看着没问题、行为却退回 bug。
// 实测：这两种变异下四条源码断言仍全绿。
//
// 这条断言的是**结构结果**：任何一个视图下，四个宿主都必须在树里且各带内容。
// 不能用「输入是否保留」来写——harness 的 hook 槽按组件函数分配，变异 E 下
// 输入值仍「保留」，会假绿。

const SNAPSHOT_509 = {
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

function textOf509(node) {
  if (node === null || node === undefined) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf509).join('')
  return textOf509(node.children)
}

function findNode509(node, predicate) {
  if (node === null || node === undefined || typeof node !== 'object') return null
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = findNode509(child, predicate)
      if (hit) return hit
    }
    return null
  }
  if (predicate(node)) return node
  return findNode509(node.children, predicate)
}

function resolveTree509(node) {
  if (node === null || node === undefined) return null
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(resolveTree509).filter((child) => child !== null)
  if (typeof node.type === 'function') return resolveTree509(node.type(node.props ?? {}))
  return { ...node, children: resolveTree509(node.children) }
}

async function boot509() {
  const { React, render } = makeReactRuntime()
  let loaded = null
  globalThis.window = { __ModuleLoader__: { load: (definition) => (loaded = definition) } }
  await import(new URL(`../client.js?v=issue509-host-${Math.random()}`, import.meta.url).href)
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

  globalThis.fetch = async (url, options = {}) => {
    const target = String(url)
    if (String(options.method ?? 'GET').toUpperCase() === 'POST') return { ok: true, status: 200, json: async () => ({ ok: true }) }
    if (target.startsWith('/credential-vault/api/')) return { ok: true, status: 200, json: async () => ({ ok: true, entries: [], records: [] }) }
    if (target.startsWith('/prompt-inject')) return { ok: true, status: 200, json: async () => ({ text: 'stored' }) }
    if (target === '/inventory/sync') {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          rows: [],
          state: { repo: 'me/repo', mode: 'github', ref: 'main', path: 'dsh-manifest.json', machineId: 'm1' },
          counts: {},
          capabilities: { canPull: true, canPublish: true },
          manifest: { fleetMachines: 1, publishedByThisMachine: true },
        }),
      }
    }
    if (target.startsWith('/websearch')) return { ok: true, status: 200, json: async () => ({ providers: [], stats: {} }) }
    return { ok: true, status: 200, json: async () => SNAPSHOT_509 }
  }

  const props = main.spec.inject()
  render(main.component, props)
  await new Promise((resolve) => setTimeout(resolve, 0))
  return {
    tree: () => resolveTree509(render(main.component, props)),
    render: () => render(main.component, props),
    navigate: (label) => {
      const entry = findNode509(resolveTree509(render(main.component, props)), (node) => node.type === 'button' && node.props?.['aria-label'] === label)
      assert.ok(entry, `navigation entry 缺失: ${label}`)
      entry.props.onClick()
    },
  }
}

/** 四个常驻宿主：key → 是否在树里、是否有渲染内容。 */
function hostsOf(tree) {
  const found = {}
  const walk = (node) => {
    if (node === null || node === undefined || typeof node !== 'object') return
    if (Array.isArray(node)) {
      for (const child of node) walk(child)
      return
    }
    // #531：宿主带 data-host 标记（React key 现在加了命名空间前缀，避免与总览
    // 的 live 跳转行同名——两者是同一个父级下的兄弟，同名 key 会让 React 复用
    // 行节点当宿主，隐藏的宿主不再是「隐藏」，而是被换成了另一棵子树）。
    const key = node.props?.['data-host']
    if (key === 'providers' || key === 'credentials' || key === 'prompt' || key === 'sync') {
      // 只认宿主：它是带 hidden 或 display 控制的那层 div。
      if (node.props?.hidden === true || node.props?.style?.display !== undefined || node.props?.className !== undefined) {
        found[key] = { present: true, hasContent: textOf509(node).length > 0 || (node.children ?? []).length > 0 }
      }
    }
    walk(node.children)
  }
  walk(tree)
  return found
}

test('#509 每个视图下四个宿主都在树里且非空（隐藏 ≠ 卸载）', async () => {
  const panel = await boot509()
  const views = ['总览', 'Web 搜索提供方', '提示词注入', '凭据保险库', '同步']

  for (const label of views) {
    panel.navigate(label)
    await new Promise((resolve) => setTimeout(resolve, 10))
    const hosts = hostsOf(panel.tree())

    for (const key of ['providers', 'credentials', 'prompt', 'sync']) {
      assert.ok(hosts[key]?.present, `视图「${label}」下宿主 ${key} 不在树里——隐藏不能等于卸载，否则组件会重挂载并丢输入`)
      assert.ok(hosts[key]?.hasContent, `视图「${label}」下宿主 ${key} 是空的——组件必须已挂载`)
    }
  }
})
