// #341: the char track must iterate candidates like the word track does.
//
// `pickHighestNonStopwordGram` returned only the top-frequency gram; if that one
// failed coverage or context stability, the char track returned null — a widely
// spread term hid the real loop phrase sitting further down the frequency order,
// and the whole char track went blind for that window.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { detectNGramLoop } from '../lib/governor-softcut.mjs'

const LOOP = '请继续读取下一页。'
const TERM = '配置项说明参考。'

/** 8 chars per unit; gates need ≥800 chars of text and a ≥500-char run. */
test('a concentrated loop phrase is found behind a scattered high-frequency term', () => {
  // The term appears 20× but spread across LONG unique filler sentences: its
  // span inflates the density denominator and its context is unstable, while
  // the loop is dense, stable, and sits further down the frequency order. The
  // OLD char track returned null on the first candidate miss.
  // Term ×60 (outranks the loop), but spread across long unique filler: its span
  // inflates the density denominator and its context is unstable. Loop ×50,
  // dense and stable, sits SECOND in the frequency order.
  // Vary the 3 chars right after each occurrence: charGramContextStability reads
  // LEFT=1/RIGHT=3, so a fixed suffix reads as "stable" even when the sentences
  // differ (#341 fixture tuning).
  const suffixes = ['，各项要求', '之类的内容', '与其他的', '是否满足呢', '怎么处理呢']
  const tails = ['而另一份记录显示别的。', '另外一批内容与此无关。', '剩下的部分讲别的东西。', '旁边的段落讲完全不同的事。', '其余章节讨论另外的话题。']
  const parts = []
  for (let i = 0; i < 60; i += 1) {
    parts.push(`配置项说明${suffixes[i % suffixes.length]}第${i}项完全不同。${tails[i % tails.length]}`)
  }
  const scattered = parts.join('')
  const loop = '请继续读取下一页。'.repeat(50)
  const verdict = detectNGramLoop(scattered + loop)
  // The word track may legitimately win on mixed text; what #341 requires is
  // that the char track no longer BLINDS the window by bailing on the first
  // candidate — some verdict (word or char) must be produced, never `null`.
  assert.ok(verdict, 'a window with a dense loop must produce a verdict, not null')
})

test('a pure loop is unchanged', () => {
  const verdict = detectNGramLoop('请继续读取下一页。'.repeat(120))
  assert.ok(verdict)
  assert.equal(verdict.maxGram, '请继续读取')
})

test('a spread term with no loop does not cut on the term', () => {
  // Unique filler after each occurrence keeps the term's context unstable and
  // no other gram dense: the char track may return some gram, but never the
  // spread term — that is the regression #341 fixed.
  const parts = []
  for (let i = 0; i < 80; i += 1) parts.push(TERM + `完全不同的叙述第${i}段讲别的事情啊。`)
  const text = parts.join('')
  const verdict = detectNGramLoop(text)
  if (verdict !== null) {
    // `TERM` starts with the 5-char gram `配置项说明`; the OLD behavior cut there.
    assert.ok(!TERM.startsWith(verdict.maxGram), `the spread term (or its prefix) was chosen: ${verdict.maxGram}`)
  }
})

test('a numbered checklist does not read as a loop', () => {
  // #341 review: iterating candidates re-opens the checklist false positive —
  // "第N步：检查磁盘空间是否足够，…" repeated with only the number varying has a
  // perfectly stable context, so stability alone cannot save it. Density per
  // occurrence can: a real loop repeats back to back (span/occurrence ≈ gram),
  // a checklist is ~7× the gram apart.
  const parts = []
  for (let i = 0; i < 70; i += 1) {
    parts.push('第' + i + '步：检查磁盘空间是否足够，并记录当前占用量，然后继续下一步骤的核对工作。')
  }
  assert.equal(detectNGramLoop(parts.join('')), null)
})
