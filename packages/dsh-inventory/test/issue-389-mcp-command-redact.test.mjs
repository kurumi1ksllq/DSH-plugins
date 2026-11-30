// #389: the MCP card's `command` must be redacted like the row's config.
//
// `buildSnapshot` redacts `rows[].config.command` through `redactCommand` but
// passed `mcp[].command` straight through, and the panel renders the MCP card
// (`item.command ?? item.url`). A stdio server started as
// `node server.js --api-key=…` therefore showed the key in plain text while the
// same command was redacted one field away. `redactCommand` also missed
// Authorization headers and URL userinfo.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { buildSnapshot, summarizeConfig } from '../lib/inventory.js'

const SECRET = 'ctx7sk-TEST-0000-0000'

function snapshotWith(command) {
  return buildSnapshot({
    now: 1,
    profile: { dir: 'C:/p/desktop', bundles: ['dsh-inventory'] },
    packages: [],
    rows: [{ id: 'mcp-ctx7', name: '@deepseek-ai/dsh-mcp-client', enabled: true, fiberPhase: 'active', config: { serverName: 'ctx7', transport: 'stdio', command } }],
    skills: [],
    tools: [],
    builtinTools: [],
    sessionEdges: [],
    skillEdges: [],
  })
}

test('the MCP card command is redacted, and agrees with the row config', () => {
  const snapshot = snapshotWith(`C:/nodejs/node.exe --api-key=${SECRET} --verbose`)
  assert.ok(!snapshot.mcp[0].command.includes(SECRET), `mcp command leaked: ${snapshot.mcp[0].command}`)
  assert.equal(snapshot.mcp[0].command, snapshot.rows[0].config.command, 'one command, one redaction')
})

test('authorization headers and URL userinfo in a command are redacted', () => {
  const header = summarizeConfig({ command: `curl -sS -H "Authorization: Bearer ghp_SECRET123" https://api.example.com` })
  assert.ok(!header.command.includes('ghp_SECRET123'), `bearer leaked: ${header.command}`)

  const apiKeyHeader = summarizeConfig({ command: 'curl --header X-Api-Key:sk-live-abc123 https://api.example.com' })
  assert.ok(!apiKeyHeader.command.includes('sk-live-abc123'), `api-key header leaked: ${apiKeyHeader.command}`)

  const clone = summarizeConfig({ command: 'git clone https://user:secretpw@example.com/repo.git' })
  assert.ok(!clone.command.includes('secretpw'), `userinfo leaked: ${clone.command}`)
  assert.match(clone.command, /example\.com\/repo\.git/, 'the host and path survive')
})

test('a plain command is left alone', () => {
  const plain = summarizeConfig({ command: 'C:/nodejs/node.exe server.js --verbose' })
  assert.equal(plain.command, 'C:/nodejs/node.exe server.js --verbose')
})
