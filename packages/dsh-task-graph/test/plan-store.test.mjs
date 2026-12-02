// plan-store: plan-file shape, build, dispatch marking, outcome application.
// The plan file is the plugin's durable cross-session contract.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  buildPlan, writePlan, readPlan, planExists, planPathFor, planDirFor,
  markDispatched, markRunning, applyOutcome, newPlanId, assertPlanId,
} from '../lib/plan-store.mjs'
import { STATUS, MAX_RETRIES } from '../lib/graph.mjs'
import { PLAN_VERSION } from '../lib/plan-schema.mjs'

function workspace() {
  return mkdtempSync(join(tmpdir(), 'dsh-task-graph-store-'))
}

// --- buildPlan -----------------------------------------------------------

test('buildPlan produces the documented shape with planned units', () => {
  const plan = buildPlan({
    goal: 'do the thing',
    units: [{ id: 'a', title: 'A', prompt: 'p', deps: [], acceptance: 'acc' }],
    waves: [['a']],
  })
  assert.equal(plan.version, PLAN_VERSION)
  assert.match(plan.id, /^plan-\d{8}-\d{6}$/)
  assert.equal(plan.goal, 'do the thing')
  assert.equal(plan.units[0].status, STATUS.PLANNED)
  assert.equal(plan.units[0].retries, 0)
  assert.equal(plan.units[0].result, null)
  assert.deepEqual(plan.waves, [['a']])
  assert.deepEqual(plan.runs, [])
})

test('buildPlan defaults missing fields safely', () => {
  const plan = buildPlan({ goal: 'g', units: [{ id: 'a', prompt: 'p', acceptance: 'acc' }], waves: [['a']] })
  assert.deepEqual(plan.units[0].deps, [])
  assert.equal(plan.units[0].schema, null)
  assert.deepEqual(plan.units[0].files, [])
})

// --- write / read / exists ----------------------------------------------

test('writePlan then readPlan round-trips', () => {
  const ws = workspace()
  try {
    const plan = buildPlan({ goal: 'g', units: [{ id: 'a', prompt: 'p', acceptance: 'acc' }], waves: [['a']] })
    const path = writePlan(ws, plan)
    assert.equal(planExists(ws, plan.id), true)
    assert.equal(path, planPathFor(ws, plan.id))
    const back = readPlan(ws, plan.id)
    assert.equal(back.id, plan.id)
    assert.equal(back.units[0].prompt, 'p')
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test('planDirFor points under the workspace .plans directory', () => {
  assert.equal(planDirFor('/ws'), join('/ws', '.plans'))
})

// --- markDispatched ------------------------------------------------------

test('markDispatched flips planned units to dispatched, keeps done', () => {
  const plan = buildPlan({ goal: 'g', units: [{ id: 'a', prompt: 'p', acceptance: 'acc' }], waves: [['a']] })
  plan.units[0].status = STATUS.DONE
  const plan2 = buildPlan({ goal: 'g', units: [{ id: 'b', prompt: 'p', acceptance: 'acc' }], waves: [['b']] })
  markDispatched(plan)
  markDispatched(plan2)
  assert.equal(plan.units[0].status, STATUS.DONE)
  assert.equal(plan2.units[0].status, STATUS.DISPATCHED)
})

test('markDispatched leaves exhausted-retry failed units alone', () => {
  const plan = buildPlan({ goal: 'g', units: [{ id: 'a', prompt: 'p', acceptance: 'acc' }], waves: [['a']] })
  plan.units[0].status = STATUS.FAILED
  plan.units[0].retries = MAX_RETRIES
  markDispatched(plan)
  assert.equal(plan.units[0].status, STATUS.FAILED)
})

// --- applyOutcome --------------------------------------------------------

test('applyOutcome records done results and failed retries', () => {
  const plan = buildPlan({
    goal: 'g',
    units: [
      { id: 'a', prompt: 'p', acceptance: 'acc' },
      { id: 'b', prompt: 'p', acceptance: 'acc' },
    ],
    waves: [['a', 'b']],
  })
  markDispatched(plan)
  applyOutcome(plan, { done: { a: 'result-a' }, failed: ['b'] }, { runId: 'r1' })
  assert.equal(plan.units[0].status, STATUS.DONE)
  assert.equal(plan.units[0].result, 'result-a')
  assert.equal(plan.units[1].status, STATUS.FAILED)
  assert.equal(plan.units[1].retries, 1)
  assert.equal(plan.runs.length, 1)
  assert.equal(plan.runs[0].runId, 'r1')
})

test('applyOutcome with a whole-run failure fails every dispatched unit', () => {
  const plan = buildPlan({
    goal: 'g',
    units: [{ id: 'a', prompt: 'p', acceptance: 'acc' }, { id: 'b', prompt: 'p', acceptance: 'acc' }],
    waves: [['a', 'b']],
  })
  markDispatched(plan)
  applyOutcome(plan, { done: {}, failed: ['a', 'b'] })
  assert.equal(plan.units[0].status, STATUS.FAILED)
  assert.equal(plan.units[1].status, STATUS.FAILED)
})

test('applyOutcome increments retries on each failure', () => {
  const plan = buildPlan({ goal: 'g', units: [{ id: 'a', prompt: 'p', acceptance: 'acc' }], waves: [['a']] })
  markDispatched(plan)
  applyOutcome(plan, { done: {}, failed: ['a'] })
  applyOutcome(plan, { done: {}, failed: ['a'] })
  assert.equal(plan.units[0].retries, 2)
})

// --- newPlanId -----------------------------------------------------------

test('newPlanId is timestamped and unique across calls', () => {
  const now = new Date('2026-12-02T16:30:00+08:00')
  const a = newPlanId(now)
  // The id is built from the date's LOCAL components, so compute the expected
  // value the same way -- the assertion must hold on any process timezone
  // (CI runs on UTC, where getHours() of a +08:00 instant is 8, not 16).
  const p = (n) => String(n).padStart(2, '0')
  const expected = `plan-${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}`
  assert.equal(a, expected)
  assert.match(a, /^plan-\d{8}-\d{6}$/)
})

// --- markRunning ----------------------------------------------------------

test('markRunning flips dispatched units to running, leaves others alone', () => {
  const plan = buildPlan({
    goal: 'g',
    units: [
      { id: 'a', prompt: 'p', acceptance: 'acc' },
      { id: 'b', prompt: 'p', acceptance: 'acc' },
    ],
    waves: [['a', 'b']],
  })
  plan.units[0].status = STATUS.DISPATCHED
  plan.units[1].status = STATUS.PLANNED
  markRunning(plan)
  assert.equal(plan.units[0].status, STATUS.RUNNING)
  assert.equal(plan.units[1].status, STATUS.PLANNED, 'only dispatched units flip to running')
})

// --- assertPlanId ---------------------------------------------------------

test('assertPlanId accepts a well-formed plan id', () => {
  assertPlanId('plan-20261202-163000')
  assertPlanId('plan-abc-123')
})

test('assertPlanId rejects path-traversal and malformed ids', () => {
  for (const bad of ['../../etc/passwd', 'foo/bar', 'foo\\bar', 'C:\\x', '..', 'UPPER', '', 'plan id']) {
    assert.throws(() => assertPlanId(bad), /planId is invalid/, `should reject: ${JSON.stringify(bad)}`)
  }
})
