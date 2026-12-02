// graph: topological sort, wave computation, atomic write, retry gate.
// Public contract only -- the exported functions and their outputs.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, existsSync, rmSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { topoSort, computeWaves, atomicWriteJson, readJson, canRetry, MAX_RETRIES } from '../lib/graph.mjs'

function unit(id, deps = []) {
  return { id, deps }
}

// --- topoSort ------------------------------------------------------------

test('topoSort orders deps before dependents', () => {
  const order = topoSort([unit('a'), unit('b', ['a']), unit('c', ['a', 'b'])])
  assert.equal(order.indexOf('a') < order.indexOf('b'), true)
  assert.equal(order.indexOf('b') < order.indexOf('c'), true)
})

test('topoSort returns every id exactly once', () => {
  const units = [unit('a'), unit('b'), unit('c', ['a'])]
  const order = topoSort(units)
  assert.deepEqual([...order].sort(), ['a', 'b', 'c'])
})

test('topoSort throws on a cycle', () => {
  assert.throws(() => topoSort([unit('a', ['b']), unit('b', ['a'])]), /cycle/)
})

// --- computeWaves --------------------------------------------------------

test('computeWaves puts no-dep units in wave 0', () => {
  const waves = computeWaves([unit('a'), unit('b')])
  assert.deepEqual(waves, [['a', 'b']])
})

test('computeWaves places a unit one wave after its deepest dep', () => {
  const waves = computeWaves([unit('a'), unit('b', ['a']), unit('c', ['a', 'b'])])
  assert.deepEqual(waves, [['a'], ['b'], ['c']])
})

test('computeWaves groups independent branches at the same depth', () => {
  const waves = computeWaves([unit('a'), unit('b'), unit('c', ['a']), unit('d', ['b'])])
  assert.deepEqual(waves, [['a', 'b'], ['c', 'd']])
})

// --- atomicWriteJson / readJson ------------------------------------------

test('atomicWriteJson writes parseable JSON and leaves no temp file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-task-graph-'))
  try {
    const file = join(dir, 'nested', 'plan.json')
    atomicWriteJson(file, { ok: true, n: 1 })
    assert.equal(existsSync(file), true)
    assert.deepEqual(readJson(file), { ok: true, n: 1 })
    // The claim "leaves no temp file" must be verified, not just named: list
    // the directory and assert no .tmp-* leftover remains after the rename.
    const leftovers = readdirSync(join(dir, 'nested')).filter((name) => name.includes('.tmp-'))
    assert.deepEqual(leftovers, [], `atomic write left temp files: ${leftovers.join(', ')}`)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('atomicWriteJson overwrites an existing file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-task-graph-'))
  try {
    const file = join(dir, 'plan.json')
    atomicWriteJson(file, { v: 1 })
    atomicWriteJson(file, { v: 2 })
    assert.deepEqual(readJson(file), { v: 2 })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// --- canRetry -------------------------------------------------------------

test('canRetry is true until the retry cap is reached', () => {
  assert.equal(canRetry({ retries: 0 }), true)
  assert.equal(canRetry({ retries: MAX_RETRIES - 1 }), true)
  assert.equal(canRetry({ retries: MAX_RETRIES }), false)
})

test('canRetry treats a missing retries field as zero', () => {
  assert.equal(canRetry({}), true)
})
