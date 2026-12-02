// dsh-task-graph -- the three model-facing tools: plan_task, run_plan, plan_status.
//
// All three are registered on the HOST plane (the bundle's patch row), so the
// lead agent, every teammate, and every delegated child can use them. Host
// services are resolved lazily per call, so a composition without the workflow
// engine, the jobs registry, or a working directory still loads this bundle and
// reports which piece is missing instead of vanishing.
//
// The plan file is the durable contract: plan_task writes it, run_plan drives a
// workflow run and writes results back, plan_status reads it. No session-event
// type is invented (docs/plan-task-graph.md §3 contract 7).

import { resolveDefineTool } from './define-tool.mjs'
import { PLAN_SCHEMA, DEFAULT_MAX_UNITS } from './plan-schema.mjs'
import { validatePlan } from './validator.mjs'
import { buildDriverScript } from './driver-script.mjs'
import { buildPlannerPrompt, buildPlannerScript } from './planner.mjs'
import {
  buildPlan, readPlan, writePlan, planExists, markDispatched, markRunning,
  applyOutcome, assertPlanId,
} from './plan-store.mjs'
import { STATUS } from './graph.mjs'

/** Both tools answer with plain text; this is the shared output contract. */
const TEXT_OUTPUT = {
  schema: { type: 'string' },
  render: (_args, value) => [{ type: 'text', text: String(value) }],
}

/** Resolve the session workspace, falling back to the process cwd. */
function workspaceOf(ctx, exec) {
  const wd = ctx.get('workingDirectory')
  if (wd && typeof wd.get === 'function' && exec?.agent?.session) {
    try {
      return wd.get(exec.agent.session)
    } catch {
      // fall through to cwd
    }
  }
  return process.cwd()
}

/** Resolve the workflow engine, or throw an actionable error. */
function engineOf(ctx) {
  const engine = ctx.get('workflowEngine')
  if (engine === undefined || typeof engine.start !== 'function') {
    throw new Error('task-graph needs the workflowEngine service; this composition has none')
  }
  return engine
}

/**
 * Register the task-graph tools.
 * @param {import('@deepseek-ai/cordis').Context} ctx
 */
export function registerTaskGraphTools(ctx) {
  const defineTool = resolveDefineTool()

  // -- plan_task -----------------------------------------------------------
  ctx.effect(() => ctx.tools.register(defineTool({
    name: 'plan_task',
    description: 'Split a goal into a parallel task graph: a planner subagent decomposes the goal into independent, dependency-ordered units with acceptance criteria, a validator gates the result, and the plan is written to a file. Use when a task has 3 or more countable independent units or ordered dependencies. Returns the plan id and path.',
    parameters: {
      goal: {
        type: 'string',
        required: true,
        description: 'The user goal to decompose, in the user\'s own words.',
      },
      maxUnits: {
        type: 'number',
        description: 'Maximum number of units (default 12). This is the split-granularity cap, not a concurrency parameter.',
      },
    },
    output: TEXT_OUTPUT,
    async execute(args, exec) {
      const goal = String(args?.goal ?? '').trim()
      if (goal === '') throw new Error('goal is required')
      // An invalid maxUnits (NaN, non-positive) must not silently disable the
      // unit-count cap (rule 6): `units.length > NaN` is always false, so a
      // garbage value would let the planner emit an over-sized plan. Fall back
      // to the default instead of letting NaN through.
      const rawMaxUnits = args?.maxUnits === undefined ? DEFAULT_MAX_UNITS : Number(args.maxUnits)
      const maxUnits = Number.isFinite(rawMaxUnits) && rawMaxUnits > 0 ? rawMaxUnits : DEFAULT_MAX_UNITS
      const engine = engineOf(ctx)
      const workspace = workspaceOf(ctx, exec)
      const parent = exec?.agent
      if (parent === undefined) throw new Error('plan_task requires a calling agent')

      let lastErrors = []
      let plan = null
      for (let attempt = 0; attempt <= 2; attempt += 1) {
        const prompt = buildPlannerPrompt(goal, maxUnits, attempt === 0 ? undefined : lastErrors)
        const run = engine.start({
          script: buildPlannerScript(prompt),
          meta: { name: 'task-graph-planner', description: 'Decompose a goal into a task graph' },
          args: {},
          parent,
          signal: exec?.signal,
        })
        const result = await run.result
        if (result.stopReason !== 'completed') {
          throw new Error('planner run did not complete: ' + (result.error ?? result.stopReason))
        }
        const candidate = result.value
        const verdict = validatePlan(candidate, { maxUnits })
        if (verdict.ok) {
          plan = candidate
          break
        }
        lastErrors = verdict.errors
      }
      if (plan === null) {
        throw new Error('planner could not produce a valid plan after 2 retries:\n' + lastErrors.join('\n'))
      }

      const built = buildPlan({ goal, units: plan.units, waves: plan.waves })
      const path = writePlan(workspace, built)
      const maxParallelism = built.waves.reduce((m, w) => Math.max(m, w.length), 0)
      return JSON.stringify({
        planId: built.id,
        planPath: path,
        unitCount: built.units.length,
        waveCount: built.waves.length,
        maxParallelism,
      })
    },
  })))

  // -- run_plan -----------------------------------------------------------
  ctx.effect(() => ctx.tools.register(defineTool({
    name: 'run_plan',
    description: 'Run a planned task graph: read the plan file, compile it into a workflow script, start it as a background job, and write results back to the plan. Units in the same wave run at full concurrency; a failed unit is recorded without destroying the run. Use resume to re-run only unfinished units.',
    parameters: {
      planId: {
        type: 'string',
        required: true,
        description: 'The plan id returned by plan_task.',
      },
      resume: {
        type: 'boolean',
        description: 'Re-run only units that are not done; already-done results are reused from the plan file.',
      },
    },
    output: TEXT_OUTPUT,
    async execute(args, exec) {
      const planId = String(args?.planId ?? '').trim()
      if (planId === '') throw new Error('planId is required')
      assertPlanId(planId)
      const resume = args?.resume === true
      const workspace = workspaceOf(ctx, exec)
      if (!planExists(workspace, planId)) {
        throw new Error('no plan file for planId "' + planId + '"')
      }
      const plan = readPlan(workspace, planId)
      const engine = engineOf(ctx)
      const jobs = ctx.get('jobs')
      if (jobs === undefined || typeof jobs.start !== 'function') {
        throw new Error('run_plan needs the jobs registry; this composition has none')
      }
      const parent = exec?.agent
      if (parent === undefined) throw new Error('run_plan requires a calling agent')

      markDispatched(plan)
      writePlan(workspace, plan)
      const script = buildDriverScript()
      const startedAt = new Date().toISOString()
      const runId = 'run-' + Math.random().toString(36).slice(2, 10)

      const jobId = jobs.start({
        kind: 'task-graph',
        label: 'task-graph: ' + planId,
        owner: parent.id,
        toolCall: { callId: exec?.callId, rootCallId: exec?.rootCallId },
        run: (job) => {
          // The engine has picked the dispatched units up: flip them to running
          // before the workflow starts, completing the state machine.
          markRunning(plan)
          writePlan(workspace, plan)
          const run = engine.start({
            script,
            meta: { name: 'task-graph-run', description: 'Execute plan ' + planId },
            args: { plan, resume },
            parent,
            signal: exec?.signal,
          })
          const done = run.result.then(async (result) => {
            try {
              await run.dispose()
            } catch {
              // a failed disposal still has a settled result to report
            }
            let outcome = { done: {}, failed: [] }
            if (result.stopReason === 'completed' && result.value && typeof result.value === 'object') {
              outcome = result.value
            } else if (result.stopReason !== 'completed') {
              // whole-run failure: every unit that was dispatched (and then
              // marked running when the engine picked it up) is failed.
              outcome = {
                done: {},
                failed: plan.units
                  .filter((u) => u.status === STATUS.DISPATCHED || u.status === STATUS.RUNNING)
                  .map((u) => u.id),
              }
            }
            const updated = readPlan(workspace, planId)
            applyOutcome(updated, outcome, { runId, startedAt, endedAt: new Date().toISOString() })
            writePlan(workspace, updated)
            return {
              status: result.stopReason === 'completed' ? 'completed' : result.stopReason === 'cancelled' ? 'killed' : 'failed',
              detail: result.stopReason === 'completed'
                ? outcome.failed.length + ' failed unit(s)'
                : (result.error ?? result.stopReason),
            }
          })
          return {
            cancel: (reason) => run.cancel(reason ?? 'task-graph job killed'),
            done,
          }
        },
      })
      return JSON.stringify({ runId, jobId })
    },
  })))

  // -- plan_status --------------------------------------------------------
  ctx.effect(() => ctx.tools.register(defineTool({
    name: 'plan_status',
    description: 'Read a task-graph plan file and report each unit\'s status plus the failure list. Use this to check progress on a plan created by plan_task, including from a new session.',
    parameters: {
      planId: {
        type: 'string',
        required: true,
        description: 'The plan id returned by plan_task.',
      },
    },
    output: TEXT_OUTPUT,
    async execute(args, exec) {
      const planId = String(args?.planId ?? '').trim()
      if (planId === '') throw new Error('planId is required')
      assertPlanId(planId)
      const workspace = workspaceOf(ctx, exec)
      if (!planExists(workspace, planId)) {
        throw new Error('no plan file for planId "' + planId + '"')
      }
      const plan = readPlan(workspace, planId)
      const lines = [
        'Plan ' + plan.id + ' — ' + plan.goal,
        '',
        '| unit | status | retries |',
        '| --- | --- | --- |',
      ]
      for (const u of plan.units) {
        lines.push('| ' + u.id + ' | ' + u.status + ' | ' + (u.retries ?? 0) + ' |')
      }
      const failed = plan.units.filter((u) => u.status === STATUS.FAILED).map((u) => u.id)
      lines.push('')
      lines.push('Failed: ' + (failed.length ? failed.join(', ') : '(none)'))
      lines.push('Runs: ' + (plan.runs?.length ?? 0))
      return lines.join('\n')
    },
  })))
}

export { PLAN_SCHEMA }
