// #385: URL userinfo (`scheme://user:pass@host`) must not survive publication.
//
// The redaction table knows credential *shapes* and secret *keys*, but a URL
// userinfo is neither: `isSecretKey('url'/'baseURL'/'repoUrl')` is false and
// the character rules only recognise bearer/basic lines and token prefixes. A
// private plugin repo (`repoUrl: 'https://deploy:SuperSecret123@gitlab.internal/o/r.git'`)
// or an MCP `http://user:pass@proxy:8080` therefore reached the published
// manifest verbatim, while `scanForSecrets` reported nothing — the panel told
// the user "no content needs redaction" over a document that leaked a password.
//
// The fix is one shared pattern, used by both redaction and scanning, so the
// two never disagree.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { REDACTED, redactForTransport, scanForSecrets } from '../lib/redact.js'

const PASSWORDS = ['SuperSecret123', 'hunter2pass', 'p4ssw0rd']

function assertNoUserinfo(serialised) {
  for (const password of PASSWORDS) {
    assert.ok(
      !serialised.includes(password),
      `plaintext userinfo survived: ${serialised}`,
    )
  }
}

const DOC = {
  url: 'http://alice:SuperSecret123@proxy.internal:8080/v1',
  args: ['--endpoint', 'https://bob:hunter2pass@api.example.com/x'],
  baseURL: 'https://carol:p4ssw0rd@llm.example.com/v1',
}

test('a URL userinfo is replaced, the host and path survive', () => {
  const out = redactForTransport(DOC)
  assert.equal(out.url, `http://${REDACTED}@proxy.internal:8080/v1`)
  assert.equal(out.args[1], `https://${REDACTED}@api.example.com/x`)
  assert.equal(out.baseURL, `https://${REDACTED}@llm.example.com/v1`)
  for (const value of Object.values(out)) assertNoUserinfo(JSON.stringify(value))
})

test('a URL without userinfo is untouched', () => {
  const out = redactForTransport({ url: 'https://gitlab.internal/o/repo.git', note: 'plain' })
  assert.equal(out.url, 'https://gitlab.internal/o/repo.git')
  assert.equal(out.note, 'plain')
})

test('a username-only URL (ssh clone) is not redacted', () => {
  // `ssh://git@github.com/o/r.git` is an ordinary clone target: its user is not
  // a credential, and replacing it would break the published repo address.
  const url = 'ssh://git@github.com/o/r.git'
  assert.equal(redactForTransport({ repoUrl: url }).repoUrl, url)
  assert.deepEqual(scanForSecrets({ repoUrl: url }), [])

  // A password-only userinfo (`:pass`) IS a credential and must go.
  assert.equal(
    redactForTransport({ url: 'redis://:onlypass@cache:6379' }).url,
    `redis://${REDACTED}@cache:6379`,
  )
})

test('a @ inside a query string is not read as userinfo', () => {
  // The lookahead must not fire on `https://host?x=a@b`: that URL carries no
  // credentials, and redacting it would corrupt a working URL.
  const out = redactForTransport({ url: 'https://api.example.com/v1?from=alice@example.com' })
  assert.equal(out.url, 'https://api.example.com/v1?from=alice@example.com')
  const found = scanForSecrets({ url: 'https://api.example.com/v1?from=alice@example.com' })
  assert.equal(found.length, 0)
})

test('scanForSecrets counts the URLs the rewriter changes', () => {
  const found = scanForSecrets(DOC)
  // Redaction changes three values, so scanning must report three: a scan that
  // stays silent is exactly the defect that hid the leak (#385).
  assert.equal(found.length, 3)
  assert.deepEqual(
    found.map((hit) => hit.path),
    ['url', 'args[1]', 'baseURL'],
  )
  for (const hit of found) assertNoUserinfo(hit.preview)
})
