// #363: a refused `register()` must not leave the preset missing.
//
// The lifecycle validates the new definition, unregisters the old one and then
// registers — so when `register` throws (duplicate id, empty id), the old
// definition was already gone and nothing put it back: `deep-ptc` vanished from
// `agentPresets` until the user touched a setting.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { presetLifecycle } from '../lib/lifecycle.mjs'

function harness(definitions) {
  const calls = []
  const unregistered = []
  const released = []
  let index = 0
  const register = async (definition) => {
    calls.push(definition)
    if (definition.refuse) throw new Error('Duplicate agent preset: deep-ptc')
    const id = definition.id
    return async () => { released.push(id) }
  }
  const getDefinition = async () => definitions[Math.min(index++, definitions.length - 1)]
  return { calls, unregistered, released, register, getDefinition }
}

test('a refused register puts the previous definition back', async () => {
  const good = { id: 'deep-ptc-v1' }
  const refusing = { id: 'deep-ptc-v2', refuse: true }
  const errors = []
  const h = harness([good, refusing])
  const lifecycle = presetLifecycle(h.register, h.getDefinition, (error) => errors.push(error))

  await lifecycle.refresh() // registers v1
  await assert.rejects(lifecycle.refresh(), /Duplicate agent preset/)
  assert.deepEqual(h.calls.map((c) => c.id), ['deep-ptc-v1', 'deep-ptc-v2', 'deep-ptc-v1'],
    'the last good definition must be registered again after the failure')
  assert.equal(errors.length, 1, 'the failure itself is reported once')
  assert.match(errors[0].message, /Duplicate agent preset/)
  assert.equal(errors[0].message.includes('restore'), false, 'the rollback itself must not fail')
  await lifecycle.dispose()
})

test('a successful refresh swaps the definition normally', async () => {
  const h = harness([{ id: 'deep-ptc-v1' }, { id: 'deep-ptc-v2' }])
  const lifecycle = presetLifecycle(h.register, h.getDefinition, () => {})
  await lifecycle.refresh()
  await lifecycle.refresh()
  assert.deepEqual(h.calls.map((c) => c.id), ['deep-ptc-v1', 'deep-ptc-v2'])
  assert.deepEqual(h.released, ['deep-ptc-v1'], 'the old definition is released on swap')
  await lifecycle.dispose()
})

test('a first-ever register failure has nothing to roll back', async () => {
  const h = harness([{ id: 'deep-ptc-v1', refuse: true }])
  const lifecycle = presetLifecycle(h.register, h.getDefinition, () => {})
  await assert.rejects(lifecycle.refresh(), /Duplicate agent preset/)
  assert.equal(h.calls.length, 1, 'no bogus re-register of a definition that never existed')
})

test('a dispose that lands during the failed refresh does not re-install the preset', async () => {
  const good = { id: 'deep-ptc-v1' }
  const refusing = { id: 'deep-ptc-v2', refuse: true }
  const calls = []
  let releaseFirst
  const register = async (definition) => {
    calls.push(definition.id)
    if (definition.refuse) throw new Error('Duplicate agent preset: deep-ptc')
    return async () => {}
  }
  let index = 0
  const getDefinition = async () => [good, refusing][Math.min(index++, 2)]
  const lifecycle = presetLifecycle(register, getDefinition, () => {})

  await lifecycle.refresh()
  const failing = lifecycle.refresh()
  const disposing = lifecycle.dispose() // disposed while the failing refresh is queued
  await failing.catch(() => {})
  await disposing
  // dispose() sets the flag first, so the queued refresh returns without even
  // asking for a definition: nothing is registered after dispose.
  assert.deepEqual(calls, ['deep-ptc-v1'], 'nothing is registered after dispose')
})
