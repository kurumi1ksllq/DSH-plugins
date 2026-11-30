// #349: every env a key reads from must be registered as "env-owned".
//
// `resetConfigFromEnv()` applies `DSH_STALL_GOVERNOR_G1A_WINDOW` and
// `DSH_STALL_GOVERNOR_G1A_REASONING`, but neither was listed in ENV_BY_KEY, so
// `applySettings()` let a persisted stall-governor.json overwrite them: an env
// that was supposed to pin the window/reasoning thresholds silently lost to the
// old file.

import { test, after } from 'node:test'
import assert from 'node:assert/strict'

import { CONFIG, ENV_BY_KEY, applySettings, envOwnedKeys, resetConfigFromEnv } from '../lib/governor-core.mjs'

const ENV_NAMES = ['DSH_STALL_GOVERNOR_G1A_WINDOW', 'DSH_STALL_GOVERNOR_G1A_REASONING']

after(() => {
  for (const name of ENV_NAMES) delete process.env[name]
})

test('the two env-backed keys are registered and win over persisted settings', () => {
  process.env.DSH_STALL_GOVERNOR_G1A_WINDOW = '4'
  process.env.DSH_STALL_GOVERNOR_G1A_REASONING = '999'
  resetConfigFromEnv()

  assert.equal(ENV_BY_KEY.g1aWindowSize, 'DSH_STALL_GOVERNOR_G1A_WINDOW')
  assert.equal(ENV_BY_KEY.g1aReasoningMin, 'DSH_STALL_GOVERNOR_G1A_REASONING')
  assert.ok(envOwnedKeys.has('g1aWindowSize'), 'the env-read key must be env-owned')
  assert.ok(envOwnedKeys.has('g1aReasoningMin'))

  assert.equal(CONFIG.g1aWindowSize, 4)
  assert.equal(CONFIG.g1aReasoningMin, 999)

  // A persisted file would clobber both without the registration.
  applySettings({ g1aWindowSize: 20, g1aReasoningMin: 0 })
  assert.equal(CONFIG.g1aWindowSize, 4, 'env must outrank the persisted file')
  assert.equal(CONFIG.g1aReasoningMin, 999)

  delete process.env.DSH_STALL_GOVERNOR_G1A_WINDOW
  delete process.env.DSH_STALL_GOVERNOR_G1A_REASONING
  resetConfigFromEnv()
})
