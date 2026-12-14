// #531: the MCP segment went empty on an install that had migrated its servers
// from `@deepseek-ai/dsh-mcp-client` rows to `@deepseek-ai/dsh-mcp-manager/server`
// rows — both forms are one server per row, with `config.serverName` and the
// row's own `disabled` field as the switch. These two cases pin that: the two
// forms are interchangeable, and an unrelated module is still not a server.
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { buildSnapshot } from '../lib/inventory.js'

/** The historical client row shape. */
const CLIENT_ROW = {
  id: 'mcp-client-docs',
  name: '@deepseek-ai/dsh-mcp-client',
  enabled: true,
  fiberPhase: 'active',
  config: { serverName: 'client-docs', transport: 'stdio', command: 'node' },
}

/** The manager row shape: same `serverName`, same transport fields. */
const MANAGER_ROW = {
  id: 'mcp-server-docs',
  name: '@deepseek-ai/dsh-mcp-manager/server',
  enabled: true,
  fiberPhase: 'active',
  config: { serverName: 'manager-docs', transport: 'stdio', command: 'node' },
}

function snapshotOf(rows) {
  return buildSnapshot({
    now: 1,
    packages: [],
    rows,
    tools: [],
    builtinTools: [],
    pluginTools: {},
    skillEdges: [],
    sessionEdges: [],
  })
}

test('#531 a manager row and a client row produce the same-shaped mcp entry', () => {
  const snapshot = snapshotOf([CLIENT_ROW, MANAGER_ROW])
  assert.equal(snapshot.mcp.length, 2, 'both row forms are MCP servers')

  const client = snapshot.mcp.find((entry) => entry.entryId === CLIENT_ROW.id)
  const manager = snapshot.mcp.find((entry) => entry.entryId === MANAGER_ROW.id)
  assert.ok(client, 'client row missing from the mcp segment')
  assert.ok(manager, 'manager row missing from the mcp segment')

  // Same fields, same order of keys — the panel renders one shape.
  assert.deepEqual(Object.keys(manager), Object.keys(client))
  // Same values wherever the row config is the same (only the identity differs).
  assert.deepEqual(
    { ...manager, entryId: '<id>', server: '<server>' },
    { ...client, entryId: '<id>', server: '<server>' },
  )
  assert.equal(manager.server, 'manager-docs')
  assert.equal(manager.transport, 'stdio')
  assert.equal(manager.command, 'node')
  assert.equal(manager.status, 'no-tools', 'no live tools in this fixture')
})

test('#531 an unrelated module row is still not an MCP server', () => {
  const snapshot = snapshotOf([
    { id: 'tool-search', name: '@deepseek-ai/dsh-tool-search', enabled: true, fiberPhase: 'active', config: { serverName: 'ghost' } },
    { id: 'plain', name: 'dsh-inventory', enabled: true, fiberPhase: 'active', config: { serverName: 'also-ghost' } },
  ])
  assert.deepEqual(snapshot.mcp, [])
})
