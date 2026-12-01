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
  const stamp = Date.now()
  const run = () => import(`../lib/governor-apply.mjs?mode=${mode}&t=${stamp}`).then((m) => { m.apply(ctx, {}) })
  return { ctx, run, get: () => provided, stamp }
}

test('with mode off both services refuse instead of pretending', async () => {
  process.env.DSH_STALL_GOVERNOR_MODE = 'off'
  const { ctx, run, get, stamp } = boot('off')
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
  const { ctx, run, get, stamp } = boot('g1g2')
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

test('a denial accepted under g1g2 stops enforcing after the mode goes off', async () => {
  const { ctx, run, get, stamp } = boot('g1g2')
  await run()
  const services = get()
  services.denyToolCategory('s3', 'read', { evidenceSeq: 1, ttlSteps: 10 })

  // The user switches off at runtime: the route writes CONFIG via applySettings.
  // (This test's module instance is cache-busted; its own applySettings is the
  // one that reaches the CONFIG its hooks read.)
  // Use the EXACT module instance the hooks came from (same URL → same module
  // registry entry → the CONFIG its pre-execute hook reads).
  const applyMod = await import(`../lib/governor-apply.mjs?mode=g1g2&t=${stamp}`)
  // That instance seeded envOwnedKeys with `mode` (it was imported while
  // DSH_STALL_GOVERNOR_MODE='g1g2'), so applySettings would ignore the write.
  // A production restart does the same job: re-seed from the (now pin-free) env.
  delete process.env.DSH_STALL_GOVERNOR_MODE
  applyMod.resetConfigFromEnv()
  applyMod.applySettings({ mode: 'off' })

  // The always-registered pre-execute hook must NOT deny read anymore.
  const preExecute = ctx.hooks.find((hook) => hook.type === 'tools/pre-execute').handler
  const verdict = await preExecute({ agent: { session: { id: 's3' } }, name: 'read', arguments: '{}' }, async () => undefined)
  assert.notEqual(verdict?.kind, 'deny', 'off must stop enforcing an accepted denial')

  applyMod.applySettings({ mode: 'g1g2' })
})
