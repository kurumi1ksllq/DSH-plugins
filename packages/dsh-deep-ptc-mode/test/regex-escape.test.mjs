/**
 * #278: deep-ptc had two byte-identical copies of `escapeRegExp`
 * (`sleep-lint.mjs` and `official-names.mjs`). Both build a RegExp from a
 * tool name that can contain `(`, `[`, `*` — the same class of bug #274 fixed
 * in inventory. One source, one place to get it wrong.
 *
 * The contract the callers rely on: after escaping, the token matches ITSELF
 * literally, and nothing else. These cases fail on a naive `replace('(', ...)`
 * and on an implementation that forgets `-` inside a character class.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { escapeRegExp } from '../lib/regex-escape.mjs'

test('every RegExp metacharacter is matched literally', () => {
  const tokens = [
    'read_file',
    'a(b)c',
    'a[b]c',
    'a*b+c?',
    'a.b|c',
    'a^b$c',
    'a{b}c',
    'a\\b',
    'a-b',
    'external_0',
  ]
  for (const token of tokens) {
    const pattern = new RegExp(`^${escapeRegExp(token)}$`, 'u')
    assert.ok(pattern.test(token), token + ' must match itself')
  }
})

test('an escaped token does not match a different string', () => {
  // 'a.c' must not match 'abc': that is the whole point of escaping.
  const pattern = new RegExp(`^${escapeRegExp('a.c')}$`, 'u')
  assert.equal(pattern.test('abc'), false)
  assert.equal(pattern.test('a.c'), true)
})

test('a metacharacter inside a character class is still literal', () => {
  // `[a-z]` in a token would otherwise become a range; `-` and `]` are the
  // two that a hand-rolled escaper usually misses.
  const token = '[a-z]-x'
  const pattern = new RegExp(`^${escapeRegExp(token)}$`, 'u')
  assert.ok(pattern.test('[a-z]-x'))
  assert.equal(pattern.test('m-x'), false)
})

test('non-string input is rejected rather than silently coerced', () => {
  // A tool name arriving as a number/undefined is a caller bug; coercing it
  // would build a RegExp that matches 'undefined'.
  assert.throws(() => escapeRegExp(undefined), TypeError)
  assert.throws(() => escapeRegExp(42), TypeError)
})
