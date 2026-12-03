// Bundle manifest and entry contract for dsh-task-graph.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const HERE = dirname(fileURLToPath(import.meta.url))
const PKG = dirname(HERE)

test('bundle manifest is a valid link-able bundle', async () => {
  const pkg = JSON.parse(await readFile(join(PKG, 'package.json'), 'utf8'))
  assert.equal(pkg.name, 'dsh-task-graph')
  assert.equal(pkg.type, 'module')
  assert.ok(pkg.dsh?.bundle?.patch === './cordis.patch.yml', 'must declare dsh.bundle.patch')
  assert.ok(
    /\^0\.2\.0/.test(pkg.engines?.dsh ?? ''),
    `engines.dsh must accommodate ^0.2.0, got ${pkg.engines?.dsh}`,
  )
  assert.ok(typeof pkg.scripts?.test === 'string' && pkg.scripts.test.length > 0,
    'scripts.test must be non-empty (check-bundle-versions)')
  assert.ok(pkg.exports?.['./icon'], 'must export ./icon')
  // the three tools must be declared in toolNames (host plane registration)
  assert.deepEqual(
    [...(pkg.dsh?.toolNames ?? [])].sort(),
    ['plan_status', 'plan_task', 'run_plan'],
  )
})

test('patch row points at this package with a unique id', async () => {
  const patch = await readFile(join(PKG, 'cordis.patch.yml'), 'utf8')
  assert.match(patch, /- insert:/)
  assert.match(patch, /^- insert:\n    - id: task-graph$/m)
  assert.match(patch, /^      name: '?dsh-task-graph'?$/m)
})

test('index exports a name and apply function, and no Config (patch row carries none)', async () => {
  const mod = await import('../index.js')
  assert.equal(typeof mod.apply, 'function')
  assert.equal(mod.name, 'dsh-task-graph')
  assert.equal(mod.Config, undefined, 'a config without a Config schema fails validation at load')
})

test('the routing section names all three tools and the countable trigger', async () => {
  const { renderRoutingSection, ROUTING_SECTION_ORDER } = await import('../lib/discipline.mjs')
  const text = renderRoutingSection()
  assert.match(text, /plan_task/)
  assert.match(text, /run_plan/)
  assert.match(text, /plan_status/)
  assert.match(text, /≥3/, 'the routing trigger is the countable threshold')
  assert.equal(ROUTING_SECTION_ORDER, 21080, 'sits after the exec-discipline block at 20000, clear of the dispatcher 21000')
})

test('the plan schema uses only the host whitelist subset', async () => {
  const { PLAN_SCHEMA } = await import('../lib/plan-schema.mjs')
  // The workflow engine accepts only type/oneOf/properties/required/
  // additionalProperties/items/enum/const. Assert the schema uses no key the
  // engine would reject as a fatal UNSUPPORTED_SCHEMA.
  const allowed = new Set([
    'type', 'oneOf', 'properties', 'required', 'additionalProperties',
    'items', 'enum', 'const',
  ])
  const walk = (node) => {
    if (node === null || typeof node !== 'object') return
    for (const [key, value] of Object.entries(node)) {
      // `properties` keys are property NAMES, not schema keywords -- recurse
      // into each property's value (a schema node) without asserting the name.
      if (key === 'properties') {
        for (const v of Object.values(value)) walk(v)
        continue
      }
      assert.ok(allowed.has(key), `PLAN_SCHEMA uses a non-whitelist key: ${key}`)
      if (Array.isArray(value)) value.forEach(walk)
      else if (typeof value === 'object') walk(value)
    }
  }
  walk(PLAN_SCHEMA)
})
