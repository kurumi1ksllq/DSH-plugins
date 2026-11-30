// #339: a placeholder that is not an OWN key of `vars` must be removed.
//
// The template contract says "unknown placeholders are removed", but the lookup
// was `vars[name]`, so `constructor`, `toString`, `__proto__`, `valueOf` and
// `hasOwnProperty` were found on Object.prototype and stringified into the URL /
// headers / body as function source — a typo in a custom adapter template became
// `function Object() { [native code] }` in the request.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { fillTemplateVars } from '../lib/template.mjs'

const vars = { query: 'hello', key: 'k-1', limit: '5' }

test('placeholders inherited from Object.prototype are unknown and removed', () => {
  for (const name of ['constructor', 'toString', 'valueOf', '__proto__', 'hasOwnProperty', 'isPrototypeOf']) {
    assert.equal(
      fillTemplateVars(`a${'${'}${name}}b`, vars),
      'ab',
      `${name} must be treated as an unknown placeholder`,
    )
  }
})

test('a typo is still removed and a real placeholder still fills', () => {
  assert.equal(fillTemplateVars('q=${query}&nope=${nosuchvar}', vars), 'q=hello&nope=')
  assert.equal(fillTemplateVars('k=${key}&l=${limit}', vars), 'k=k-1&l=5')
})

test('a var value that looks like a replacement pattern is inserted literally', () => {
  // Regression guard for #271 F2: the callback form must keep `$&`/`$'` literal.
  assert.equal(fillTemplateVars('q=${query}', { query: 'a$&b' }), 'q=a$&b')
})
