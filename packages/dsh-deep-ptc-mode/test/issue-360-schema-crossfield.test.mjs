// #360: two individually-valid settings could switch the repeat detector off.
//
// `findRepeatingTail` returns immediately when the scan window is shorter than
// two probes. `repeatWindowChars` (min 1000) and `repeatProbeChars` (max 2000)
// allowed exactly that combination — it saved without a warning, and the
// byte-level repeat/loop detector then never fired again while the n-gram path
// kept working, so the panel looked healthy.

import { test, after } from 'node:test'
import assert from 'node:assert/strict'

import {
  DEFAULT_SETTINGS,
  REPEAT_PROBE_CHARS,
  REPEAT_WINDOW_CHARS,
  applyRuntimeSettings,
} from '../lib/governor-settings.mjs'

after(() => {
  // These settings live in module state; restore the defaults for other files.
  applyRuntimeSettings({ ...DEFAULT_SETTINGS })
})

test('a probe longer than half the window is pulled down', () => {
  const applied = applyRuntimeSettings({ repeatWindowChars: 1000, repeatProbeChars: 2000 })
  assert.equal(applied.repeatWindowChars, 1000, 'the window keeps the value the user chose')
  assert.equal(applied.repeatProbeChars, 500, 'the probe is clamped to half the window')
  assert.ok(REPEAT_WINDOW_CHARS >= 2 * REPEAT_PROBE_CHARS, 'the detector precondition must hold')
})

test('a compatible pair is left alone', () => {
  const applied = applyRuntimeSettings({ repeatWindowChars: 16000, repeatProbeChars: 2000 })
  assert.equal(applied.repeatWindowChars, 16000)
  assert.equal(applied.repeatProbeChars, 2000)
})

test('the exact half-window boundary is kept', () => {
  // `window=1000, probe=500` is the largest probe the detector can use: the
  // precondition is a strict `<`, so equality still works.
  const applied = applyRuntimeSettings({ repeatWindowChars: 1000, repeatProbeChars: 500 })
  assert.equal(applied.repeatProbeChars, 500)
  assert.ok(REPEAT_WINDOW_CHARS >= 2 * REPEAT_PROBE_CHARS)
})
