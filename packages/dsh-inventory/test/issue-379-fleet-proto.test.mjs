// #379: a hostile `__proto__` section must be refused on READ, exactly like
// publishing refuses to mint one.
//
// `machines[id] = section` runs the Object.prototype `__proto__` setter for that
// one key: the section does not become an own entry, it becomes the map's
// PROTOTYPE. The returned mapping then leaks that section to any `for..in` or
// missing-key lookup, and the module's own comment promises reading refuses it.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { parseFleetDocument } from '../lib/fleet.js'

const SAFE = { generatedAt: 1, plugins: [{ kind: 'plugin', name: 'ok' }] }
const EVIL = { generatedAt: 99, plugins: [{ kind: 'plugin', name: 'evil' }] }

/** Built as a STRING: an object literal `__proto__:` sets the prototype instead
 *  of creating the own key JSON.parse would create, so it cannot express the wire. */
const wire = (machines) => `{"fleetVersion":2,"machines":${machines}}`

test('a __proto__ section is dropped, the prototype stays clean', () => {
  const text = wire(`{"m1":${JSON.stringify(SAFE)},"__proto__":${JSON.stringify(EVIL)}}`)
  const result = parseFleetDocument(text)
  assert.equal(result.ok, true, result.error)
  const machines = result.fleet.machines
  assert.deepEqual(Object.keys(machines), ['m1'], `unexpected keys: ${JSON.stringify(Object.keys(machines))}`)
  assert.equal(Object.getPrototypeOf(machines), Object.prototype, 'the map prototype must not be replaced')
  assert.equal(machines.evil, undefined, 'a missing id must not resolve through the prototype')
  for (const id in machines) {
    assert.notEqual(id, '__proto__', 'for..in must not see a prototype entry')
  }
})

test('an all-hostile document is an error, not an empty success', () => {
  const text = wire(`{"__proto__":${JSON.stringify(EVIL)}}`)
  const result = parseFleetDocument(text)
  assert.equal(result.ok, false)
  assert.match(result.error, /没有任何机器分节/)
})
