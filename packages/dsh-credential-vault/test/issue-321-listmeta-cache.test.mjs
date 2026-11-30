// #321: the listMeta() cache key must not collide on a same-size rewrite.
//
// The cache was keyed by (mtimeMs, size). A rewrite that keeps the byte size and
// either lands on a coarse timestamp or replays the old mtime (utimes) produced
// the SAME key, so the prompt index kept serving the previous contents for as
// long as the vault was not otherwise touched.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { createVaultStore } from '../lib/vault-store.js'

function withStore(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'vault-321-'))
  try {
    return fn(dir, createVaultStore(dir))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

// Windows: the change time comes from a coarse system clock, so two utimes calls
// can land on the same ctime — the collision this test forces cannot be produced
// there. The stat key is best-effort on such filesystems; in-process writes are
// covered by explicit cache invalidation instead (see vault-store.js).
test('a same-size rewrite with a replayed mtime invalidates the cache', { skip: process.platform === 'win32' ? 'ctime granularity on Windows' : false }, () => {
  withStore((dir, store) => {
    store.set('alpha', { kind: 'api-key', secret: 'secret-value' })
    const file = join(dir, 'vault.json')
    // Pin the timestamp first: a coarse or replayed mtime is exactly the
    // condition the old (mtimeMs, size) key cannot tell apart.
    const fixed = new Date('2026-11-01T00:00:00.000Z')
    utimesSync(file, fixed, fixed)
    const before = store.listMeta()
    assert.deepEqual(before.map((row) => row.name), ['alpha'])

    const text = readFileSync(file, 'utf8')
    const doc = JSON.parse(text)
    // Rename the entry: the document keeps the exact same byte length.
    doc.entries.alpHa = doc.entries.alpha
    delete doc.entries.alpha
    const rewritten = JSON.stringify(doc, null, 2) + '\n'
    assert.equal(Buffer.byteLength(rewritten), Buffer.byteLength(text), 'the test needs a same-size rewrite')
    writeFileSync(file, rewritten)
    // Replay the old mtime: (mtimeMs, size) now describes a file that DID change.
    utimesSync(file, fixed, fixed)

    const after = store.listMeta()
    assert.deepEqual(after.map((row) => row.name), ['alpHa'], 'the cache must see the rewritten vault')
  })
})
