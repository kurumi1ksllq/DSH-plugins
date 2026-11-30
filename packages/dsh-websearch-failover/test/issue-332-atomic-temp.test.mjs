// #332: the state writer must not depend on one fixed temp path.
//
// `writeState` staged every write at `${statePath}.tmp`. Two processes writing
// the same state clobbered each other's staging file between write and rename,
// and ANY stale object at that exact path (a leftover from a crashed copy, a
// directory) made every later write fail — silently, because the state write is
// deliberately best-effort. Both cooldown records and enable/disable overrides
// ride this path.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { stateTempName, writeStateChanges } from '../lib/core.mjs'

function withDir(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wsf-332-'))
  try {
    return fn(dir)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

test('a stale object at the fixed temp path cannot block a state write', () => {
  withDir((dir) => {
    const statePath = path.join(dir, 'state.json')
    // What a crashed/half-copied directory looks like: something already sits at
    // the path the old writer insisted on reusing.
    fs.mkdirSync(`${statePath}.tmp`)

    writeStateChanges(statePath, { set: { tavily: { until: 1, reason: 'quota' } } })

    const written = JSON.parse(fs.readFileSync(statePath, 'utf8'))
    assert.deepEqual(written.providers.tavily, { until: 1, reason: 'quota' })
  })
})

test('each state write stages under its own name', () => {
  const first = stateTempName('/tmp/dsh/state.json')
  const second = stateTempName('/tmp/dsh/state.json')
  assert.notEqual(first, second, 'two writes must not share one staging file')
  assert.equal(path.dirname(first), '/tmp/dsh', 'the staging file must stay on the same filesystem')
  assert.ok(first.endsWith('.tmp'))
  assert.ok(first.includes(`.${process.pid}.`), 'the name must name the writer process')
})

test('a normal write leaves no staging file behind', () => {
  withDir((dir) => {
    const statePath = path.join(dir, 'state.json')
    writeStateChanges(statePath, { set: { a: { until: 1 } } })
    writeStateChanges(statePath, { del: ['a'] })
    const leftovers = fs.readdirSync(dir).filter((name) => name.includes('.tmp'))
    assert.deepEqual(leftovers, [], 'no temp file survives a completed write')
    assert.deepEqual(JSON.parse(fs.readFileSync(statePath, 'utf8')).providers, {})
  })
})
