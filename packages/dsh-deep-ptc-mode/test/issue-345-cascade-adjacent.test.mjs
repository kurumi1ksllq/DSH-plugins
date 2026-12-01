// #345: a cascading conjunction only suppresses the cut when it FRONTS the
// transition. Scanning the whole tail meant an unrelated "…, and now …" earlier
// in the window silenced a genuine Chinese transition at the end of it.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { wantsSoftCut } from '../lib/governor-softcut.mjs'

const FILLER = '这里先记录一下当前的观察结果，内容足够长以填满尾窗的前半部分。'

test('a far-away cascade phrase does not silence a later Chinese transition', () => {
  // NOTE the space before "and": the conjunction pattern needs a separator.
  const text = FILLER + ' and now the first part is settled. ' + FILLER + '现在开始修改这个文件并补上缺失的分支处理逻辑。'
  assert.equal(wantsSoftCut(text, 40), true, 'the trailing Chinese transition must still cut')
})

test('a conjunction that fronts the transition still suppresses the cut', () => {
  // #345 review F1: the conjunction must not sit between the sentence stop and
  // the CJK trigger — otherwise no transition matches at all and this test never
  // reaches the rule it claims to cover.
  const text = FILLER + '因此结论清楚了，and now。现在开始修改这个文件并补上缺失的分支处理逻辑。'
  assert.equal(wantsSoftCut(text, 40), false, 'a fronted conjunction is a continuation, not a cut')
})

test('the same shape with a dunhao separator also suppresses the cut', () => {
  const text = FILLER + '结论清楚了、and now。现在开始修改这个文件并补上缺失的分支处理逻辑。'
  assert.equal(wantsSoftCut(text, 40), false, 'CJK separators must behave the same')
})

test('English cascades keep their exemption', () => {
  // #345 review F2: the English transition pattern eats "next/let me" into its
  // own match, so the anchor has to start after the separator or the exemption
  // never fires and soft-cut gets silently more aggressive.
  for (const english of [
    "so next let's start implementing the module and wiring it up completely.",
    'and now i will start implementing the module and wiring it up completely.',
    'but then i will run the full suite and check every failure carefully here.',
    'so let me start implementing the module and wiring it up completely.',
  ]) {
    assert.equal(wantsSoftCut(FILLER + ' ' + english, 40), false, `cascade lost: ${english}`)
  }
})

test('a plain transition with no cascade still cuts', () => {
  const text = FILLER + '现在开始修改这个文件并补上缺失的分支处理逻辑，然后重新跑一遍测试确认没有回归问题。'
  assert.equal(wantsSoftCut(text, 40), true)
})
