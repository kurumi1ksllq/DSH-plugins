// #319: a leftover `master.key.new` must not break every later rotation.
//
// `rotateKey` stages the fresh key as `master.key.new` and writes it with the
// exclusive `wx` flag. A crash (or a Windows EPERM/EBUSY) between the write and
// the rename leaves the file behind, and from then on each rotation throws
// `EEXIST` forever — the panel shows a 500 and the CLI the raw error, until
// someone deletes the file by hand. `vault.json.new` already has this cleanup
// (#289); the key's staged file needs the same.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { createVaultStore } from '../lib/vault-store.js'

function tempDir() {
  return mkdtempSync(join(tmpdir(), 'vault-rotate-319-'))
}

test('a leftover master.key.new does not block rotation', () => {
  const dir = tempDir()
  try {
    const store = createVaultStore(dir)
    store.set('a', { secret: 'alpha' })
    // Simulate the crash between the staging write and the rename.
    writeFileSync(join(dir, 'master.key.new'), 'leftover\n')

    store.rotateKey()

    // The staged file is consumed and the key actually changed.
    assert.equal(existsSync(join(dir, 'master.key.new')), false, 'rotation must clean its staging file')
    // The old credential still reads back — the re-seal worked with the new key.
    assert.equal(store.reveal('a').secret, 'alpha')
    // And the key on disk is the new one, not the leftover.
    assert.notEqual(readFileSync(join(dir, 'master.key'), 'utf8'), 'leftover\n')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('rotation still works when nothing is left behind', () => {
  const dir = tempDir()
  try {
    const store = createVaultStore(dir)
    store.set('a', { secret: 'alpha' })
    assert.equal(store.rotateKey(), 1)
    assert.equal(store.reveal('a').secret, 'alpha')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
