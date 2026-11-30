// #369 review: a token carried as a URL query parameter must be redacted.
//
// The gitee repo probe authenticates with `?access_token=…`. The redaction layer
// had no rule for query parameters, so the URL (handed to `fetchImpl` and
// available to any logging around the read) stayed in clear text.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { redactString } from '../lib/redact.js'

test('a query-string token is redacted and the parameter name survives', () => {
  const url = 'https://gitee.com/api/v5/repos/o/r?access_token=secrettoken123'
  const redacted = redactString(url)
  assert.doesNotMatch(redacted, /secrettoken123/)
  assert.match(redacted, /access_token=<REDACTED>/, 'the parameter name must stay readable')
  assert.match(redacted, /repos\/o\/r/, 'the endpoint must survive')
})

test('ordinary query parameters are untouched', () => {
  const url = 'https://host/path?ref=dev&page=2&format=json'
  assert.equal(redactString(url), url)
})
