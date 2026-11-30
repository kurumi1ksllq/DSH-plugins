// #389 review follow-up: the command redactor must cover the same credential
// shapes the rest of the module already knows.
//
// The first cut hard-coded four header names (`x-api-key`, `x-auth-token`,
// `x-access-token`, `api-key`), so `X-Gitlab-Private-Token: glpat-…` and
// friends still leaked — and the env-prefix form MCP servers use most
// (`API_KEY=… node server.js`) was not covered at all. A credential must have
// one redaction rule per shape, not one per spelling.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { summarizeConfig } from '../lib/inventory.js'

function command(value) {
  return summarizeConfig({ command: value }).command
}

test('custom credential headers are redacted by name semantics, not a fixed list', () => {
  for (const header of [
    'X-Gitlab-Private-Token: glpat-SECRET123',
    'X-Gitea-Token: t0ken-SECRET123',
    'X-Any-Api-Key: sk-live-SECRET123',
    'Private-Token: glpat-SECRET123',
  ]) {
    const out = command(`curl -H "${header}" https://example.com`)
    assert.ok(!out.includes('SECRET123'), `${header} leaked: ${out}`)
  }
})

test('an env-prefixed credential in a command is redacted', () => {
  const out = command('API_KEY=ctx7sk-SECRET123 node server.js --verbose')
  assert.ok(!out.includes('SECRET123'), `env prefix leaked: ${out}`)
  assert.ok(out.includes('node server.js'), 'the command itself survives')

  const token = command('GITHUB_TOKEN="ghp_SECRET123" node s.js')
  assert.ok(!token.includes('ghp_SECRET123'), `quoted env leaked: ${token}`)
})

test('ordinary flags and prose containing the word key stay readable', () => {
  assert.equal(command('grep -n "the key name" src.js'), 'grep -n "the key name" src.js')
  assert.equal(command('node server.js --port 8080'), 'node server.js --port 8080')
})

test('a quoted header value does not swallow the closing quote or the rest of the line', () => {
  const out = command('curl -sS -H "Authorization: Bearer sk123" https://api.example.com')
  assert.ok(!out.includes('sk123'), `token leaked: ${out}`)
  assert.ok(out.endsWith('" https://api.example.com'), `the URL and closing quote must survive: ${out}`)

  const apiKey = command('curl -H "X-Api-Key: sk-live-1" https://h/p')
  assert.ok(!apiKey.includes('sk-live-1'))
  assert.ok(apiKey.endsWith('" https://h/p'), `quote/URL swallowed: ${apiKey}`)
})
