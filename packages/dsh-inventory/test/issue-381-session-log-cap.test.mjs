// #381: refuse an oversized session log BEFORE reading it, and name the real limit.
//
// `readSessionEvents` read the whole file and only then compared its length to
// `maxBytes`: a 512 MB log cost 512 MB of heap and a synchronous read before
// being refused, which is exactly the accident the comment above it describes.
// The error also hard-coded the constant, so a caller passing `maxBytes: 1024`
// was told "exceeds 536870912 bytes".

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, openSync, closeSync, ftruncateSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { readSessionEvents } from '../lib/decode-session.js'

const scratch = []
after(() => {
  for (const dir of scratch) {
    try { rmSync(dir, { recursive: true, force: true }) } catch { /* held handle */ }
  }
})

/** A sparse file of `size` bytes — no memory spent creating it. */
function sparseFile(size) {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-381-'))
  scratch.push(dir)
  const file = join(dir, 'session.v4.jsonl')
  const fd = openSync(file, 'w')
  try { ftruncateSync(fd, size) } finally { closeSync(fd) }
  return file
}

test('an oversized log is refused and the error names the caller limit', () => {
  const file = sparseFile(2 * 1024 * 1024)
  assert.throws(
    () => readSessionEvents(file, { maxBytes: 1024 }),
    (error) => error.code === 'SESSION_TOO_LARGE' && /exceeds 1024 bytes/.test(error.message),
    'the message must state the limit that was actually applied',
  )
})

test('a small log under the limit is decoded normally', () => {
  const file = sparseFile(0)
  const result = readSessionEvents(file, { maxBytes: 1024 })
  assert.equal(result.events.length, 0)
})
