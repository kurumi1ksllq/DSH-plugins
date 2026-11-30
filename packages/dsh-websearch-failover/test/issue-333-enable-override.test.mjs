// #333: the panel's "enable" switch must really turn on a config-disabled row.
//
// `providers.json` may carry `enabled: false` (the example file ships two such
// rows, and the README promises the panel can re-enable them). `setEnabled(true)`
// only deleted the runtime disable flag, so the snapshot went back to `false` on
// the next read and the engine never saw the provider: the switch looked broken.

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { loadConfig } from '../lib/core.mjs'
import { applyRuntime, setEnabled } from '../lib/runtime.mjs'

const scratch = []
after(() => {
  for (const dir of scratch) {
    try { rmSync(dir, { recursive: true, force: true }) } catch { /* held handle */ }
  }
})

const PROVIDERS = [
  { id: 'on-by-default', kind: 'tavily', apiKey: 'k' },
  { id: 'off-in-config', kind: 'tavily', apiKey: 'k', enabled: false },
]

test('a forced-on provider is scheduled despite enabled:false in the config', () => {
  assert.deepEqual(applyRuntime(PROVIDERS, {}).map((p) => p.id), ['on-by-default'], 'baseline: the row is off')
  const forced = setEnabled({}, 'off-in-config', true, { configEnabled: false })
  assert.deepEqual(
    applyRuntime(PROVIDERS, forced).map((p) => p.id),
    ['on-by-default', 'off-in-config'],
    'the panel switch must outrank the config row',
  )
})

test('turning it off again removes it', () => {
  const forced = setEnabled({}, 'off-in-config', true, { configEnabled: false })
  const off = setEnabled(forced, 'off-in-config', false)
  assert.deepEqual(applyRuntime(PROVIDERS, off).map((p) => p.id), ['on-by-default'])
})

test('loadConfig keeps a disabled row so the panel/runtime can act on it', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wsf-333-'))
  scratch.push(dir)
  const configPath = join(dir, 'providers.json')
  writeFileSync(configPath, JSON.stringify({ defaults: { limit: 2 }, providers: PROVIDERS }), 'utf8')
  const config = loadConfig(configPath)
  assert.deepEqual(config.providers.map((p) => p.id), ['on-by-default', 'off-in-config'])
})
test('enabling an already-enabled row leaves no persistent override', () => {
  const state = setEnabled({}, 'on-by-default', true, { configEnabled: true })
  assert.deepEqual(state.enabled, {}, 'nothing to force on')
  assert.deepEqual(state.disabled, {})
})
