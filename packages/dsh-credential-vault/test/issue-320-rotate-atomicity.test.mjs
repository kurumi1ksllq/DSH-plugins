// #320: a failed rotation must not leave memory and disk disagreeing about the
// master key.
//
// `rotateKey` swaps `master.key` on disk and only afterwards commits the vault
// rename. If that later step fails, the function threw — but the process kept
// the OLD key while the disk held the NEW one: it kept writing with a key that
// no longer matched, and the next start's recovery then overwrote those writes
// with the staged snapshot, silently dropping them.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { createVaultStore, rotateTestHooks } from '../lib/vault-store.js'

function tempDir() {
  return mkdtempSync(join(tmpdir(), 'vault-rotate-320-'))
}

test('a failure after the key swap rolls the key back and clears the staging', () => {
  const dir = tempDir()
  try {
    const store = createVaultStore(dir)
    store.set('a', { secret: 'alpha' })
    const originalKey = readFileSync(join(dir, 'master.key'), 'utf8')

    rotateTestHooks.failAfterKeySwap = true
    try {
      assert.throws(() => store.rotateKey(), /rotation aborted/)
    } finally {
      rotateTestHooks.failAfterKeySwap = false
    }

    // The disk key is the one we started with, not the fresh one.
    assert.equal(readFileSync(join(dir, 'master.key'), 'utf8'), originalKey, 'disk key must be rolled back')
    // The staged files are gone — a later rotation (or recovery) sees one state.
    assert.equal(existsSync(join(dir, 'master.key.new')), false)
    assert.equal(existsSync(join(dir, 'master.key.bak')), false)
    assert.equal(existsSync(join(dir, 'vault.json.new')), false)
    // The in-memory key never moved, so it matches the disk again and writes
    // still work with the key that is actually on disk.
    store.set('b', { secret: 'beta' })
    assert.equal(store.reveal('a').secret, 'alpha')
    assert.equal(store.reveal('b').secret, 'beta')

    // A later rotation completes normally.
    assert.equal(store.rotateKey(), 2)
    assert.notEqual(readFileSync(join(dir, 'master.key'), 'utf8'), originalKey)
    assert.equal(store.reveal('a').secret, 'alpha')
    // The previous key must not stay behind: a plaintext copy that unseals every
    // historical ciphertext is exactly the material a vault should not keep.
    assert.equal(existsSync(join(dir, 'master.key.bak')), false, 'the key backup must be removed after success')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
