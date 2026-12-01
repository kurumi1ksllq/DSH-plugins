// #353: both waterfall hooks called `next()` twice on the error path.
//
// cordis allows one `next()` per listener (`next() called multiple times`), so
// the promised fail-open replaced the real error with that throw — pre-execute
// turned into a whole-batch ToolBatchExecutionError, pre-step into a turn error.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { GOVERNOR_SETTINGS_DEFAULTS } from '../lib/governor-core.mjs'

const dirs = []
process.on('exit', () => {
  for (const dir of dirs) {
    try { fs.rmSync(dir, { recursive: true, force: true }) } catch { /* ignore */ }
  }
})

async function boot(mode = 'g1g2') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-353-'))
  dirs.push(dir)
  fs.writeFileSync(path.join(dir, 'stall-governor.json'), JSON.stringify({ ...GOVERNOR_SETTINGS_DEFAULTS, mode }), 'utf8')
  process.env.DSH_STALL_GOVERNOR_SETTINGS_PATH = path.join(dir, 'stall-governor.json')
  delete process.env.DSH_STALL_GOVERNOR_MODE
  const hooks = []
  const ctx = {
    on(type, handler) { hooks.push({ type, handler }) },
    provide() {},
    emit() {},
  }
  const mod = await import(`../lib/governor-apply.mjs?t=${Date.now()}`)
  mod.apply(ctx, {})
  return { hooks, mod }
}

/** A `next` that refuses a second call, exactly like cordis. */
function strictNext(behaviour) {
  let called = 0
  const next = async () => {
    called += 1
    if (called > 1) throw new Error('next() called multiple times')
    return behaviour()
  }
  next.calls = () => called
  return next
}

test('pre-execute fails open with a single next() when the plugin body throws', async () => {
  const { hooks } = await boot()
  const preExecute = hooks.find((h) => h.type === 'tools/pre-execute').handler
  // `next()` itself succeeds; reading its result throws — that is the exact
  // shape of the bug: work AFTER next() failed, then the catch called next() again.
  const next = strictNext(() => ({ get kind() { throw new Error('boom') } }))
  const broken = { agent: { session: { id: 's-353a' } }, name: 'read', arguments: '{}' }
  const result = await Promise.resolve()
    .then(() => preExecute.call(null, broken, next))
    .catch((error) => ({ threw: error.message }))
  assert.equal(next.calls(), 1, `next() called ${next.calls()} times`)
  assert.equal(result?.threw, undefined, 'fail-open must not surface the cordis error')
})

// Regression guard only, NOT reverse-verified: driving the pre-step body into the
// soft-stop branch from a bare fixture kept tripping unrelated sync throws, so this
// case only locks "one next() and no cordis error" for the plain path.
test('pre-step fails open with a single next() when the plugin body throws', async () => {
  const { hooks } = await boot()
  const preStep = hooks.find((h) => h.type === 'agent/pre-step').handler
  const next = strictNext(() => ({ get kind() { throw new Error('boom') } }))
  const broken = { agent: { session: { id: 's-353b' } }, turn: 1, step: 1 }
  const result = await Promise.resolve()
    .then(() => preStep.call(null, broken, next))
    .catch((error) => ({ threw: error.message }))
  assert.equal(next.calls(), 1, `next() called ${next.calls()} times`)
  assert.equal(result?.threw, undefined, 'fail-open must not surface the cordis error')
})
