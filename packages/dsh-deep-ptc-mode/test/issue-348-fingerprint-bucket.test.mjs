// #348: the semantic-fingerprint bucket key was the FIRST 3-word shingle, so
// reasonings that only shared an opener ("i will now …") collapsed into one
// bucket without the Jaccard gate ever running — 6 different steps counted as
// a G1-B repeat and a productive turn was soft-stopped.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { CONFIG, createSessionState, noteAssistantStep } from '../lib/governor-core.mjs'

const steps = (reasonings) => reasonings.map((reasoning, index) => ({ step: index + 1, hasText: false, reasoning, successfulTool: true, fileChange: false }))

test('six different reasonings sharing an opener do not read as a repeat', () => {
  const state = createSessionState()
  const texts = Array.from({ length: CONFIG.g1bFingerprintSteps }, (_, index) =>
    `i will now examine file number ${index} to see whether its contents differ from the previous one at all`)
  let sawG1B = false
  for (const info of steps(texts)) {
    const verdict = noteAssistantStep(state, info)
    if (verdict.g1b) sawG1B = true
  }
  assert.equal(sawG1B, false, 'semantically different steps must not count as a repeat')
})

test('six genuinely similar reasonings still trip G1-B', () => {
  const state = createSessionState()
  const repeated = 'i will now read the same file again because the previous attempt did not return anything useful for my analysis'
  let sawG1B = false
  for (const info of steps(Array.from({ length: CONFIG.g1bFingerprintSteps }, () => repeated))) {
    const verdict = noteAssistantStep(state, info)
    if (verdict.g1b) sawG1B = true
  }
  assert.equal(sawG1B, true, 'a real repeat must still be caught')
})
