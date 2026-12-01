// #346: the churn / over-long counters are documented as LRU but evicted by
// insertion order.
//
// `recordChurnCut` did not re-insert an existing session, so a session that was
// still being cut could be evicted in favour of one that was inserted long ago
// and never touched — and its occurrence counter restarted at 1, wiping the
// escalation text the panel had built up.

import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'

import {
  CHURN_COUNT_MAP_LIMIT,
  OVER_LONG_COUNT_MAP_LIMIT,
  churnCountBySession,
  overLongCountBySession,
  recordChurnCut,
  recordOverLongCut,
} from '../lib/governor-softcut.mjs'

before(() => {
  for (const key of [...churnCountBySession.keys()]) churnCountBySession.delete(key)
  for (const key of [...overLongCountBySession.keys()]) overLongCountBySession.delete(key)
})

after(() => {
  for (const key of [...churnCountBySession.keys()]) churnCountBySession.delete(key)
  for (const key of [...overLongCountBySession.keys()]) overLongCountBySession.delete(key)
})

function fill(map, limit, record) {
  const ids = Array.from({ length: limit }, (_, index) => `session-${index}`)
  for (const id of ids) record(id, 1)
  return ids
}

test('the churn counter evicts the least recently used, not the oldest inserted', () => {
  const ids = fill(churnCountBySession, CHURN_COUNT_MAP_LIMIT, recordChurnCut)
  assert.equal(churnCountBySession.size, CHURN_COUNT_MAP_LIMIT)

  // The oldest session is still being cut: it must move to the LRU end.
  recordChurnCut(ids[0], 2)
  recordChurnCut('session-new', 1)

  assert.equal(churnCountBySession.size, CHURN_COUNT_MAP_LIMIT, 'the map stays bounded')
  assert.equal(churnCountBySession.has(ids[0]), true, 'a session that is still being cut must survive')
  assert.equal(churnCountBySession.has(ids[1]), false, 'the least recently used session is evicted')
})

test('the over-long counter follows the same LRU rule', () => {
  const ids = fill(overLongCountBySession, OVER_LONG_COUNT_MAP_LIMIT, recordOverLongCut)
  recordOverLongCut(ids[0], 2)
  recordOverLongCut('session-new', 1)

  assert.equal(overLongCountBySession.size, OVER_LONG_COUNT_MAP_LIMIT)
  assert.equal(overLongCountBySession.has(ids[0]), true)
  assert.equal(overLongCountBySession.has(ids[1]), false)
})

test('touching a session without a turn change keeps and continues the counter', () => {
  for (const key of [...churnCountBySession.keys()]) churnCountBySession.delete(key)
  const first = recordChurnCut('keep', 5)
  const second = recordChurnCut('keep', 5)
  assert.equal(first, 1)
  assert.equal(second, 2, 'the same turn must accumulate, not reset')
})
