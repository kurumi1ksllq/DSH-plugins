// #352: per-turn bookkeeping must not survive a turn boundary.
//
// `stepHadSuccess` is keyed by the step number *inside the turn*, so a step
// never settled at the end of turn N left its entry behind; the same bare
// number at the start of turn N+1 then read that stale result as "this step had
// a success", and a zero-output step was not counted at all.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { createSessionState, noteEvent } from '../lib/governor-core.mjs'

const result = (step, error = null) => ({ type: 'tool/result', data: { step, error } })

test('a turn boundary clears the per-step success ledger', () => {
  const state = createSessionState()

  // Turn 1, step 1 succeeded, and the turn ended without a further step/start.
  noteEvent(state, { type: 'turn/start', data: { turn: 1 } })
  noteEvent(state, result(1))
  assert.equal(state.stepHadSuccess.size, 1, 'the first turn must record its step')

  noteEvent(state, { type: 'turn/start', data: { turn: 2 } })
  assert.equal(state.stepHadSuccess.size, 0, 'stale success must not survive the boundary')
})
