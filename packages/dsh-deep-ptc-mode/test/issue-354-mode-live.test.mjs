// #354: the governor hooks must be registered even when the persisted mode is
// "off", so switching the mode in the panel takes effect immediately.
//
// Before, the whole hook block was skipped at assembly time when the persisted
// file said `off`. Changing the mode in the panel only updated `CONFIG.mode`:
// the panel showed "saved" while no governor code ran at all, until a restart.

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { GOVERNOR_SETTINGS_DEFAULTS } from '../lib/governor-core.mjs'

const hooks = []
const session = { id: 's-354' }

function makeCtx() {
  return {
    hooks,
    on(type, handler) { hooks.push({ type, handler }) },
    provide() {},
  }
}

function writeSettings(mode) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-354-'))
  fs.writeFileSync(path.join(dir, 'stall-governor.json'), JSON.stringify({ ...GOVERNOR_SETTINGS_DEFAULTS, mode }), 'utf8')
  return dir
}

const dirs = []
after(() => {
  for (const dir of dirs) {
    try { fs.rmSync(dir, { recursive: true, force: true }) } catch { /* held handle */ }
  }
})

test('hooks are registered even when the persisted mode is off', async () => {
  const dir = writeSettings('off')
  process.env.DSH_STALL_GOVERNOR_SETTINGS_PATH = path.join(dir, 'stall-governor.json')
  dirs.push(dir)
  hooks.length = 0
  const { apply } = await import(`../lib/governor-apply.mjs?v=${Date.now()}`)
  try {
    apply(makeCtx(), {})

    assert.ok(hooks.some((hook) => hook.type === 'agent/pre-step'), 'pre-step must be registered')
    assert.ok(hooks.some((hook) => hook.type === 'tools/pre-execute'), 'pre-execute must be registered')
    assert.ok(hooks.some((hook) => hook.type === 'agent/soft-cut-suppressed'), 'soft-cut-suppressed must be registered')

    // Mode off: the hook runs but must not enforce.
    const preStep = hooks.find((hook) => hook.type === 'agent/pre-step').handler
    const verdict = await preStep({ agent: { session }, turn: 1, step: 1 }, async () => undefined)
    assert.notEqual(verdict?.kind, 'reject', 'off must not block')
  } finally {
    delete process.env.DSH_STALL_GOVERNOR_SETTINGS_PATH
  }
})
