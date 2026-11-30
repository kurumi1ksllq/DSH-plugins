// #318: the "run me directly" guard must compare native paths, not a
// `file://` string concatenation.
//
// On POSIX the broken expression happens to match, so CI never saw it; on
// Windows it never matched and the script exited 0 without doing anything.

import { test } from 'node:test'
import assert from 'node:assert/strict'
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

test('the Windows-style pair (native path vs file URL) matches', { skip: process.platform !== 'win32' ? 'Windows only' : false }, () => {
  const winPath = ['E:', 'Project-hub', 'DSH-plugins', 'packages', 'dsh-credential-vault', 'bin', 'vault-sync.mjs'].join('\\')
  const winUrl = 'file:///E:/Project-hub/DSH-plugins/packages/dsh-credential-vault/bin/vault-sync.mjs'
  assert.equal(isInvokedDirectly({ argv1: winPath, moduleUrl: winUrl }), true)
})

test('the POSIX-style pair matches', { skip: process.platform === 'win32' ? 'POSIX only' : false }, () => {
  assert.equal(
    isInvokedDirectly({
      argv1: '/home/u/proj/bin/vault-sync.mjs',
      moduleUrl: 'file:///home/u/proj/bin/vault-sync.mjs',
    }),
    true,
  )
})
