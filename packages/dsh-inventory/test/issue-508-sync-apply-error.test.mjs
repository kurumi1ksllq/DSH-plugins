import { test } from 'node:test'
import assert from 'node:assert/strict'

import { makeReactRuntime } from './support/react-runtime.mjs'

/**
 * #508 — 同步安装/发布失败时，服务端放在响应体里的错误详情被吞掉。
 *
 * `runApply` 先 `await response.json()` 消费了 body，失败时又让 `detailOf(response)`
 * 二次 `response.json()`；第二次读取抛错被内部 catch 吞掉，于是面板只剩
 * `HTTP 500`，用户看不到「磁盘满」这类真实原因。
 *
 * 这里只断言公开行为：点发布按钮 → 服务端返回 500 + `{error:"boom"}` →
 * 面板的 alert 必须出现 `boom`。把 `runApply` 改回「先消费 body 再 detailOf」的
 * 旧序，本用例即变红。
 */

// ---- 最小渲染辅助（与 client.test.mjs 同一套形状） ----

function textOf(node) {
  if (node === null || node === undefined) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  return textOf(node.children)
}

function findNode(node, predicate) {
  if (node === null || node === undefined || typeof node !== 'object') return null
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = findNode(child, predicate)
      if (hit) return hit
    }
    return null
  }
  if (predicate(node)) return node
  return findNode(node.children, predicate)
}

function resolveTree(node) {
  if (node === null || node === undefined) return null
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(resolveTree).filter((child) => child !== null)
  if (typeof node.type === 'function') return resolveTree(node.type(node.props ?? {}))
  return { ...node, children: resolveTree(node.children) }
}

/** A snapshot the panel can boot against; the sync view reads its own route. */
const SNAPSHOT = {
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

/** What `GET /inventory/sync` answers before any write. */
const SYNC_PAYLOAD = {
  rows: [],
  state: { repo: 'me/repo', mode: 'github', ref: 'main', path: 'dsh-manifest.json', machineId: 'm1' },
  counts: {},
  capabilities: { canPull: true, canPublish: true },
  manifest: { fleetMachines: 1, publishedByThisMachine: true },
}

async function bootPanel({ post } = {}) {
  const { React, render } = makeReactRuntime()
  let loaded = null
  globalThis.window = { __ModuleLoader__: { load: (definition) => (loaded = definition) } }
  await import(new URL(`../client.js?v=issue508-${Math.random()}`, import.meta.url).href)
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
  assert.ok(main, 'main panel not registered')

  const state = { post: post ?? (async () => ({ ok: true, status: 200, json: async () => ({ ok: true }) })) }
  globalThis.fetch = async (url, options = {}) => {
    const method = String(options.method ?? 'GET').toUpperCase()
    if (method === 'POST') {
      const response = await state.post(String(url), options)
      // A real Response body can be consumed ONCE. The bug in #508 is exactly a
      // second `response.json()` after the first already drained it, so a mock
      // that happily answers twice would make the test green for the wrong
      // reason (measured: the first version of this file passed against the
      // unfixed code). Wrap json() to fail on the second read, like the platform.
      let consumed = false
      const readJson = response.json
      return {
        ...response,
        json: async () => {
          if (consumed) throw new TypeError('Body is unusable: Body has already been read')
          consumed = true
          return readJson()
        },
      }
    }
    if (String(url).startsWith('/credential-vault/api/')) {
      return { ok: true, status: 200, json: async () => ({ ok: true, entries: [], records: [] }) }
    }
    if (String(url) === '/inventory/sync') return { ok: true, status: 200, json: async () => SYNC_PAYLOAD }
    return { ok: true, status: 200, json: async () => SNAPSHOT }
  }

  const injected = main.spec.inject()
  render(main.component, injected)
  await new Promise((resolve) => setTimeout(resolve, 0))
  const tree = () => resolveTree(render(main.component, injected))
  return { tree }
}

/** Open the 同步 view and return the current tree. */
async function openSync(tree) {
  const nav = findNode(tree(), (node) => node.type === 'button' && node.props?.['aria-label'] === '同步')
  assert.ok(nav, '同步 navigation entry missing')
  nav.props.onClick()
  await new Promise((resolve) => setTimeout(resolve, 0))
  return tree()
}

/** The publish button in the sync view. */
function publishButton(tree) {
  return findNode(tree, (node) => node.type === 'button' && textOf(node).includes('发布本机清单'))
}

// ---- 用例 ----

test('#508 发布失败时面板显示服务端 error 详情，而不是只剩 HTTP 状态', async () => {
  const { tree } = await bootPanel({
    post: async () => ({ ok: false, status: 500, json: async () => ({ error: '磁盘满' }) }),
  })
  const sync = await openSync(tree)
  const publish = publishButton(sync)
  assert.ok(publish, '发布按钮缺失')

  await publish.props.onClick()
  const after = tree()

  const alert = findNode(after, (node) => node.props?.role === 'alert' && /磁盘满/.test(textOf(node)))
  assert.ok(alert, '失败后必须出现带原因的 alert')
  assert.match(textOf(alert), /磁盘满/, '服务端 error 详情必须透出，而不是被 HTTP 状态顶掉')
})

test('#508 results[] 形式的失败逐项透出', async () => {
  const { tree } = await bootPanel({
    post: async () => ({
      ok: false,
      status: 500,
      json: async () => ({
        ok: false,
        results: [
          { key: 'dsh-a', ok: true },
          { key: 'dsh-b', ok: false, error: '网络不可达' },
        ],
      }),
    }),
  })
  const sync = await openSync(tree)
  await publishButton(sync).props.onClick()

  const alert = findNode(tree(), (node) => node.props?.role === 'alert' && /dsh-b/.test(textOf(node)))
  assert.ok(alert, '失败后必须出现带失败项名字的 alert')
  assert.match(textOf(alert), /dsh-b/, '失败项的名字要出现')
  assert.match(textOf(alert), /网络不可达/, '失败项的 error 要出现')
})

test('#508 非 JSON 响应体回落到 HTTP 状态，不静默', async () => {
  const { tree } = await bootPanel({
    post: async () => ({ ok: false, status: 502, json: async () => { throw new SyntaxError('not json') } }),
  })
  const sync = await openSync(tree)
  await publishButton(sync).props.onClick()

  const alert = findNode(tree(), (node) => node.props?.role === 'alert' && /502/.test(textOf(node)))
  assert.ok(alert, '非 JSON 失败也要有带状态码的 alert')
  assert.match(textOf(alert), /502/, '没有 JSON 详情时回落到 HTTP 状态码')
})

test('#508 成功路径不受影响，仍显示已发布', async () => {
  const { tree } = await bootPanel({
    post: async () => ({ ok: true, status: 200, json: async () => ({ ok: true }) }),
  })
  const sync = await openSync(tree)
  await publishButton(sync).props.onClick()

  const after = tree()
  assert.equal(findNode(after, (node) => node.props?.role === 'alert'), null, '成功时不该有 alert')
  assert.match(textOf(after), /已发布/, '成功提示要出现')
})
