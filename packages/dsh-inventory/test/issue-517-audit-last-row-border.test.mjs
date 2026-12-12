import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bootPanel, findNode, eachNode, navigate, textOf } from './support/panel-boot.mjs'

/**
 * #517 — 审计列表末行边框判断错误。
 *
 * 审计记录超过 40 条时，`audit.slice(0, 40)` 只渲染前 40 行，但末行判断用的是
 * `index === audit.length - 1`（>= 40），永不成立，第 40 行仍带底边，多一条
 * 分隔线。修法是末行判断改用切片后的长度。
 *
 * 断言走渲染：45 条记录只渲染 40 行，最后可见行必须无底边；改回
 * `audit.length - 1` 该断言变红。
 */

const BASIC = {
  generatedAt: 1,
  profile: { dir: 'C:/p/desktop', bundles: ['dsh-inventory'] },
  packages: [],
  rows: [],
  mcp: [],
  skills: [],
  tools: [],
  edges: [],
  counts: {},
  warnings: [],
}

function auditSnapshot(recordCount) {
  return {
    records: Array.from({ length: recordCount }, (_, index) => ({
      at: `2026-01-01T00:00:${String(index).padStart(2, '0')}`,
      name: `cred-${index}`,
      outcome: 'ok',
      source: 'set',
    })),
  }
}

/** Every rendered audit row (a div with a bottom border style). */
function auditRows(tree) {
  const rows = []
  eachNode(tree, (node) => {
    const style = node.props?.style
    if (!style || style.padding !== '6px 0') return
    if (typeof style.borderBottom === 'string') rows.push(node)
  })
  return rows
}

test('#517 审计超过 40 条时，最后可见行不带底边', async () => {
  const panel = await bootPanel({
    version: 'issue517',
    snapshot: BASIC,
    get: (url) => {
      const path = String(url).split('?')[0]
      if (path.endsWith('/audit')) return { ok: true, status: 200, json: async () => ({ ok: true, records: auditSnapshot(45).records }) }
      if (path.endsWith('/list')) return { ok: true, status: 200, json: async () => ({ ok: true, entries: [] }) }
      return null
    },
  })

  await navigate(panel, '凭据保险库')

  const auditButton = findNode(panel.tree(), (node) => node.type === 'button' && /使用日志|Audit log/.test(textOf(node)))
  assert.ok(auditButton, '找不到审计入口')
  auditButton.props.onClick()
  panel.render()
  await new Promise((resolve) => setTimeout(resolve, 10))

  const rows = auditRows(panel.tree())
  assert.equal(rows.length, 40, '超过 40 条时只渲染前 40 行')
  const last = rows[rows.length - 1]
  assert.equal(last.props.style.borderBottom, 'none', '第 40 行（最后可见行）不应带底边')
})

test('#517 审计不足 40 条时，末行仍无底边', async () => {
  const panel = await bootPanel({
    version: 'issue517-short',
    snapshot: BASIC,
    get: (url) => {
      const path = String(url).split('?')[0]
      if (path.endsWith('/audit')) return { ok: true, status: 200, json: async () => ({ ok: true, records: auditSnapshot(3).records }) }
      if (path.endsWith('/list')) return { ok: true, status: 200, json: async () => ({ ok: true, entries: [] }) }
      return null
    },
  })

  await navigate(panel, '凭据保险库')
  const auditButton = findNode(panel.tree(), (node) => node.type === 'button' && /使用日志|Audit log/.test(textOf(node)))
  auditButton.props.onClick()
  panel.render()
  await new Promise((resolve) => setTimeout(resolve, 10))

  const rows = auditRows(panel.tree())
  assert.equal(rows.length, 3)
  assert.equal(rows[rows.length - 1].props.style.borderBottom, 'none', '不足 40 条时末行也不应带底边')
})
