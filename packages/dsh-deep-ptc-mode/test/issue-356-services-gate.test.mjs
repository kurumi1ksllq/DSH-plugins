// #356: the two governor services must refuse while the mode is off.
//
// `denyToolCategory` / `rejectStep` answered `accepted: true` and logged — but
// with the mode off no hook consumes the denial, so the caller believed a block
// happened while nothing did. Same contract the soft-cut capability gate uses.

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { GOVERNOR_SETTINGS_DEFAULTS } from '../lib/governor-core.mjs'

const dirs = []
after(() => {
  for (const dir of dirs) {
    try { fs.rmSync(dir, { recursive: true, force: true }) } catch { /* held handle */ }
  }
})

function boot(mode) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-356-'))
  dirs.push(dir)
  fs.writeFileSync(path.join(dir, 'stall-governor.json'), JSON.stringify({ ...GOVERNOR_SETTINGS_DEFAULTS, mode }), 'utf8')
  process.env.DSH_STALL_GOVERNOR_SETTINGS_PATH = path.join(dir, 'stall-governor.json')
  let provided
  const ctx = {
    hooks: [],
    on(type, handler) { this.hooks.push({ type, handler }) },
    provide(name, value) { if (name === 'stallGovernor') provided = value },
    emit() {},
  }
  const run = () => import(`../lib/governor-apply.mjs?mode=${mode}&t=${Date.now()}`).then((m) => { m.apply(ctx, {}) })
  return { ctx, run, get: () => provided }
}

test('with mode off both services refuse instead of pretending', async () => {
  process.env.DSH_STALL_GOVERNOR_MODE = 'off'
  const { ctx, run, get } = boot('off')
  await run()
  const services = get()
  assert.ok(services, 'the service must still be provided')

  const denied = services.denyToolCategory('s1', 'read', { evidenceSeq: 1, ttlSteps: 2 })
  assert.equal(denied.accepted, false, 'off must not accept a denial it cannot enforce')
  assert.match(denied.reason, /governor-disabled/)

  const rejected = services.rejectStep('s1', { evidenceSeq: 2 })
  assert.equal(rejected.accepted, false, 'off must not accept a reject it cannot enforce')
  assert.match(rejected.reason, /governor-disabled/)
})

test('with a real mode the services still accept', async () => {
  process.env.DSH_STALL_GOVERNOR_MODE = 'g1g2'
  const { ctx, run, get } = boot('g1g2')
  await run()
  const services = get()

  const denied = services.denyToolCategory('s2', 'read', { evidenceSeq: 1, ttlSteps: 2 })
  assert.equal(denied.accepted, true, `enforcing mode must accept: ${JSON.stringify(denied)}`)
  const rejected = services.rejectStep('s2', { evidenceSeq: 2 })
  assert.equal(rejected.accepted, true)
})

after(() => {
  delete process.env.DSH_STALL_GOVERNOR_MODE
  delete process.env.DSH_STALL_GOVERNOR_SETTINGS_PATH
})
