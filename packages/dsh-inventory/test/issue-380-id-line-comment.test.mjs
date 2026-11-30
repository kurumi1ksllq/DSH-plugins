// #380: an inline YAML comment after `- id:` must not corrupt the id.
//
// Patch files are user-editable YAML where comments must survive (the module's
// own comment says so, and this repo's cordis.patch.yml opens with a comment
// block inviting hand edits). `ID_LINE` captured `# ...` as part of the id, so
// `- id: gateway   # gate row` was not recognised: `definedIds` missed it (the
// layer could not be told apart, so the switch was written to the wrong patch)
// and `setPatchEnabled` appended a second override instead of updating in place.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { definedIds, setPatchEnabled } from '../lib/global-patch.js'

test('definedIds sees an id followed by an inline comment', () => {
  const text = [
    '- id: gateway   # gate row',
    '  name: gateway',
    '',
    '- id: "quoted"  # quoted too',
    '  name: quoted',
  ].join('\n')
  const ids = definedIds(text)
  assert.ok(ids.has('gateway'), `gateway missing from ${JSON.stringify([...ids])}`)
  assert.ok(ids.has('quoted'), `quoted missing from ${JSON.stringify([...ids])}`)
})

test('setPatchEnabled updates a commented override block in place', () => {
  // An override block is `{id, disabled}` only; its id line may still carry a
  // comment. Before the fix the comment became part of the id, so the block was
  // not recognised and a second override was appended instead.
  const text = '- id: gateway   # gate row\n  disabled: true\n'
  const result = setPatchEnabled(text, { id: 'gateway', enabled: true })
  assert.equal(result.changed, true)
  const occurrences = result.text.split('\n').filter((line) => /^-\s*id:\s*gateway\b/.test(line))
  assert.equal(occurrences.length, 1, 'must update in place, not append a second override')
  assert.equal(occurrences[0], '- id: gateway   # gate row', 'the comment survives')
  assert.match(result.text, /disabled: false/)
  assert.doesNotMatch(result.text, /disabled: true/)
})

test('a definition block with a commented id is still not rewritten', () => {
  // Blocks carrying name/config are definitions: the module appends an override
  // rather than rewriting them, comment intact. The fix must not change that.
  const text = '- id: gateway   # gate row\n  name: gateway\n'
  const result = setPatchEnabled(text, { id: 'gateway', enabled: false })
  assert.equal(result.changed, true)
  assert.match(result.text, /^- id: gateway {3}# gate row\n  name: gateway/m, 'the definition stays')
  assert.equal(
    result.text.split('\n').filter((line) => /^-\s*id:/.test(line)).length,
    2,
    'one override appended',
  )
})

test('an inline comment on the disabled value does not break the override shape', () => {
  const text = '- id: gateway\n  disabled: true  # switched off\n'
  const result = setPatchEnabled(text, { id: 'gateway', enabled: true })
  assert.equal(result.changed, true)
  assert.match(result.text, /disabled: false/)
  assert.equal(result.text.split('\n').filter((line) => /^-\s*id:/.test(line)).length, 1)
})

test('a # inside a quoted id is not treated as a comment', () => {
  const text = '- id: "a#b"   # real comment\n  name: a#b\n'
  const ids = definedIds(text)
  assert.ok(ids.has('a#b'), `quoted id with # lost: ${JSON.stringify([...ids])}`)
})

test("an apostrophe inside a plain scalar is not an opening quote", () => {
  const ids = definedIds("- id: it's  # comment\n  name: it's\n")
  assert.ok(ids.has("it's"), `apostrophe broke comment stripping: ${JSON.stringify([...ids])}`)
})
