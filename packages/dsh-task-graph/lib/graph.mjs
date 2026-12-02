// dsh-task-graph -- pure DAG helpers: topological sort, wave computation,
// atomic JSON write, and the unit state machine.
//
// No host services, no I/O beyond the atomic write. These are the pure core the
// validator, the store and the tests share; the tools layer wires them to the
// host.

import { writeFileSync, renameSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'

/** Unit status vocabulary (docs/plan-task-graph.md §5 state machine). */
export const STATUS = {
  PLANNED: 'planned',
  DISPATCHED: 'dispatched',
  RUNNING: 'running',
  DONE: 'done',
  FAILED: 'failed',
}

/** A failed unit may be re-dispatched at most this many times. */
export const MAX_RETRIES = 2

/**
 * Topological sort of unit ids by their `deps`. Throws on a cycle.
 * @param {Array<{id: string, deps?: string[]}>} units
 * @returns {string[]} ids in dependency order (deps first)
 */
export function topoSort(units) {
  const byId = new Map()
  for (const u of units) if (u && typeof u.id === 'string' && u.id) byId.set(u.id, u)
  const visited = new Map()
  const order = []
  const visit = (id) => {
    const state = visited.get(id)
    if (state === 'done') return
    if (state === 'visiting') throw new Error(`dependency cycle detected at "${id}"`)
    visited.set(id, 'visiting')
    for (const dep of byId.get(id)?.deps ?? []) {
      if (byId.has(dep)) visit(dep)
    }
    visited.set(id, 'done')
    order.push(id)
  }
  for (const u of units) if (u && byId.has(u.id)) visit(u.id)
  return order
}

/**
 * Compute dependency waves: wave index = 1 + max(dep wave index), so every
 * unit sits in the earliest wave whose deps are all in earlier waves. Units with
 * no deps share wave 0.
 * @param {Array<{id: string, deps?: string[]}>} units
 * @returns {string[][]}
 */
export function computeWaves(units) {
  const byId = new Map()
  for (const u of units) if (u && typeof u.id === 'string' && u.id) byId.set(u.id, u)
  const depth = new Map()
  const visit = (id) => {
    if (depth.has(id)) return depth.get(id)
    depth.set(id, 0) // cycle guard: a cyclic dep resolves to depth 0
    const d = (byId.get(id)?.deps ?? []).reduce((max, dep) => {
      if (!byId.has(dep)) return max
      return Math.max(max, visit(dep) + 1)
    }, 0)
    depth.set(id, d)
    return d
  }
  for (const u of units) if (u && byId.has(u.id)) visit(u.id)
  const waves = []
  for (const u of units) {
    if (!u || !u.id) continue
    const d = depth.get(u.id)
    if (!waves[d]) waves[d] = []
    waves[d].push(u.id)
  }
  return waves.filter(Boolean)
}

/**
 * Atomically write JSON: temp file in the same directory, then rename. A
 * half-written plan file can never be observed.
 * @param {string} file
 * @param {unknown} data
 */
export function atomicWriteJson(file, data) {
  mkdirSync(dirname(file), { recursive: true })
  const tmp = `${file}.tmp-${Math.random().toString(36).slice(2)}`
  writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8')
  renameSync(tmp, file)
}

/** Read and parse a JSON file. */
export function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'))
}

/**
 * Whether a unit may be re-dispatched after a failure.
 * @param {{retries?: number}} unit
 * @returns {boolean}
 */
export function canRetry(unit) {
  return (unit?.retries ?? 0) < MAX_RETRIES
}
