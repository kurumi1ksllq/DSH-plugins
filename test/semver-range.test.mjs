// Contract tests for scripts/lib/semver-range.mjs.
//
// Rule 1 of check-bundle-versions.mjs is only as trustworthy as this matcher: a
// permissive one lets a declaration through that the host rejects. Each case
// names the npm SemVer outcome it pins, so a regression here is visible as a
// wrong answer rather than as a silently weaker gate.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isValidRange, satisfies } from '../scripts/lib/semver-range.mjs'

test('caret accepts the floor itself, including its prerelease', () => {
  assert.equal(satisfies('0.3.0-rc.1', '^0.3.0-rc.1'), true)
  assert.equal(satisfies('0.3.0', '^0.3.0-rc.1'), true)
  assert.equal(satisfies('0.3.7', '^0.3.0-rc.1'), true)
})

test('caret rejects a floor above the candidate', () => {
  assert.equal(satisfies('0.3.0-rc.1', '^0.3.1'), false)
  assert.equal(satisfies('0.3.0-rc.1', '^0.3.0-rc.2'), false)
  assert.equal(satisfies('0.3.0-rc.1', '>=0.3.1'), false)
  assert.equal(satisfies('0.3.0-rc.1', '~0.3.1'), false)
})

test('caret stops at the next minor on 0.x', () => {
  assert.equal(satisfies('0.2.9', '^0.2.0'), true)
  assert.equal(satisfies('0.3.0', '^0.2.0'), false)
})

test('a prerelease candidate needs a comparator on its own tuple', () => {
  // npm: `0.3.1-rc.1` is NOT in `^0.3.0-rc.1` — the comparator tuples are
  // 0.3.0 / 0.4.0, so no comparator shares 0.3.1.
  assert.equal(satisfies('0.3.1-rc.1', '^0.3.0-rc.1'), false)
  assert.equal(satisfies('0.3.0-rc.1', '^0.3.0-rc.1'), true)
})

test('bounded intervals honour both ends', () => {
  assert.equal(satisfies('0.2.99', '>=0.2.2-rc.2 <0.3.0-0'), true)
  assert.equal(satisfies('0.2.0', '>=0.2.2-rc.2 <0.3.0-0'), false)
  assert.equal(satisfies('0.3.0-rc.1', '>=0.2.2-rc.2 <0.3.0-0'), false)
})

test('alternatives are OR-ed', () => {
  assert.equal(satisfies('0.3.0-rc.1', '^0.2.0 || ^0.3.0-rc.1'), true)
  assert.equal(satisfies('0.3.0-rc.1', '^0.1.0 || ^0.2.0'), false)
})

test('wildcards cover releases but not prereleases, per npm', () => {
  // npm: `*` has no comparator carrying a prerelease, so a prerelease candidate
  // is excluded. That matters here — a bundle declaring `*` is still skipped by
  // a prerelease runtime, and rule 1 must report it rather than call it fine.
  assert.equal(satisfies('0.2.0', '*'), true)
  assert.equal(satisfies('0.3.0-rc.1', '*'), false)
  assert.equal(satisfies('0.2.99', 'x'), true)
})

test('unparseable text is not a usable range', () => {
  assert.equal(isValidRange('latest'), false)
  assert.equal(isValidRange('^0.3.0-rc.1'), true)
  assert.equal(satisfies('0.3.0-rc.1', 'latest'), false)
})
