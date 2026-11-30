// #322: one non-object entry must not take the whole panel down.
//
// `list()` and `listMeta()` promise that a damaged entry degrades to `corrupt`
// (preview/id null) while every healthy entry keeps working. A `null` entry —
// hand-edited vault.json, or an external merge — used to throw a TypeError that
// the API turned into a 500, so the entire credentials panel failed to open.
// `readVault` also accepted an ARRAY under `entries` (`typeof [] === 'object'`),
// which then produced the same crash and silently looked like "no entries".

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { createVaultStore } from '../lib/vault-store.js'

function withDir(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'vault-322-'))
  return Promise.resolve(fn(dir)).finally(() => rmSync(dir, { recursive: true, force: true }))
}

/** A real entry (so the healthy row has a decryptable preview) plus broken ones. */
function seed(dir) {
  const store = createVaultStore(dir)
  store.set('healthy', { kind: 'api-key', secret: 'healthy-secret-value' })
  const doc = JSON.parse(readFileSync(join(dir, 'vault.json'), 'utf8'))
  doc.entries.broken = null
  writeFileSync(join(dir, 'vault.json'), JSON.stringify(doc))
}

test('list() degrades a non-object entry to corrupt instead of throwing', async () => {
  await withDir((dir) => {
    seed(dir)
    const store = createVaultStore(dir)
    const rows = store.list()
    assert.equal(rows.length, 2)
    const healthy = rows.find((row) => row.name === 'healthy')
    const broken = rows.find((row) => row.name === 'broken')
    assert.ok(healthy.preview, 'the healthy entry keeps its masked preview')
    assert.equal(healthy.corrupt, false)
    assert.equal(broken.preview, null)
    assert.equal(broken.corrupt, true, 'the damaged entry must be flagged corrupt')
  })
})

test('listMeta() degrades a non-object entry instead of throwing', async () => {
  await withDir((dir) => {
    seed(dir)
    const store = createVaultStore(dir)
    const rows = store.listMeta()
    assert.equal(rows.length, 2)
    const broken = rows.find((row) => row.name === 'broken')
    assert.equal(broken.id, null)
    assert.equal(broken.hasSecret, false)
    assert.equal(broken.kind, 'other')
  })
})

test('readVault refuses an array under entries', async () => {
  await withDir((dir) => {
    writeFileSync(join(dir, 'vault.json'), JSON.stringify({ version: 3, entries: [] }))
    assert.throws(
      () => createVaultStore(dir).list(),
      /has no entries object/,
      'an array entries value is a corrupt vault, not an empty one',
    )
  })
})

test('rotateKey() survives a non-object entry instead of answering 500', async () => {
  await withDir((dir) => {
    seed(dir)
    const store = createVaultStore(dir)
    assert.doesNotThrow(() => store.rotateKey())
    // The healthy entry was re-sealed under the new key and still decrypts.
    const healthy = store.get('healthy')
    assert.ok(healthy.preview, 'the healthy entry survives the rotation')
    assert.equal(store.list().find((row) => row.name === 'broken').corrupt, true)
  })
})
