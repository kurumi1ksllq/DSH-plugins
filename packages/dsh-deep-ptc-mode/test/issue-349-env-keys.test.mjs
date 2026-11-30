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

// #349 review: restore the saved values in `after` as well, so an assertion
// that throws does not leave the module-level CONFIG behind the test values.
const saved = new Map(ENV_NAMES.map((name) => [name, process.env[name]]))
after(() => {
  for (const [name, value] of saved) {
    if (value === undefined) delete process.env[name]
    else process.env[name] = value
  }
  resetConfigFromEnv()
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

  // `after` restores the previous environment.
})
