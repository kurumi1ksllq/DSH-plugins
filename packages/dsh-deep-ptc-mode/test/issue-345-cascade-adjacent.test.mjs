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
  const text = FILLER + '因此结论已经清楚，and now 开始修改这个文件并补上缺失的分支处理逻辑。'
  assert.equal(wantsSoftCut(text, 40), false, 'a fronted conjunction is a continuation, not a cut')
})

test('a plain transition with no cascade still cuts', () => {
  const text = FILLER + '现在开始修改这个文件并补上缺失的分支处理逻辑，然后重新跑一遍测试确认没有回归问题。'
  assert.equal(wantsSoftCut(text, 40), true)
})
