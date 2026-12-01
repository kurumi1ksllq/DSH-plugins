// #366: the terminal wrapper renames the bash tool to `zsh` on macOS, and the
// governor's shell lists never learned that name — the target key fell through to
// the generic branch, so pipes/semicolons stopped merging and the `cd <dir> &&`
// prefix stopped being stripped. Repeated-target detection (G2-A/G2-B) was
// systematically blind in zsh sessions while working in bash/pwsh.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { targetKey } from '../lib/governor-core.mjs'

test('zsh merges a pipe suffix like bash does', () => {
  const plain = targetKey('zsh', { command: 'cd /tmp && node t.js' })
  const piped = targetKey('zsh', { command: 'cd /tmp && node t.js | head' })
  assert.equal(piped, plain, 'the pipe suffix is the same target')
})

test('zsh merges a semicolon suffix like bash does', () => {
  const plain = targetKey('zsh', { command: 'cd /tmp && node t.js' })
  const chained = targetKey('zsh', { command: 'cd /tmp && node t.js; echo done' })
  assert.equal(chained, plain, 'a trailing command is the same target')
})

test('zsh and bash produce the same normalized digest', () => {
  // The key carries the tool name (`zsh::node#…`), so compare the DIGEST: that is
  // the part the shell-name list decides. A half-fix (call site updated, normalize
  // branch missed) still shows up here.
  const digestOf = (name, command) => targetKey(name, { command }).split('#').pop()
  assert.equal(digestOf('zsh', 'node t.js'), digestOf('bash', 'node t.js'))
  assert.equal(digestOf('zsh', 'cd /tmp && node t.js | head'), digestOf('bash', 'cd /tmp && node t.js | head'))
})

test('different commands stay different targets in zsh', () => {
  const a = targetKey('zsh', { command: 'node t.js --x=1' })
  const b = targetKey('zsh', { command: 'node t.js --x=2' })
  assert.notEqual(a, b)
})
