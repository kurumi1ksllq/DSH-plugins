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

const call = (name, args = {}, callId = null) => ({
  type: 'tool/call',
  data: { name, arguments: JSON.stringify(args), ...(callId !== null ? { callId } : {}) },
})
const result = (failed = false, { name = 'skill', callId = null } = {}) => ({
  type: 'tool/result',
  data: { name, message: { isError: failed, ...(callId !== null ? { toolCallId: callId } : {}) } },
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

test('a success result may arrive after sibling failures (interleaved batch)', () => {
  // One assistant message fans out several calls; results return in completion
  // order, not call order. Cancelling by position dropped a load that worked.
  const events = [
    call('skill', { name: 'officecli' }, 'c1'),
    result(true, { name: 'read' }), // a sibling tool failed first
    result(false, { name: 'skill', callId: 'c1' }), // the load itself succeeded
    call('read'),
  ]
  const rows = collectSkillToolEvidence(events, { window: 8 })
  assert.equal(rows.length, 1, `the pending load was dropped: ${JSON.stringify(rows)}`)
  assert.equal(rows[0].skill, 'officecli')
  assert.equal(rows[0].tools.get('read'), 1)
})

test('a load whose failure lands after a sibling tool call stays out', () => {
  // The failure result arrives late: the load must not have opened a window.
  const events = [
    call('skill', { name: 'ghost' }, 'c2'),
    call('read'),
    result(true, { name: 'skill', callId: 'c2' }),
    call('write'),
  ]
  const rows = collectSkillToolEvidence(events, { window: 8 })
  assert.deepEqual(rows, [], `the failed load leaked a row: ${JSON.stringify(rows)}`)
})
