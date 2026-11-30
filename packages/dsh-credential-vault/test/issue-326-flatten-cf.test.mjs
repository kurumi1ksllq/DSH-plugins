// #326: the prompt-index sanitiser must strip Unicode FORMAT characters too.
//
// `flatten` is described as the last line of defence for text that reaches the
// system prompt, but it only collapsed C0/DEL/NEL/LS/PS. store.js refuses Cf in
// names and metadata (zero-width spaces, BOM, bidi overrides) because they can
// disguise or reorder what a reader sees; an entry that predates that rule, or an
// imported one, still reached the index and could reorder a line invisibly.
//
// U+200D (zero-width joiner) is deliberately kept: it is what joins an emoji
// sequence into one glyph, and the rendered NAME must stay identical to the
// stored key or the model cannot pass it back to `use` (review finding).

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
  const samples = ['\u200b', '\u202e', '\u2066', '\ufeff', '\u061c', '\u2060']
  for (const char of samples) {
    const text = buildHintText([
      entry({ name: `na${char}me`, service: `svc${char}ice`, aliases: [`al${char}ias`] }),
    ])
    assert.equal(
      text.includes(char),
      false,
      `U+${char.codePointAt(0).toString(16).toUpperCase()} must not appear in the index`,
    )
    const stripped = [...text].filter((ch) => Cf.test(ch))
    assert.deepEqual(stripped, [], 'no format character other than U+200D survives anywhere')
  }
})

test('a zero-width joiner inside an emoji sequence is preserved', () => {
  const name = '\u{1F9D1}\u200D\u{1F4BB}'
  const text = buildHintText([entry({ name })])
  assert.ok(text.includes(name), 'the emoji sequence must survive intact so the name still round-trips')
})

test('ordinary text still passes through', () => {
  const text = buildHintText([entry({ name: 'github-token', service: 'github', aliases: ['gh'] })])
  assert.match(text, /github-token/)
  assert.match(text, /github/)
  assert.match(text, /gh/)
})
