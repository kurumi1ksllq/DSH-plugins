// #344: the number-runaway detector measured `String(Number(token)).length`.
//
// Leading zeros collapsed (`0001` counted as one character), so the gap looked
// wider, the run ended early and the digit ratio was under-counted; and the
// `\d{1,4}` pattern never matched 5+ digit runs (epoch seconds, millisecond ids).
// Both made the detector blind without a single log line.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { detectNumberRunaway } from '../lib/governor-softcut.mjs'

/** Pad before the run so the text passes the minimum length; nothing follows it. */
function withRun(numbers, separator = ' ') {
  const run = numbers.join(separator)
  const padding = 'x '.repeat(500)
  return padding + run
}

test('a zero-padded counter is detected', () => {
  const numbers = Array.from({ length: 120 }, (_, index) => String(index).padStart(4, '0'))
  const verdict = detectNumberRunaway(withRun(numbers))
  assert.ok(verdict, 'a zero-padded runaway must be detected')
  assert.ok(verdict.chars >= 500)
})

test('five-plus digit counters are detected', () => {
  const numbers = Array.from({ length: 60 }, (_, index) => String(1_700_000_000 + index))
  const verdict = detectNumberRunaway(withRun(numbers))
  assert.ok(verdict, 'an epoch-scale runaway must be detected')
})

test('a short numeric list in prose is still not a runaway', () => {
  const text = 'The ports are 8080 8081 8082 in this order, then the server stops.'
  assert.equal(detectNumberRunaway(text), null)
})

test('words after the run still exempt it', () => {
  const numbers = Array.from({ length: 120 }, (_, index) => String(1_700_000_000 + index))
  const verdict = detectNumberRunaway(`${withRun(numbers)} and then I will stop.`)
  assert.equal(verdict, null, 'prose after the run means the model stopped')
})
