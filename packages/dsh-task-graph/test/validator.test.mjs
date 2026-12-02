// Validator: the seven rules (docs/plan-task-graph.md §7.1).
// Each rule has a positive case (passes) and a negative case (rejected with a
// specific error). Pure code, zero LLM -- no private symbols, only the public
// validatePlan contract and its output.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { validatePlan } from '../lib/validator.mjs'
import { DEFAULT_MAX_UNITS, MIN_PROMPT_CHARS } from '../lib/plan-schema.mjs'

/** A minimal valid unit. */
function unit(id, deps = [], extra = {}) {
  return {
    id,
    title: 'title ' + id,
    prompt: '这是一个足够长的自包含指令,用于完成单元 ' + id + ' 的工作。',
    deps,
    acceptance: '单元 ' + id + ' 的验收标准。',
    ...extra,
  }
}

/** A minimal valid plan. */
function plan(units, waves) {
  return { units, waves }
}

test('a well-formed plan passes all seven rules', () => {
  const units = [unit('a'), unit('b', ['a']), unit('c', ['a'])]
  const waves = [['a'], ['b', 'c']]
  const verdict = validatePlan(plan(units, waves))
  assert.equal(verdict.ok, true)
  assert.deepEqual(verdict.errors, [])
})

// Rule 1: deps reference existing ids.
test('rule 1: a dep pointing at a missing id is rejected', () => {
  const units = [unit('a'), unit('b', ['nope'])]
  const waves = [['a'], ['b']]
  const verdict = validatePlan(plan(units, waves))
  assert.equal(verdict.ok, false)
  assert.ok(verdict.errors.some((e) => e.includes('does not exist')))
})

test('rule 1: a plan with no dangling deps passes this rule', () => {
  const units = [unit('a'), unit('b', ['a'])]
  const waves = [['a'], ['b']]
  const verdict = validatePlan(plan(units, waves))
  assert.equal(verdict.ok, true)
})

// Rule 2: no cycle.
test('rule 2: a dependency cycle is rejected', () => {
  const units = [unit('a', ['b']), unit('b', ['a'])]
  const waves = [['a', 'b']]
  const verdict = validatePlan(plan(units, waves))
  assert.equal(verdict.ok, false)
  assert.ok(verdict.errors.some((e) => e.includes('cycle')))
})

test('rule 2: a longer cycle is rejected too', () => {
  const units = [unit('a', ['c']), unit('b', ['a']), unit('c', ['b'])]
  const waves = [['a'], ['b'], ['c']]
  const verdict = validatePlan(plan(units, waves))
  assert.equal(verdict.ok, false)
  assert.ok(verdict.errors.some((e) => e.includes('cycle')))
})

// Rule 3: waves consistent with deps.
test('rule 3: a unit whose dep is in the same wave is rejected', () => {
  const units = [unit('a'), unit('b', ['a'])]
  const waves = [['a', 'b']]
  const verdict = validatePlan(plan(units, waves))
  assert.equal(verdict.ok, false)
  assert.ok(verdict.errors.some((e) => e.includes('same wave')))
})

test('rule 3: a unit whose dep is in a LATER wave is rejected', () => {
  const units = [unit('a', ['b']), unit('b')]
  const waves = [['a'], ['b']]
  const verdict = validatePlan(plan(units, waves))
  assert.equal(verdict.ok, false)
  assert.ok(verdict.errors.some((e) => e.includes('not in an earlier wave')))
})

test('rule 3: deps all in earlier waves passes', () => {
  const units = [unit('a'), unit('b', ['a']), unit('c', ['a', 'b'])]
  const waves = [['a'], ['b'], ['c']]
  const verdict = validatePlan(plan(units, waves))
  assert.equal(verdict.ok, true)
})

// Rule 4: waves cover all units, no duplicates.
test('rule 4: a unit missing from every wave is rejected', () => {
  const units = [unit('a'), unit('b')]
  const waves = [['a']]
  const verdict = validatePlan(plan(units, waves))
  assert.equal(verdict.ok, false)
  assert.ok(verdict.errors.some((e) => e.includes('not covered')))
})

test('rule 4: a unit in two waves is rejected', () => {
  const units = [unit('a'), unit('b')]
  const waves = [['a'], ['a', 'b']]
  const verdict = validatePlan(plan(units, waves))
  assert.equal(verdict.ok, false)
  assert.ok(verdict.errors.some((e) => e.includes('more than one wave')))
})

test('rule 4: every unit in exactly one wave passes', () => {
  const units = [unit('a'), unit('b')]
  const waves = [['a'], ['b']]
  const verdict = validatePlan(plan(units, waves))
  assert.equal(verdict.ok, true)
})

// Rule 5: prompt/acceptance non-empty, prompt length threshold.
test('rule 5: an empty prompt is rejected', () => {
  const units = [unit('a', [], { prompt: '' })]
  const waves = [['a']]
  const verdict = validatePlan(plan(units, waves))
  assert.equal(verdict.ok, false)
  assert.ok(verdict.errors.some((e) => e.includes('prompt is empty')))
})

test('rule 5: a too-short prompt is rejected', () => {
  const short = 'a'.repeat(MIN_PROMPT_CHARS - 1)
  const units = [unit('a', [], { prompt: short })]
  const waves = [['a']]
  const verdict = validatePlan(plan(units, waves))
  assert.equal(verdict.ok, false)
  assert.ok(verdict.errors.some((e) => e.includes('shorter than')))
})

test('rule 5: an empty acceptance is rejected', () => {
  const units = [unit('a', [], { acceptance: '' })]
  const waves = [['a']]
  const verdict = validatePlan(plan(units, waves))
  assert.equal(verdict.ok, false)
  assert.ok(verdict.errors.some((e) => e.includes('acceptance is empty')))
})

// Rule 6: unit count cap.
test('rule 6: more than maxUnits is rejected', () => {
  const units = Array.from({ length: DEFAULT_MAX_UNITS + 1 }, (_, i) => unit('u' + i))
  const waves = [units.map((u) => u.id)]
  const verdict = validatePlan(plan(units, waves), { maxUnits: DEFAULT_MAX_UNITS })
  assert.equal(verdict.ok, false)
  assert.ok(verdict.errors.some((e) => e.includes('exceeds maxUnits')))
})

test('rule 6: exactly maxUnits passes', () => {
  const units = Array.from({ length: DEFAULT_MAX_UNITS }, (_, i) => unit('u' + i))
  const waves = [units.map((u) => u.id)]
  const verdict = validatePlan(plan(units, waves), { maxUnits: DEFAULT_MAX_UNITS })
  assert.equal(verdict.ok, true)
})

// Rule 7: same-file units need a dependency edge.
test('rule 7: two units touching one file with no edge are rejected', () => {
  const units = [unit('a', [], { files: ['shared.md'] }), unit('b', [], { files: ['shared.md'] })]
  const waves = [['a', 'b']]
  const verdict = validatePlan(plan(units, waves))
  assert.equal(verdict.ok, false)
  assert.ok(verdict.errors.some((e) => e.includes('no dependency edge')))
})

test('rule 7: two units touching one file WITH an edge pass', () => {
  const units = [unit('a', [], { files: ['shared.md'] }), unit('b', ['a'], { files: ['shared.md'] })]
  const waves = [['a'], ['b']]
  const verdict = validatePlan(plan(units, waves))
  assert.equal(verdict.ok, true)
})

test('rule 7: units on distinct files pass without edges', () => {
  const units = [unit('a', [], { files: ['a.md'] }), unit('b', [], { files: ['b.md'] })]
  const waves = [['a', 'b']]
  const verdict = validatePlan(plan(units, waves))
  assert.equal(verdict.ok, true)
})

// Multi-error: a plan can fail several rules at once.
test('a plan failing several rules reports every error', () => {
  const units = [
    unit('a', ['ghost']),          // rule 1
    unit('b', ['a']),              // ok
  ]
  const waves = [['a', 'b']]       // rule 3 (b depends on a in same wave)
  const verdict = validatePlan(plan(units, waves))
  assert.equal(verdict.ok, false)
  assert.ok(verdict.errors.length >= 2)
})

// Reverse-validation: the validator must actually reject a broken plan. If the
// validator were a stub that always returned ok, the negative cases above fail.
test('reverse: a deliberately broken plan is NOT accepted', () => {
  const units = [unit('a', ['b']), unit('b', ['a'])]
  assert.equal(validatePlan(plan(units, [['a', 'b']])).ok, false)
})
