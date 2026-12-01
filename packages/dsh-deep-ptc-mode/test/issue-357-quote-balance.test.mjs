// #357: an unbalanced quote must not mask the rest of the reasoning.
//
// `maskQuotedSentenceStops` pushed a CJK opener (`“`/`‘`/`「`) onto its stack
// without checking that the closing quote exists later — a streaming open quote
// or a typo therefore masked every following sentence stop. `splitSentences`
// then merged the whole tail into one sentence, `hasExplicitConclusion` stopped
// matching, and the conclusion anchor silently never fired again.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { hasExplicitConclusion, maskQuotedSentenceStops, splitSentences } from '../lib/governor-anchor.mjs'

test('an opener with no closing partner masks nothing', () => {
  const text = '他写了一个“半开的引号然后继续。因此结论是这样。所以应该继续。'
  const masked = maskQuotedSentenceStops(text)
  assert.equal(masked, text, 'no pairing means no masking')
  assert.ok(splitSentences(text).length >= 2, 'the stops must still split sentences')
})

test('a properly paired quote still masks its internal stop', () => {
  const text = '他说“这里。不该断开”。然后继续。因此结论成立。'
  const masked = maskQuotedSentenceStops(text)
  assert.notEqual(masked, text, 'the quoted stop must be masked')
  // The quoted stop must NOT split: one sentence for the quote, then two more.
  assert.equal(splitSentences(masked).length, 3)
})

test("apostrophes inside a quote do not hide the closing quote", () => {
  // Two trailing apostrophes (#357): the OLD code pushed the first as a new
  // opening quote, so the real close was swallowed and the tail merged into one
  // sentence. old n=1 → new n=3.
  const text = '他说“the files' + "'" + ' owner 有问题。”然后我改代码。再跑测试。另见 userIds' + "'" + ' 字段。'
  const split = splitSentences(text)
  assert.ok(split.length >= 3, `the closing quote must still close: ${JSON.stringify(split)}`)
})

test('two open quotes sharing one close still split sentences', () => {
  // #357 review: `indexOf(close)` proved only that a close existed, so this
  // shape masked the whole tail and the conclusion anchor went silent.
  const text = '漏了一个“然后他又说“这里。有配对”。之后呢。因此结论成立。'
  assert.ok(splitSentences(text).length >= 4, `tail was masked: ${JSON.stringify(splitSentences(text))}`)
  assert.equal(hasExplicitConclusion(text, 0), true)
})

test('mis-nested quotes keep their sentence stops', () => {
  const text = '他说“外层『内层。结束”之后』。因此结论成立。'
  assert.ok(splitSentences(text).length >= 3)
  assert.equal(hasExplicitConclusion(text, 0), true)
})

test('a conclusion marker after an unbalanced quote is still recognised', () => {
  const reasoning = '我先看一下“这个引号没闭合的情况。因此结论是应当继续执行。所以下一步是写代码。'
  assert.equal(hasExplicitConclusion(reasoning, 0), true)
})
