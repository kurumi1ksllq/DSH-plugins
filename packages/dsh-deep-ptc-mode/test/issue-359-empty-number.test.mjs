// #359: an emptied number box means "not provided", not "the minimum".
//
// The settings panel submits `''` for a cleared field, and `Number('')` is 0 — a
// finite number, so it clamped to the schema MINIMUM (the most aggressive end)
// instead of the shipped default. A quoted `"false"` in YAML read as ON.

import { test } from 'node:test'

import assert from 'node:assert/strict'

import { DEFAULT_SETTINGS, applyRuntimeSettings } from '../lib/governor-settings.mjs'

test('a cleared numeric field falls back to the default, not the minimum', () => {
  const applied = applyRuntimeSettings({ minReasoningChars: '', maxPoints: '   ' })
  assert.equal(applied.minReasoningChars, DEFAULT_SETTINGS.minReasoningChars)
  assert.equal(applied.maxPoints, DEFAULT_SETTINGS.maxPoints)
})

test('a real number is still applied', () => {
  const applied = applyRuntimeSettings({ minReasoningChars: 120 })
  assert.equal(applied.minReasoningChars, 120)
})

test('a non-boolean flag is not silently treated as on', () => {
  const off = applyRuntimeSettings({ enableOverLongCoT: false })
  assert.equal(off.enableOverLongCoT, false, 'an explicit false must stay false')
  const quoted = applyRuntimeSettings({ enableOverLongCoT: 'false' })
  assert.equal(quoted.enableOverLongCoT, DEFAULT_SETTINGS.enableOverLongCoT, 'a quoted string is not a decision')
  const zero = applyRuntimeSettings({ enableChurn: 0 })
  assert.equal(zero.enableChurn, DEFAULT_SETTINGS.enableChurn, '0 is not a decision either')
})
