// #383: a failed native skill load must not open a window of "witnessed" use.
//
// Native sessions report a tool failure on the pairing `tool/result`
// (`message.isError`), not on `tool/call`. The collector only checked the
// call event, so a model that guessed a wrong skill name was recorded as if the
// skill had been loaded — 8 subsequent tool calls were then attributed to a
// skill that never entered the context.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { collectSkillToolEvidence } from '../lib/collect-sessions.js'

const call = (name, args = {}) => ({ type: 'tool/call', data: { name, arguments: JSON.stringify(args) } })
const result = (failed = false) => ({
  type: 'tool/result',
  data: { name: 'skill', message: { isError: failed } },
})

test('a failed native skill load does not open a window', () => {
  const events = [
    call('skill', { name: 'ghost-skill' }),
    result(true), // the load failed
    call('read'),
    call('write'),
  ]
  const rows = collectSkillToolEvidence(events, { window: 8 })
  assert.deepEqual(rows, [], `the failed load was still recorded: ${JSON.stringify(rows)}`)
})

test('a successful native load still counts the following tools', () => {
  const events = [
    call('skill', { name: 'officecli' }),
    result(false),
    call('read'),
    call('write'),
  ]
  const rows = collectSkillToolEvidence(events, { window: 8 })
  const officecli = rows.find((row) => row.skill === 'officecli')
  assert.ok(officecli, 'a successful load must open the window')
  assert.equal(officecli.tools.get('read'), 1)
  assert.equal(officecli.tools.get('write'), 1)
})

test('a failed load does not swallow the next successful one', () => {
  const events = [
    call('skill', { name: 'ghost-skill' }),
    result(true),
    call('skill', { name: 'officecli' }),
    result(false),
    call('read'),
  ]
  const rows = collectSkillToolEvidence(events, { window: 8 })
  assert.equal(rows.length, 1)
  assert.equal(rows[0].skill, 'officecli')
  assert.equal(rows[0].tools.get('read'), 1)
})
test('a failure from another tool does not cancel a pending load', () => {
  // Results interleave: the load's own result is not the next event. Cancelling
  // by position would drop a load that actually succeeded.
  const events = [
    call('skill', { name: 'officecli' }),
    { type: 'tool/result', data: { name: 'read', message: { isError: true } } },
    result(false),
    call('read'),
  ]
  const rows = collectSkillToolEvidence(events, { window: 8 })
  assert.equal(rows.length, 1, `the pending load was dropped: ${JSON.stringify(rows)}`)
  assert.equal(rows[0].skill, 'officecli')
  assert.equal(rows[0].tools.get('read'), 1)
})
