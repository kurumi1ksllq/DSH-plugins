// #350: the turn step limit is inclusive — step N is allowed, N+1 is blocked.
//
// The check compared `stepInTurn + 1 >= max`. Step numbers are 1-based, so with
// `stepInTurn` counting finished steps, `+1` is the step about to run: the `>=`
// blocked the last allowed step, and a limit of 60 ran 59.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { CONFIG, evaluateG1 } from '../lib/governor-core.mjs'

function stateAt(stepInTurn) {
  // Everything else is far below its threshold, so only G1-C can fire.
  return {
    stepInTurn,
    consecutiveZero: 0,
    fingerprintSteps: new Map(),
    recentSteps: [],
    turnTargets: new Map(),
  }
}

test('the last allowed step still runs', () => {
  const max = CONFIG.g1cMaxStepsPerTurn
  const verdict = evaluateG1(stateAt(max - 1), max)
  assert.equal(verdict.hit, false, `step ${max} must be allowed, got ${JSON.stringify(verdict)}`)
})

test('the step after the limit is blocked', () => {
  const max = CONFIG.g1cMaxStepsPerTurn
  const verdict = evaluateG1(stateAt(max), max + 1)
  assert.equal(verdict.hit, true)
  assert.equal(verdict.rule, 'G1-C')
  assert.equal(verdict.detail.nextStep, max + 1)
})

test('a small configured limit is honoured exactly', () => {
  const original = CONFIG.g1cMaxStepsPerTurn
  try {
    CONFIG.g1cMaxStepsPerTurn = 10
    assert.equal(evaluateG1(stateAt(8), 9).hit, false, 'step 9 must run')
    assert.equal(evaluateG1(stateAt(9), 10).hit, false, 'step 10 must run')
    assert.equal(evaluateG1(stateAt(10), 11).hit, true, 'step 11 must be blocked')
  } finally {
    CONFIG.g1cMaxStepsPerTurn = original
  }
})

test('the verdict follows the step the caller names, not the event order', () => {
  // `stepInTurn` is written only by `step/start`; when that event arrives before
  // the pre-step hook the counter already equals the running step. The caller's
  // step must win, or the same turn is blocked one step early.
  const max = CONFIG.g1cMaxStepsPerTurn
  const startedFirst = stateAt(max) // step/start already advanced the counter
  assert.equal(evaluateG1(startedFirst, max).hit, false, 'step max is still allowed')
  assert.equal(evaluateG1(startedFirst, max + 1).hit, true, 'step max+1 is blocked')
})
