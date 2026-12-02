// dsh-task-graph -- the plan validator. Pure code, zero LLM.
//
// Seven rules (docs/plan-task-graph.md §7.1). A plan that fails any rule is
// rejected with a human-readable error list, which plan_task feeds back to the
// planner for a re-split (at most two retries).

import { topoSort } from './graph.mjs'
import { DEFAULT_MAX_UNITS, MIN_PROMPT_CHARS } from './plan-schema.mjs'

/**
 * Validate a planner-produced plan against the seven rules.
 * @param {{units?: any[], waves?: any[]}} plan
 * @param {{maxUnits?: number}} [opts]
 * @returns {{ok: boolean, errors: string[]}}
 */
export function validatePlan(plan, opts = {}) {
  const maxUnits = opts.maxUnits ?? DEFAULT_MAX_UNITS
  const errors = []
  const units = Array.isArray(plan?.units) ? plan.units : []
  const waves = Array.isArray(plan?.waves) ? plan.waves : []

  const ids = new Set()
  for (const u of units) {
    if (u && typeof u.id === 'string' && u.id) ids.add(u.id)
  }

  // Rule 5: prompt/acceptance non-empty, prompt long enough.
  for (const u of units) {
    if (!u || typeof u.id !== 'string' || !u.id) {
      errors.push('a unit is missing its id')
      continue
    }
    if (typeof u.prompt !== 'string' || u.prompt.trim() === '') {
      errors.push(`unit "${u.id}": prompt is empty`)
    } else if (u.prompt.length < MIN_PROMPT_CHARS) {
      errors.push(`unit "${u.id}": prompt is shorter than ${MIN_PROMPT_CHARS} characters`)
    }
    if (typeof u.acceptance !== 'string' || u.acceptance.trim() === '') {
      errors.push(`unit "${u.id}": acceptance is empty`)
    }
  }

  // Rule 1: every dep references an existing id.
  for (const u of units) {
    if (!u || !u.id) continue
    for (const dep of u.deps ?? []) {
      if (!ids.has(dep)) errors.push(`unit "${u.id}": dep "${dep}" does not exist`)
    }
  }

  // Rule 6: unit count cap.
  if (units.length > maxUnits) {
    errors.push(`unit count ${units.length} exceeds maxUnits ${maxUnits}`)
  }

  // Rule 2: no cycle.
  try {
    topoSort(units)
  } catch (error) {
    errors.push(`dependency cycle: ${error.message}`)
  }

  // Rule 4: waves cover every unit exactly once.
  const waveIds = []
  for (const wave of waves) {
    if (!Array.isArray(wave)) {
      errors.push('a wave is not an array')
      continue
    }
    for (const id of wave) {
      if (!ids.has(id)) {
        errors.push(`wave references unknown unit "${id}"`)
      } else if (waveIds.includes(id)) {
        errors.push(`unit "${id}" appears in more than one wave`)
      } else {
        waveIds.push(id)
      }
    }
  }
  for (const id of ids) {
    if (!waveIds.includes(id)) errors.push(`unit "${id}" is not covered by any wave`)
  }

  // Rule 3: waves consistent with deps.
  const waveIndex = new Map()
  waves.forEach((wave, index) => {
    if (!Array.isArray(wave)) return
    for (const id of wave) if (ids.has(id) && !waveIndex.has(id)) waveIndex.set(id, index)
  })
  for (const u of units) {
    if (!u || !u.id || !waveIndex.has(u.id)) continue
    const self = waveIndex.get(u.id)
    for (const dep of u.deps ?? []) {
      if (!ids.has(dep)) continue
      const depWave = waveIndex.get(dep)
      if (depWave === undefined) continue
      if (depWave >= self) {
        errors.push(`unit "${u.id}" depends on "${dep}" but "${dep}" is not in an earlier wave`)
      }
    }
  }
  // Same wave must be mutually independent.
  for (const wave of waves) {
    if (!Array.isArray(wave)) continue
    const inWave = new Set(wave)
    for (const id of wave) {
      const u = units.find((x) => x && x.id === id)
      if (!u) continue
      for (const dep of u.deps ?? []) {
        if (inWave.has(dep) && dep !== id) {
          errors.push(`units "${id}" and "${dep}" are in the same wave but one depends on the other`)
        }
      }
    }
  }

  // Rule 7: units touching the same declared file/resource must have a
  // dependency edge. Reads the optional `files` list; absent lists are skipped.
  const fileOwners = new Map()
  for (const u of units) {
    if (!u || !u.id) continue
    for (const file of u.files ?? []) {
      if (!fileOwners.has(file)) fileOwners.set(file, [])
      fileOwners.get(file).push(u.id)
    }
  }
  for (const [file, owners] of fileOwners) {
    if (owners.length < 2) continue
    for (let i = 0; i < owners.length; i += 1) {
      for (let j = i + 1; j < owners.length; j += 1) {
        const a = owners[i]
        const b = owners[j]
        const ua = units.find((x) => x && x.id === a)
        const ub = units.find((x) => x && x.id === b)
        const aDeps = new Set(ua?.deps ?? [])
        const bDeps = new Set(ub?.deps ?? [])
        if (!aDeps.has(b) && !bDeps.has(a)) {
          errors.push(`units "${a}" and "${b}" both touch "${file}" but have no dependency edge`)
        }
      }
    }
  }

  return { ok: errors.length === 0, errors }
}
