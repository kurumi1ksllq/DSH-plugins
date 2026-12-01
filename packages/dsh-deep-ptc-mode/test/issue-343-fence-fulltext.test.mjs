// #343: fence parity must be counted over the whole text, not the last 4000 chars.
//
// A model writing a few hundred lines sits inside one ``` block for far longer
// than 4000 characters; the tail then shows no fence, the heuristic thinks it is
// outside, and it cuts a half-written code block — exactly what this guard is
// meant to prevent.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { insideUnclosedCodeFence } from '../lib/governor-softcut.mjs'

test('a long unclosed block is still recognised', () => {
  const body = 'const line = 1;\n'.repeat(600) // ~9 KB inside the fence
  assert.equal(insideUnclosedCodeFence('Let me write the file.\n```js\n' + body), true)
})

test('a long closed block is not inside', () => {
  const body = 'const line = 1;\n'.repeat(600)
  assert.equal(insideUnclosedCodeFence('```js\n' + body + '```\nDone.'), false)
})

test('odd fence count with or without a newline after it', () => {
  assert.equal(insideUnclosedCodeFence('```'), true)
  assert.equal(insideUnclosedCodeFence('```js\n'), true)
  assert.equal(insideUnclosedCodeFence('a\n```\nb\n```\nc'), false)
  assert.equal(insideUnclosedCodeFence('no fences here'), false)
})
