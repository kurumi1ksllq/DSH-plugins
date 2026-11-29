import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { zstdCompressSync } from 'node:zlib'

import { decodeSessionBuffer, parseSessionEvents, readSessionEvents } from '../lib/decode-session.js'

// #145: every scratch directory this file makes is registered and removed at the
// end of the run. Leaving them behind accumulated hundreds of dsh-* trees in the
// OS temp dir on every full test run.
const scratchRegistry = []
after(() => {
  for (const dir of scratchRegistry) {
    try {
      rmSync(dir, { recursive: true, force: true })
    } catch {
      // Windows may still hold a handle; a temp leftover is harmless.
    }
  }
})

/** Register a directory for cleanup at the end of the run. */
function track(dir) {
  scratchRegistry.push(dir)
  return dir
}

const line = (o) => JSON.stringify(o) + '\n'

test('decodes multi-frame zstd written one frame per append', () => {
  const events = [
    { type: 'session', version: 4, id: 's1' },
    { type: 'tool/call', seq: 1, data: { name: 'read' } },
    { type: 'tool/result', seq: 2, data: {} },
  ]
  const buf = Buffer.concat(events.map((e) => zstdCompressSync(Buffer.from(line(e), 'utf8'))))

  const { text, frames } = decodeSessionBuffer(buf)
  assert.equal(frames, 3)
  assert.match(text, /tool\/call/)

  const parsed = parseSessionEvents(text)
  assert.equal(parsed.badLines, 0)
  assert.deepEqual(parsed.events.map((e) => e.type), ['session', 'tool/call', 'tool/result'])
})

test('reads a plain jsonl session and skips malformed lines', () => {
  const dir = track(mkdtempSync(join(tmpdir(), 'inv-decode-')))
  const file = join(dir, 'session.v4.jsonl')
  writeFileSync(file, line({ type: 'session' }) + 'not-json\n' + line({ type: 'tool/call', seq: 1, data: { name: 'x' } }))

  const result = readSessionEvents(file)
  assert.equal(result.format, 'jsonl')
  assert.equal(result.badLines, 1)
  assert.equal(result.events.length, 2)
  assert.equal(result.events[1].data.name, 'x')
})

test('treats an empty session file as an empty observation', () => {
  const dir = track(mkdtempSync(join(tmpdir(), 'inv-decode-empty-')))
  const file = join(dir, 'session.v4.jsonl')
  writeFileSync(file, '')
  const result = readSessionEvents(file)
  assert.deepEqual(result.events, [])
  assert.equal(result.badLines, 0)
})

test('a truncated or corrupt zstd frame degrades to empty text instead of throwing', () => {
  const garbage = Buffer.concat([Buffer.from([0x28, 0xb5, 0x2f, 0xfd]), Buffer.alloc(32, 0x7a)])
  const decoded = decodeSessionBuffer(garbage)
  assert.equal(decoded.text, '')
  assert.equal(decoded.format, 'empty')
  assert.deepEqual(parseSessionEvents(decoded.text), { events: [], badLines: 0 })
})

test('a frame whose magic appears inside payload still decodes every real frame', () => {
  // Second frame's payload contains the magic bytes, so a naive split mis-slices.
  const first = zstdCompressSync(Buffer.from(line({ type: 'session' }), 'utf8'))
  const payload = Buffer.from(line({ type: 'tool/call', seq: 1, data: { name: 'read' } }), 'utf8')
  const second = zstdCompressSync(payload)
  const { events } = parseSessionEvents(decodeSessionBuffer(Buffer.concat([first, second])).text)
  assert.deepEqual(events.map((event) => event.type), ['session', 'tool/call'])
})

// #277 R13 F2: a truncated tail frame (crash mid-append) must be REJECTED and
// reported, not silently absorbed: whatever it would have decoded is unknown,
// and the decoded text can end mid-line, which leaks a torn event into parsing.
test('truncated tail frame is rejected by readSessionEvents, not silently absorbed', () => {
  const good = zstdCompressSync(Buffer.from(line({ type: 'session', version: 4, id: 's1' }), 'utf8'))
  const torn = zstdCompressSync(Buffer.from(line({ type: 'tool/call', seq: 1, data: { name: 'read' } }), 'utf8'))
  const buf = Buffer.concat([good, torn.subarray(0, torn.length - 3)]) // crash mid-append

  // The decoder REPORTS the torn stream: the tail frame is not counted as
  // decoded, and the text is flagged as torn (ends mid-line or tail failed).
  const { text, torn: reported } = decodeSessionBuffer(buf)
  assert.equal(text.includes('s1'), true, 'the complete frame still decodes')
  assert.equal(reported, true, 'the torn tail is reported to the caller')

  // The gateway REFUSES it: parsing half-written events is never silent.
  const file = join(track(mkdtempSync(join(tmpdir(), 'dsh-torn-'))), 'session.v4.jsonl.zstd')
  writeFileSync(file, buf)
  assert.throws(() => readSessionEvents(file), (error) => error.code === 'SESSION_TAIL_TRUNCATED')
})

test('a cleanly decoded but mid-line tail is still torn (#277 R13 F2)', () => {
  // Verified against node 24 zlib: cutting 2 bytes off this frame still decodes
  // "successfully" but 1 byte short — the stream ends mid-line. That is exactly
  // the torn case a decode-failure check misses, so the newline check must catch it.
  const frame = zstdCompressSync(Buffer.from(line({ type: 'tool/call', seq: 1, data: { name: 'read' } }), 'utf8'))
  const { text, torn } = decodeSessionBuffer(frame.subarray(0, frame.length - 2))
  assert.equal(text.endsWith('\n'), false, 'the decoded text is really torn mid-line')
  assert.equal(torn, true, 'text not ending in a newline is torn even when decode succeeded')
})
test('a plain jsonl stream ending mid-line is torn (#277 R13 F2)', () => {
  // Crash before any frame: the file is plain JSONL whose last write was cut
  // mid-line. No zstd involved — the newline check alone must flag it.
  const buf = Buffer.from(line({ type: 'session', version: 4, id: 's1' }) + '{"type":"tool/ca', 'utf8')
  const { torn } = decodeSessionBuffer(buf)
  assert.equal(torn, true)

  const file = join(track(mkdtempSync(join(tmpdir(), 'dsh-torn-'))), 'session.v4.jsonl')
  writeFileSync(file, buf)
  assert.throws(() => readSessionEvents(file), (error) => error.code === 'SESSION_TAIL_TRUNCATED')
})
