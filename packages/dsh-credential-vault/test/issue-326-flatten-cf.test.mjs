// #326: the prompt-index sanitiser must strip Unicode FORMAT characters too.
//
// `flatten` is described as the last line of defence for text that reaches the
// system prompt, but it only collapsed C0/DEL/NEL/LS/PS. store.js refuses Cf in
// names and metadata (zero-width spaces, BOM, bidi overrides) because they can
// disguise or reorder what a reader sees; an entry that predates that rule, or an
// imported one, still reached the index and could reorder a line invisibly.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { buildHintText } from '../lib/hint.js'

const Cf = /\p{Cf}/u

function entry(overrides = {}) {
  return {
    name: 'ok-name',
    slug: 'ok-name',
    kind: 'token',
    service: null,
    aliases: [],
    username: null,
    url: null,
    note: null,
    ...overrides,
  }
}

test('format characters never reach the index', () => {
  const samples = ['\u200b', '\u200d', '\u202e', '\u2066', '\ufeff', '\u061c', '\u2060']
  for (const char of samples) {
    const text = buildHintText([
      entry({ name: `na${char}me`, service: `svc${char}ice`, aliases: [`al${char}ias`] }),
    ])
    assert.equal(
      text.includes(char),
      false,
      `U+${char.codePointAt(0).toString(16).toUpperCase()} must not appear in the index`,
    )
    assert.deepEqual([...text].filter((ch) => Cf.test(ch)), [], 'no format character survives anywhere')
  }
})

test('ordinary text still passes through', () => {
  const text = buildHintText([entry({ name: 'github-token', service: 'github', aliases: ['gh'] })])
  assert.match(text, /github-token/)
  assert.match(text, /github/)
  assert.match(text, /gh/)
})
