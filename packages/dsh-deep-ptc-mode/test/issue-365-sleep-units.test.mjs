// #365: GNU coreutils accepts concatenated durations (`sleep 1h30m`).
//
// `sleepSeconds` only matched a single `<number><unit>` token, so `1h30m` was
// dropped and the total stayed 0 — the reachability guard saw "no foreground
// pause" and allowed a 90-minute wait, in every nesting form.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { shellPauseSeconds } from '../lib/sleep-lint.mjs'

test('a concatenated duration is summed like the spaced form', () => {
  assert.equal(shellPauseSeconds('sleep 1h30m'), 5400)
  assert.equal(shellPauseSeconds('sleep 1m30s'), 90)
  assert.equal(shellPauseSeconds('sleep 0h30m'), 1800)
  // Same meaning as the spaced form the parser always understood.
  assert.equal(shellPauseSeconds('sleep 1h 30m'), shellPauseSeconds('sleep 1h30m'))
})

test('concatenated durations are seen through the usual wrappers', () => {
  assert.equal(shellPauseSeconds('bash -c "sleep 1h30m"'), 5400)
  assert.equal(shellPauseSeconds('timeout 7200 sleep 1h30m'), 5400)
  assert.equal(shellPauseSeconds('echo start; sleep 1h30m'), 5400)
})

test('ordinary forms are unchanged', () => {
  assert.equal(shellPauseSeconds('sleep 60'), 60)
  assert.equal(shellPauseSeconds('sleep 1m 30s'), 90)
  assert.equal(shellPauseSeconds('sleep infinity'), Infinity)
  assert.equal(shellPauseSeconds('sleep 1x'), 0, 'an unknown unit is not a pause')
})
