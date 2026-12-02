// dsh-task-graph -- plan-file store: location, read/write, and the plan-file
// shape. The plan file is the plugin's durable, cross-session contract
// (docs/plan-task-graph.md §5): a plain JSON file under the session workspace's
// `.plans/` directory, atomic writes, and a status machine on each unit.

import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { atomicWriteJson, readJson, STATUS, MAX_RETRIES } from './graph.mjs'
import { PLAN_VERSION } from './plan-schema.mjs'

/** The directory holding plan files, under a workspace root. */
export function planDirFor(workspace) {
  return join(workspace, '.plans')
}

/**
 * Validate a planId before it is used to build a file path.
 *
 * planId flows from a model-facing tool argument into `planPathFor`, which joins
 * it into a filesystem path. Without a whitelist, a planId containing `..`,
 * `/`, `\`, or a drive letter could escape the `.plans/` directory and write or
 * read arbitrary `.json` files. The id is minted by `newPlanId` as
 * `plan-YYYYMMDD-HHMMSS`, so a tight whitelist is both safe and lossless.
 * @param {string} planId
 * @throws {Error} when the id is not a safe plan-file name
 */
export function assertPlanId(planId) {
  if (typeof planId !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(planId)) {
    throw new Error('planId is invalid: only lowercase letters, digits and hyphens are allowed')
  }
}

/** Absolute path of one plan file. */
export function planPathFor(workspace, planId) {
  return join(planDirFor(workspace), `${planId}.json`)
}

/** Whether a plan file exists. */
export function planExists(workspace, planId) {
  return existsSync(planPathFor(workspace, planId))
}

/** Read a plan file. */
export function readPlan(workspace, planId) {
  return readJson(planPathFor(workspace, planId))
}

/** Atomically write a plan file; returns its path. */
export function writePlan(workspace, plan) {
  const file = planPathFor(workspace, plan.id)
  atomicWriteJson(file, plan)
  return file
}

/**
 * A timestamped plan id: `plan-YYYYMMDD-HHMMSS`.
 * @param {Date} [now]
 * @returns {string}
 */
export function newPlanId(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0')
  return `plan-${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}`
}

/**
 * Build a plan object from a validated planner output.
 * @param {{goal: string, units: any[], waves: any[], now?: Date}} input
 */
export function buildPlan({ goal, units, waves, now = new Date() }) {
  return {
    version: PLAN_VERSION,
    id: newPlanId(now),
    goal,
    createdAt: now.toISOString(),
    units: units.map((u) => ({
      id: u.id,
      title: u.title ?? '',
      prompt: u.prompt,
      deps: u.deps ?? [],
      acceptance: u.acceptance,
      schema: u.schema ?? null,
      files: u.files ?? [],
      status: STATUS.PLANNED,
      result: null,
      retries: 0,
    })),
    waves: waves.map((w) => [...w]),
    runs: [],
  }
}

/**
 * Mark every re-runnable unit as dispatched before a run starts. Done units
 * stay done; units that exhausted their retries stay failed (given up).
 * @param {object} plan
 */
export function markDispatched(plan) {
  for (const u of plan.units) {
    if (u.status === STATUS.DONE) continue
    if ((u.retries ?? 0) >= MAX_RETRIES) continue
    u.status = STATUS.DISPATCHED
  }
  return plan
}

/**
 * Mark every dispatched unit as running once the workflow engine starts
 * executing them. This completes the spec's `planned → dispatched → running →
 * done | failed` state machine: `dispatched` means queued, `running` means the
 * engine has picked the unit up.
 * @param {object} plan
 */
export function markRunning(plan) {
  for (const u of plan.units) {
    if (u.status === STATUS.DISPATCHED) u.status = STATUS.RUNNING
  }
  return plan
}

/**
 * Apply a run's outcome to a plan: done units record their result, failed
 * units flip to failed and consume a retry. Appends the run to `plan.runs`.
 * @param {object} plan
 * @param {{done: Record<string, any>, failed: string[]}} outcome
 * @param {{runId?: string, startedAt?: string, endedAt?: string}} [run]
 */
export function applyOutcome(plan, outcome, run = {}) {
  const done = outcome?.done ?? {}
  const failed = new Set(outcome?.failed ?? [])
  for (const u of plan.units) {
    if (Object.prototype.hasOwnProperty.call(done, u.id)) {
      u.status = STATUS.DONE
      u.result = done[u.id]
    } else if (failed.has(u.id)) {
      u.status = STATUS.FAILED
      u.retries = (u.retries ?? 0) + 1
    }
  }
  if (run?.runId) {
    plan.runs = plan.runs ?? []
    plan.runs.push({
      runId: run.runId,
      startedAt: run.startedAt ?? null,
      endedAt: run.endedAt ?? null,
    })
  }
  return plan
}
