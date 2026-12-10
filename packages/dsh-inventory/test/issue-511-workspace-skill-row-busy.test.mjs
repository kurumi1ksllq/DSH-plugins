import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bootPanel, findNode, textOf } from './support/panel-boot.mjs'

/**
 * #511 — 工作区技能行缺少进行中反馈。
 *
 * 同一页的 MCP 行在切换进行中显示 spinner（`blocked && busy.includes('|mcp|')
 * && busy.endsWith(...)`），技能行却没有对应分支，用户点技能开关后只看到全局
 * `blocked` 禁用，无行内反馈。修法是给 `skillRowNode` 加与 MCP 行一致的 spinner
 * 分支。
 *
 * 断言走渲染：点技能开关、POST 挂起时，该技能行内必须出现 spinner；删掉
 * skill 分支该断言变红。
 */

const SNAPSHOT = {
  generatedAt: 1,
  profile: { dir: 'C:/p/desktop', bundles: ['dsh-inventory'] },
  packages: [],
  rows: [],
  mcp: [],
  skills: [{ name: 'proj-skill', description: 'project skill', source: 'user-dsh', disabled: false, edges: [] }],
  tools: [],
  edges: [],
  counts: {},
  warnings: [],
  globalMcp: [],
  gateServerNameSuffix: '-ws',
  defaultWorkspaceId: 'ws-1',
  workspaceRegistryAvailable: true,
  workspaces: [
    {
      id: 'ws-1',
      title: 'Demo Workspace',
      path: 'D:/demo',
      available: true,
      default: true,
      mcp: { status: 'ok', servers: [] },
      skills: [
        {
          source: 'project-dsh',
          dir: 'D:/demo/.dsh/skills',
          rank: 100,
          exists: true,
          skills: [{ name: 'proj-skill', description: 'project skill', shadowed: false, linked: true }],
          diagnostics: [],
        },
      ],
      counts: { declared: 0, projectSkills: 1, sharedSkills: 0 },
    },
  ],
}

test('#511 技能行切换进行中显示 spinner，与 MCP 行一致', async () => {
  let release
  const panel = await bootPanel({
    version: 'issue511',
    snapshot: SNAPSHOT,
    post: () =>
      new Promise((resolve) => {
        release = () => resolve({ ok: true, status: 200, json: async () => ({ ok: true }) })
      }),
  })

  // 进入工作区 → 打开详情页。
  const wsEntry = findNode(panel.tree(), (node) => node.type === 'button' && node.props?.['aria-label'] === '工作区')
  assert.ok(wsEntry, '找不到工作区导航项')
  wsEntry.props.onClick()
  panel.render()
  await new Promise((resolve) => setTimeout(resolve, 10))

  const card = findNode(panel.tree(), (node) => node.props?.role === 'button' && textOf(node).includes('Demo Workspace'))
  assert.ok(card, '找不到工作区卡片')
  card.props.onClick()
  panel.render()
  await new Promise((resolve) => setTimeout(resolve, 10))

  const skillSwitch = findNode(panel.tree(), (node) => node.props?.role === 'switch' && node.props['aria-label'] === 'proj-skill')
  assert.ok(skillSwitch, '技能行没有开关')

  // 点开关，POST 挂起：此时该行应显示 spinner。
  skillSwitch.props.onClick()
  panel.render()
  await new Promise((resolve) => setTimeout(resolve, 0))

  const row = findNode(
    panel.tree(),
    (node) =>
      node.props?.style?.minHeight === '44px' &&
      findNode(node, (child) => child.type === 'span' && textOf(child) === 'proj-skill') !== null,
  )
  assert.ok(row, '找不到 proj-skill 行')
  const spinner = findNode(row, (node) => String(node.props?.className ?? '').includes('inv-spin'))
  assert.ok(spinner, '技能行切换进行中必须显示 spinner（与 MCP 行一致）')

  release()
})
