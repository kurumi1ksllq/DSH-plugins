// #318: the "run me directly" guard must compare native paths, not a
// `file://` string concatenation.
//
// On POSIX the broken expression happens to match, so CI never saw it; on
// Windows it never matched and the script exited 0 without doing anything.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'

import { isInvokedDirectly } from '../lib/invoked-directly.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const argvFor = resolve(here, '..', 'bin', 'vault-sync.mjs')
const urlFor = pathToFileURL(argvFor).href

test('the pair a real run produces counts as invoked directly', () => {
  assert.equal(isInvokedDirectly({ argv1: argvFor, moduleUrl: urlFor }), true)
})

test('a different script does not count as this module', () => {
  const other = resolve(here, '..', 'bin', 'other.mjs')
  assert.equal(isInvokedDirectly({ argv1: other, moduleUrl: urlFor }), false)
})

test('a URL that is not a file URL cannot match', () => {
  assert.equal(isInvokedDirectly({ argv1: argvFor, moduleUrl: 'https://example.com/bin/vault-sync.mjs' }), false)
})

test('no arguments is not a direct invocation', () => {
  assert.equal(isInvokedDirectly({ argv1: undefined, moduleUrl: urlFor }), false)
  assert.equal(isInvokedDirectly({ argv1: argvFor, moduleUrl: undefined }), false)
})

test('a native path and its file URL name the same file on every platform', () => {
  // Derived from the checkout rather than hard-coded: on Windows this yields a
  // backslash native path against a `file:///` URL; on POSIX, the same pair.
  const native = resolve(here, '..', 'bin', 'vault-sync.mjs')
  const fileUrl = pathToFileURL(native).href
  assert.equal(isInvokedDirectly({ argv1: native, moduleUrl: fileUrl }), true)
})

test('running the script directly prints usage and exits non-zero', () => {
  // The guard is what makes the entry point run at all: with the old
  // `file://${resolve(argv[1])}` expression a Windows run exited 0 silently.
  const result = spawnSync(process.execPath, [resolve(here, '..', 'bin', 'vault-sync.mjs')], {
    encoding: 'utf8',
  })
  assert.notEqual(result.status, 0, 'a direct run must report the missing command')
  assert.match(result.stderr, /usage/, 'the entry point must print its usage line')
})
