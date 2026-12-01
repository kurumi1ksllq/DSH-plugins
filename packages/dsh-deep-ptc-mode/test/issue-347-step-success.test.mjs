// #347: "step had a successful tool result" must not be overwritten by a later
// failure in the same step.
//
// A parallel batch appends one `tool/result` per call with the same `step`, so
// the last result decided the step: read-ok followed by read-missing counted as
// zero output, and four such steps tripped G1-A.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { createSessionState, evaluateG1, noteEvent } from '../lib/governor-core.mjs'

// Failures arrive on the result MESSAGE (`failureSignature(msg)`), not on the
// event's top-level data.
const result = (step, failed = false) => ({ type: 'tool/result', data: { step, message: { isError: failed } } })

test('a success earlier in the step is kept', () => {
  const state = createSessionState()
  noteEvent(state, { type: 'turn/start', data: { turn: 1 } })
  noteEvent(state, result(1))
  noteEvent(state, result(1, true))
  assert.equal(state.stepHadSuccess.get(1), true, 'the step did have a success')
})

test('a step with only failures is still a failure', () => {
  const state = createSessionState()
  noteEvent(state, { type: 'turn/start', data: { turn: 1 } })
  noteEvent(state, result(1, true))
  assert.equal(state.stepHadSuccess.get(1), false)
})

test('a failure first, then a success, also counts as a success', () => {
  const state = createSessionState()
  noteEvent(state, { type: 'turn/start', data: { turn: 1 } })
  noteEvent(state, result(1, true))
  noteEvent(state, result(1))
  assert.equal(state.stepHadSuccess.get(1), true)
})

test('end to end: a mixed step no longer counts as zero output', () => {
  // The harm chain from the issue: read-ok + read-missing in one step used to be
  // settled as "no successful tool", and four such steps tripped G1-A.
  const state = createSessionState()
  noteEvent(state, { type: 'turn/start', data: { turn: 1 } })
  for (let step = 1; step <= 4; step += 1) {
    noteEvent(state, result(step))
    noteEvent(state, result(step, true))
      noteEvent(state, { type: 'step/start', data: { turn: 1, step: step + 1 } })
  }
  const verdict = evaluateG1(state)
  assert.equal(verdict.hit, false, `four mixed steps must not read as a stall: ${JSON.stringify(verdict)}`)
})
