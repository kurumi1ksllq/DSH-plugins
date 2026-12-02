// tools: plan_task / run_plan / plan_status, exercised through a mock harness.
//
// Only public behaviour: what each tool is named, what it returns, what it
// writes to the plan file, and what it refuses. The workflow engine, the jobs
// registry and the working directory are stubbed -- the tools' job is to wire
// the plan file to the engine, not to run real subagents.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { registerTaskGraphTools } from '../lib/tools.mjs'
import { readPlan } from '../lib/plan-store.mjs'
import { STATUS } from '../lib/graph.mjs'

// --- mock harness --------------------------------------------------------

/** A ctx stub that records registered tools and answers the injected services. */
function fakeContext(services = {}) {
  const tools = new Map()
  const effects = []
  return {
    tools: {
      register(definition) {
        tools.set(definition.name, definition)
        return () => tools.delete(definition.name)
      },
    },
    effect(factory) {
      effects.push(factory())
    },
    get(name) {
      return services[name]
    },
    registered: tools,
    disposeAll() {
      for (const dispose of effects) dispose?.()
    },
  }
}

/** A workflow engine that returns queued results, one per start() call. */
function fakeEngine(results) {
  let i = 0
  return {
    start() {
      const value = results[Math.min(i, results.length - 1)]
      i += 1
      return {
        result: Promise.resolve(value),
        dispose: async () => {},
        cancel: () => {},
      }
    },
  }
}

/** A jobs registry that invokes the producer's run() and captures its hooks. */
function fakeJobs() {
  const started = []
  return {
    started,
    start(spec) {
      const job = { id: 'job-1', append: () => {}, updateProgress: () => {} }
      const hooks = spec.run(job)
      started.push({ spec, hooks })
      return 'job-1'
    },
  }
}

function fakeWorkdir(ws) {
  return { get: () => ws }
}

/** A calling agent's exec context. */
function exec(ws) {
  return { agent: { id: 'agent-1', session: {} }, signal: undefined, callId: 'c1', rootCallId: 'c1' }
}

function workspace() {
  return mkdtempSync(join(tmpdir(), 'dsh-task-graph-tools-'))
}

const VALID_PLAN = {
  units: [
    { id: 'a', title: 'A', prompt: '这是单元 a 的自包含指令,足够长以通过长度阈值校验。', deps: [], acceptance: 'a 完成' },
    { id: 'b', title: 'B', prompt: '这是单元 b 的自包含指令,依赖 a 的结果,同样足够长。', deps: ['a'], acceptance: 'b 完成' },
  ],
  waves: [['a'], ['b']],
}

const INVALID_PLAN = {
  units: [{ id: 'a', prompt: '短', acceptance: '' }],
  waves: [[]],
}

// --- registration --------------------------------------------------------

test('registerTaskGraphTools registers all three tools on the host plane', () => {
  const ctx = fakeContext({})
  registerTaskGraphTools(ctx)
  assert.deepEqual([...ctx.registered.keys()].sort(), ['plan_status', 'plan_task', 'run_plan'])
})

// --- plan_task -----------------------------------------------------------

test('plan_task writes a plan file and returns its identity', async () => {
  const ws = workspace()
  try {
    const engine = fakeEngine([{ stopReason: 'completed', value: VALID_PLAN, agentsStarted: 1 }])
    const ctx = fakeContext({ workflowEngine: engine, workingDirectory: fakeWorkdir(ws) })
    registerTaskGraphTools(ctx)
    const out = JSON.parse(await ctx.registered.get('plan_task').execute({ goal: 'do the audit' }, exec(ws)))
    assert.match(out.planId, /^plan-\d{8}-\d{6}$/)
    assert.equal(out.unitCount, 2)
    assert.equal(out.waveCount, 2)
    assert.equal(out.maxParallelism, 1)
    const plan = readPlan(ws, out.planId)
    assert.equal(plan.goal, 'do the audit')
    assert.equal(plan.units[0].status, STATUS.PLANNED)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test('plan_task retries with the error list and succeeds on the second split', async () => {
  const ws = workspace()
  try {
    const engine = fakeEngine([
      { stopReason: 'completed', value: INVALID_PLAN, agentsStarted: 1 },
      { stopReason: 'completed', value: VALID_PLAN, agentsStarted: 1 },
    ])
    const ctx = fakeContext({ workflowEngine: engine, workingDirectory: fakeWorkdir(ws) })
    registerTaskGraphTools(ctx)
    const out = JSON.parse(await ctx.registered.get('plan_task').execute({ goal: 'goal' }, exec(ws)))
    assert.equal(out.unitCount, 2)
    assert.equal(readPlan(ws, out.planId).units.length, 2)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test('plan_task throws after exhausting its retries', async () => {
  const ws = workspace()
  try {
    const engine = fakeEngine([
      { stopReason: 'completed', value: INVALID_PLAN, agentsStarted: 1 },
      { stopReason: 'completed', value: INVALID_PLAN, agentsStarted: 1 },
      { stopReason: 'completed', value: INVALID_PLAN, agentsStarted: 1 },
    ])
    const ctx = fakeContext({ workflowEngine: engine, workingDirectory: fakeWorkdir(ws) })
    registerTaskGraphTools(ctx)
    await assert.rejects(
      () => ctx.registered.get('plan_task').execute({ goal: 'goal' }, exec(ws)),
      /could not produce a valid plan/,
    )
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test('plan_task refuses a missing goal before the tool body runs', async () => {
  const ctx = fakeContext({})
  registerTaskGraphTools(ctx)
  await assert.rejects(
    () => ctx.registered.get('plan_task').execute({}, exec(workspace())),
    /goal is required|missing required property "goal"/,
  )
})

test('plan_task reports a missing workflow engine', async () => {
  const ws = workspace()
  try {
    const ctx = fakeContext({ workingDirectory: fakeWorkdir(ws) })
    registerTaskGraphTools(ctx)
    await assert.rejects(
      () => ctx.registered.get('plan_task').execute({ goal: 'g' }, exec(ws)),
      /workflowEngine/,
    )
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

// --- run_plan ------------------------------------------------------------

test('run_plan writes results back and returns runId + jobId', async () => {
  const ws = workspace()
  try {
    // first, create a plan file
    const engine0 = fakeEngine([{ stopReason: 'completed', value: VALID_PLAN, agentsStarted: 1 }])
    const ctx0 = fakeContext({ workflowEngine: engine0, workingDirectory: fakeWorkdir(ws) })
    registerTaskGraphTools(ctx0)
    const created = JSON.parse(await ctx0.registered.get('plan_task').execute({ goal: 'g' }, exec(ws)))
    const planId = created.planId

    const engine = fakeEngine([
      { stopReason: 'completed', value: { done: { a: 'result-a' }, failed: ['b'] }, agentsStarted: 2 },
    ])
    const jobs = fakeJobs()
    const ctx = fakeContext({ workflowEngine: engine, jobs, workingDirectory: fakeWorkdir(ws) })
    registerTaskGraphTools(ctx)
    const out = JSON.parse(await ctx.registered.get('run_plan').execute({ planId }, exec(ws)))
    assert.match(out.runId, /^run-/)
    assert.equal(out.jobId, 'job-1')
    // the job's done hook drives the write-back
    await jobs.started[0].hooks.done
    const plan = readPlan(ws, planId)
    assert.equal(plan.units[0].status, STATUS.DONE)
    assert.equal(plan.units[0].result, 'result-a')
    assert.equal(plan.units[1].status, STATUS.FAILED)
    assert.equal(plan.runs.length, 1)
    assert.equal(plan.runs[0].runId, out.runId)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test('run_plan marks every dispatched unit failed on a whole-run failure', async () => {
  const ws = workspace()
  try {
    const engine0 = fakeEngine([{ stopReason: 'completed', value: VALID_PLAN, agentsStarted: 1 }])
    const ctx0 = fakeContext({ workflowEngine: engine0, workingDirectory: fakeWorkdir(ws) })
    registerTaskGraphTools(ctx0)
    const created = JSON.parse(await ctx0.registered.get('plan_task').execute({ goal: 'g' }, exec(ws)))
    const planId = created.planId

    const engine = fakeEngine([{ stopReason: 'error', value: null, error: 'boom', agentsStarted: 0 }])
    const jobs = fakeJobs()
    const ctx = fakeContext({ workflowEngine: engine, jobs, workingDirectory: fakeWorkdir(ws) })
    registerTaskGraphTools(ctx)
    await ctx.registered.get('run_plan').execute({ planId }, exec(ws))
    await jobs.started[0].hooks.done
    const plan = readPlan(ws, planId)
    assert.equal(plan.units[0].status, STATUS.FAILED)
    assert.equal(plan.units[1].status, STATUS.FAILED)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test('run_plan refuses an unknown planId', async () => {
  const ws = workspace()
  try {
    const engine = fakeEngine([])
    const jobs = fakeJobs()
    const ctx = fakeContext({ workflowEngine: engine, jobs, workingDirectory: fakeWorkdir(ws) })
    registerTaskGraphTools(ctx)
    await assert.rejects(
      () => ctx.registered.get('run_plan').execute({ planId: 'nope' }, exec(ws)),
      /no plan file/,
    )
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test('run_plan reports a missing jobs registry', async () => {
  const ws = workspace()
  try {
    const engine0 = fakeEngine([{ stopReason: 'completed', value: VALID_PLAN, agentsStarted: 1 }])
    const ctx0 = fakeContext({ workflowEngine: engine0, workingDirectory: fakeWorkdir(ws) })
    registerTaskGraphTools(ctx0)
    const created = JSON.parse(await ctx0.registered.get('plan_task').execute({ goal: 'g' }, exec(ws)))

    const engine = fakeEngine([])
    const ctx = fakeContext({ workflowEngine: engine, workingDirectory: fakeWorkdir(ws) })
    registerTaskGraphTools(ctx)
    await assert.rejects(
      () => ctx.registered.get('run_plan').execute({ planId: created.planId }, exec(ws)),
      /jobs registry/,
    )
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

// --- plan_status ---------------------------------------------------------

test('plan_status reads the plan file and reports per-unit status', async () => {
  const ws = workspace()
  try {
    const engine0 = fakeEngine([{ stopReason: 'completed', value: VALID_PLAN, agentsStarted: 1 }])
    const ctx0 = fakeContext({ workflowEngine: engine0, workingDirectory: fakeWorkdir(ws) })
    registerTaskGraphTools(ctx0)
    const created = JSON.parse(await ctx0.registered.get('plan_task').execute({ goal: 'g' }, exec(ws)))
    const planId = created.planId

    // mark one unit done, one failed, then read status
    const plan = readPlan(ws, planId)
    plan.units[0].status = STATUS.DONE
    plan.units[0].result = 'x'
    plan.units[1].status = STATUS.FAILED
    plan.units[1].retries = 1
    const { writePlan } = await import('../lib/plan-store.mjs')
    writePlan(ws, plan)

    const ctx = fakeContext({ workingDirectory: fakeWorkdir(ws) })
    registerTaskGraphTools(ctx)
    const text = await ctx.registered.get('plan_status').execute({ planId }, exec(ws))
    assert.match(text, /plan-\d{8}-\d{6}/)
    assert.match(text, /a.*done/)
    assert.match(text, /b.*failed/)
    assert.match(text, /Failed: b/)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test('plan_status refuses an unknown planId', async () => {
  const ws = workspace()
  try {
    const ctx = fakeContext({ workingDirectory: fakeWorkdir(ws) })
    registerTaskGraphTools(ctx)
    await assert.rejects(
      () => ctx.registered.get('plan_status').execute({ planId: 'nope' }, exec(ws)),
      /no plan file/,
    )
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

// --- review fixes: maxUnits, planId safety, resume ------------------------

test('plan_task falls back to the default maxUnits on a non-numeric value', async () => {
  const ws = workspace()
  try {
    // A unit count above the default (12) must be rejected. Passing "abc"
    // (NaN) must NOT silently disable rule 6 -- it falls back to 12.
    const tooMany = {
      units: Array.from({ length: 13 }, (_, i) => ({
        id: 'u' + i, prompt: '这是单元 u' + i + ' 的自包含指令,足够长以通过校验。', deps: [], acceptance: 'acc',
      })),
      waves: [[...Array(13).keys()].map((i) => 'u' + i)],
    }
    const engine = fakeEngine([{ stopReason: 'completed', value: tooMany, agentsStarted: 1 }])
    const ctx = fakeContext({ workflowEngine: engine, workingDirectory: fakeWorkdir(ws) })
    registerTaskGraphTools(ctx)
    // maxUnits "abc" -> NaN -> falls back to 12 -> 13 units exceeds it
    await assert.rejects(
      () => ctx.registered.get('plan_task').execute({ goal: 'g', maxUnits: 'abc' }, exec(ws)),
      /could not produce a valid plan/,
    )
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test('run_plan rejects a path-traversal planId before touching the filesystem', async () => {
  const ws = workspace()
  try {
    const engine = fakeEngine([])
    const jobs = fakeJobs()
    const ctx = fakeContext({ workflowEngine: engine, jobs, workingDirectory: fakeWorkdir(ws) })
    registerTaskGraphTools(ctx)
    await assert.rejects(
      () => ctx.registered.get('run_plan').execute({ planId: '../../etc/passwd' }, exec(ws)),
      /planId is invalid/,
    )
    assert.equal(jobs.started.length, 0, 'no job may be started for a bad planId')
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test('plan_status rejects a path-traversal planId', async () => {
  const ws = workspace()
  try {
    const ctx = fakeContext({ workingDirectory: fakeWorkdir(ws) })
    registerTaskGraphTools(ctx)
    await assert.rejects(
      () => ctx.registered.get('plan_status').execute({ planId: '../x' }, exec(ws)),
      /planId is invalid/,
    )
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test('run_plan(resume:false) re-runs done units instead of reusing them', async () => {
  const ws = workspace()
  try {
    const engine0 = fakeEngine([{ stopReason: 'completed', value: VALID_PLAN, agentsStarted: 1 }])
    const ctx0 = fakeContext({ workflowEngine: engine0, workingDirectory: fakeWorkdir(ws) })
    registerTaskGraphTools(ctx0)
    const created = JSON.parse(await ctx0.registered.get('plan_task').execute({ goal: 'g' }, exec(ws)))
    const planId = created.planId

    // Pre-mark u1 as done with a stale result.
    const { readPlan, writePlan } = await import('../lib/plan-store.mjs')
    const plan = readPlan(ws, planId)
    plan.units[0].status = 'done'
    plan.units[0].result = 'stale'
    writePlan(ws, plan)

    // resume:false -> the driver does NOT seed done, so u1 is re-dispatched
    // and its result is overwritten by the new run.
    const engine = fakeEngine([{ stopReason: 'completed', value: { done: { a: 'fresh' }, failed: [] }, agentsStarted: 2 }])
    const jobs = fakeJobs()
    const ctx = fakeContext({ workflowEngine: engine, jobs, workingDirectory: fakeWorkdir(ws) })
    registerTaskGraphTools(ctx)
    await ctx.registered.get('run_plan').execute({ planId, resume: false }, exec(ws))
    await jobs.started[0].hooks.done
    const after = readPlan(ws, planId)
    assert.equal(after.units[0].result, 'fresh', 'resume:false must re-run done units, not reuse stale results')
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})
