// driver-script: the workflow script the driver compiles a plan into.
// Golden-sample comparison: buildDriverScript() is deterministic (the plan
// travels in args.plan, so the script is a constant), and this test pins the
// exact string. If the script changes shape, this fails loudly.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { buildDriverScript } from '../lib/driver-script.mjs'

const GOLDEN = `const plan = args.plan
const resume = args.resume === true
const units = {}
for (const u of plan.units) units[u.id] = u
const done = {}
// With resume, already-done results are seeded from the plan and skipped, so
// only unfinished units are re-run. Without resume, nothing is seeded and every
// dispatched unit is re-run (a fresh pass over the graph).
if (resume) {
  for (const u of plan.units) {
    if (u.status === "done" && u.result !== null) done[u.id] = u.result
  }
}
const failed = []
const TRUNCATE = 2000

function buildPrompt(unit) {
  const deps = unit.deps || []
  if (deps.length === 0) return unit.prompt
  const parts = deps.map(function (d) {
    const r = done[d]
    return "## 上游单元 " + d + " 的结果\\n" + (r === undefined ? "(未完成)" : String(r).slice(0, TRUNCATE))
  })
  return unit.prompt + "\\n\\n## 上游结果\\n" + parts.join("\\n\\n")
}

for (const wave of plan.waves) {
  const ready = []
  const skip = []
  for (const id of wave) {
    if (done[id] !== undefined) continue
    const unit = units[id]
    if (!unit) { skip.push(id); continue }
    const depsOk = (unit.deps || []).every(function (d) { return done[d] !== undefined })
    if (depsOk) ready.push(id)
    else skip.push(id)
  }
  for (const id of skip) { if (!failed.includes(id)) failed.push(id) }
  if (ready.length === 0) continue
  phase("wave: " + ready.join(", "))
  const results = await parallel(ready.map(function (id) {
    const unit = units[id]
    const opts = unit.schema ? { label: id, schema: unit.schema } : { label: id }
    return agent(buildPrompt(unit), opts)
  }))
  for (let i = 0; i < ready.length; i++) {
    const id = ready[i]
    if (results[i] === null) { if (!failed.includes(id)) failed.push(id) }
    else done[id] = results[i]
  }
}
return { done, failed }
`

test('buildDriverScript returns the pinned golden script', () => {
  assert.equal(buildDriverScript(), GOLDEN)
})

test('buildDriverScript is deterministic across calls', () => {
  assert.equal(buildDriverScript(), buildDriverScript())
})

test('the driver script reads the plan from args and returns done/failed', () => {
  const script = buildDriverScript()
  assert.match(script, /const plan = args\.plan/)
  assert.match(script, /const resume = args\.resume === true/)
  assert.match(script, /return \{ done, failed \}/)
  // resume gates the seeding of already-done results
  assert.match(script, /if \(resume\) \{/)
  // same-wave concurrency via parallel(), per-unit failure tolerance via null
  assert.match(script, /await parallel\(/)
  assert.match(script, /results\[i\] === null/)
  // resume: already-done results are seeded and skipped
  assert.match(script, /u\.status === "done"/)
})
