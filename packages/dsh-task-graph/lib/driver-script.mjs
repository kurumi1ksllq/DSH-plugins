// dsh-task-graph -- the workflow script the driver compiles a plan into.
//
// The script runs inside the engine's sandbox: pure computation plus the
// agent/parallel/phase hooks, no filesystem and no Node APIs. Same-wave units
// fan out at full concurrency; a unit whose deps are not all done is skipped
// and recorded as failed without destroying the run. Already-done units (a
// resume) are seeded from the plan and skipped, so their results are reused.
//
// The script is a deterministic constant: `buildDriverScript()` returns the
// exact same string for every plan, because the plan itself travels in
// `args.plan`. The golden-sample test pins this string.

/** The driver script body. Ends with `return { done, failed }`. */
export function buildDriverScript() {
  return `const plan = args.plan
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
}
