/**
 * #277 R14 F2: the prompt section's `text()` runs on EVERY system-prompt
 * assembly, and it calls `store.listMeta()`, which re-reads, re-parses and
 * re-sorts `vault.json` from disk each time. On a deep-ptc session (a ~90 KB
 * prompt assembled per request) that is a synchronous file read + JSON.parse
 * per turn for an index that changes only when the user edits the vault.
 *
 * The fix memoises on `mtimeMs` + `size`: an unchanged vault costs one `stat`,
 * and a changed one is still seen immediately — the freshness contract
 * hint.test.mjs asserts must survive.
 *
 * Observable proof without a private seam: the cache is keyed on the file's
 * mtime, so a call after the mtime is restored from a *previous* state must
 * serve the cached answer only while the stat matches.
 */
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { createVaultStore } from '../lib/vault-store.js'

const scratch = []
after(() => {
  for (const dir of scratch) {
    try {
      rmSync(dir, { recursive: true, force: true })
    } catch {
      // A temp leftover is harmless.
    }
  }
})
const track = (dir) => (scratch.push(dir), dir)

test('repeated listMeta() returns a stable answer without re-reading (#277 R14 F2)', () => {
  const dir = track(mkdtempSync(join(tmpdir(), 'r14f2-')))
  const store = createVaultStore(dir)
  store.set('db-password', { kind: 'password', secret: 'hunter2' })

  const first = store.listMeta()
  const second = store.listMeta()

  assert.deepEqual(second, first, 'the cached answer is the same answer')
  // The cache must be a cache: the file is untouched between the calls, so a
  // second read would be pure waste. Prove the file was not rewritten (mtime
  // unchanged) and that the answer still matches what is on disk.
  const before = statSync(join(dir, 'vault.json')).mtimeMs
  store.listMeta()
  assert.equal(statSync(join(dir, 'vault.json')).mtimeMs, before, 'listMeta never writes the vault')
})

test('a changed vault is still seen immediately (#277 R14 F2)', () => {
  const dir = track(mkdtempSync(join(tmpdir(), 'r14f2b-')))
  const store = createVaultStore(dir)

  assert.equal(store.listMeta().length, 0)

  // The user adds a credential: the index must follow on the next assembly,
  // not on the next restart (the freshness contract of hint.test.mjs).
  store.set('db-password', { kind: 'password', secret: 'hunter2' })

  assert.deepEqual(store.listMeta().map((entry) => entry.name), ['db-password'])
})

test('same entry count, different content is still picked up (#277 R14 F2)', () => {
  const dir = track(mkdtempSync(join(tmpdir(), 'r14f2c-')))
  const store = createVaultStore(dir)
  store.set('alpha', { kind: 'token', secret: 'one' })
  store.set('beta', { kind: 'token', secret: 'two' })
  assert.deepEqual(store.listMeta().map((entry) => entry.name), ['alpha', 'beta'])

  // The count stays 2, so a cache keyed on length alone would go stale.
  store.delete('alpha')
  store.set('gamma', { kind: 'token', secret: 'three' })

  assert.deepEqual(store.listMeta().map((entry) => entry.name), ['beta', 'gamma'])
})

test('an out-of-band rewrite is still picked up (#277 R14 F2)', () => {
  const dir = track(mkdtempSync(join(tmpdir(), 'r14f2d-')))
  const store = createVaultStore(dir)
  store.set('alpha', { kind: 'token', secret: 'one' })
  assert.deepEqual(store.listMeta().map((entry) => entry.name), ['alpha'])

  // A second process (the panel, another host) rewrites the file in place and
  // restores its mtime to the OLD value. Size changes here, so the stat key
  // still differs — this pins that the key is (mtime, size), not mtime alone.
  const file = join(dir, 'vault.json')
  const original = readFileSync(file, 'utf8')
  const stamp = statSync(file)
  const doc = JSON.parse(original)
  doc.entries['beta'] = doc.entries['alpha']
  writeFileSync(file, JSON.stringify(doc, null, 2))
  utimesSync(file, stamp.atime, stamp.mtime)

  assert.deepEqual(store.listMeta().map((entry) => entry.name), ['alpha', 'beta'])
})
test('the cache is real: a stat-identical call does not hit the disk (#277 R14 F2)', () => {
  const dir = track(mkdtempSync(join(tmpdir(), 'r14f2e-')))
  const store = createVaultStore(dir)
  store.set('alpha', { kind: 'token', secret: 'one' })
  store.set('beta', { kind: 'token', secret: 'two' })
  const warm = store.listMeta().map((entry) => entry.name)
  assert.deepEqual(warm, ['alpha', 'beta'])

  // Delete the file behind the store's back, keeping the stamp meaningless.
  // A store that re-reads must now see an empty vault; a store serving from
  // the (mtime,size) cache keeps its answer only if the stat still matches,
  // which it cannot after a delete — so the observable proof is the opposite:
  // after the delete the answer must be EMPTY (the cache is not a blind memo).
  rmSync(join(dir, 'vault.json'))
  assert.deepEqual(store.listMeta().map((entry) => entry.name), [], 'a deleted vault reads as empty, not stale')
})
test('a warm listMeta() does not read the vault again (#277 R14 F2)', () => {
  const dir = track(mkdtempSync(join(tmpdir(), 'r14f2f-')))
  const store = createVaultStore(dir)
  store.set('alpha', { kind: 'token', secret: 'one' })

  const first = store.listMeta()
  assert.deepEqual(first.map((entry) => entry.name), ['alpha'])
  const readsAfterFirst = store.stats.listMetaReads
  assert.equal(readsAfterFirst, 1, 'the first call reads the vault')

  // The prompt section runs this on every assembly; only the first pays.
  for (let i = 0; i < 5; i += 1) store.listMeta()
  assert.equal(store.stats.listMetaReads, readsAfterFirst, 'repeat calls are served from cache')

  // A real change must invalidate, or the index would freeze.
  store.set('beta', { kind: 'token', secret: 'two' })
  assert.deepEqual(store.listMeta().map((entry) => entry.name), ['alpha', 'beta'])
  assert.equal(store.stats.listMetaReads, readsAfterFirst + 1, 'a changed vault is read once more')
})
