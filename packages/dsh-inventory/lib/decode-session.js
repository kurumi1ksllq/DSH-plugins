/**
 * Session log decoding.
 *
 * A DSH session is an append-only JSONL stream, stored either as plain
 * `session.v4.jsonl` or zstd-compressed `session.v4.jsonl.zstd`. The
 * compressed form is NOT one zstd stream: every append writes its own frame,
 * so a 1.5 MB file can hold hundreds of frames and a single
 * `zstdDecompressSync` call only returns the first one. We scan the frame
 * magic, decompress frame by frame, and stitch the text back together.
 */

import { readFileSync, statSync } from 'node:fs'
import { zstdDecompressSync } from 'node:zlib'

/** Zstandard frame magic (RFC 8878 §3.1.1). */
export const ZSTD_MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd])

/**
 * Decode a session file buffer into text.
 * @param {Buffer} buf - raw file bytes.
 * @returns {{text: string, frames: number, torn: boolean, format: 'jsonl'|'zstd'|'empty'}}
 *   `torn` is true when the stream ends mid-line or its tail frame failed to
 *   decode — the caller decides what to do with it.
 */
export function decodeSessionBuffer(buf) {
  const starts = []
  let at = 0
  while ((at = buf.indexOf(ZSTD_MAGIC, at)) !== -1) {
    starts.push(at)
    at += ZSTD_MAGIC.length
  }
  if (starts.length === 0) {
    const text = buf.toString('utf8')
    // Same torn rule as the zstd path: a plain stream cut mid-line is torn.
    const torn = text.length > 0 && !text.endsWith('\n')
    return { text, frames: 0, torn, format: text.length === 0 ? 'empty' : 'jsonl' }
  }

  const parts = []
  let pending = null
  for (let i = 0; i < starts.length; i += 1) {
    const from = pending ?? starts[i]
    const to = i + 1 < starts.length ? starts[i + 1] : buf.length
    try {
      parts.push(zstdDecompressSync(buf.subarray(from, to)).toString('utf8'))
      pending = null
    } catch {
      // A magic found inside compressed payload is not a frame start: absorb
      // the bytes and retry with the next candidate boundary.
      pending = from
    }
  }
  // The LAST candidate is a real append boundary: the file ends with the bytes
  // of one frame. If it cannot decode, the write was interrupted — not an
  // embedded magic (#277 R13 F2).
  let tailFailed = false
  if (pending !== null) {
    if (pending === starts[starts.length - 1]) {
      tailFailed = true
    } else {
      try {
        parts.push(zstdDecompressSync(buf.subarray(pending)).toString('utf8'))
      } catch {
        tailFailed = true
      }
    }
  }
  const text = parts.join('')
  // Report, don't throw: this function is the decoder, readSessionEvents is the
  // gate that refuses a torn stream. Torn means EITHER the tail frame failed to
  // decode OR the decoded text ends mid-line — zstd can silently decode a
  // slightly-shorter stream, so a clean decode is no proof the tail is intact.
  const torn = tailFailed || (text.length > 0 && !text.endsWith('\n'))
  const frames = starts.length - (tailFailed ? 1 : 0)
  return { text, frames, torn, format: text.length === 0 ? 'empty' : 'zstd' }
}

/**
 * Parse decoded text into events, skipping malformed lines.
 * @param {string} text - decoded JSONL text.
 * @returns {{events: object[], badLines: number}}
 */
export function parseSessionEvents(text) {
  const events = []
  let badLines = 0
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (line.length === 0) continue
    try {
      events.push(JSON.parse(line))
    } catch {
      badLines += 1
    }
  }
  return { events, badLines }
}

/**
 * Read and decode one session log file.
 * @param {string} file - absolute path to `session.v4.jsonl[.zstd]`.
 * @returns {{events: object[], badLines: number, format: string, frames: number}}
 */
// #277 R13 F1: a session log grows forever; reading one whole multi-gigabyte
// file into memory (and decompressing every frame) is how the panel dies.
// "Read to the limit, then refuse" — never a silent truncation.
export const MAX_SESSION_BYTES = 512 * 1024 * 1024

export function readSessionEvents(file, { maxBytes = MAX_SESSION_BYTES } = {}) {
  // #381: stat BEFORE reading. Comparing after the read meant the cap never saved
  // the memory or the blocking read it exists to prevent.
  const { size } = statSync(file)
  if (size > maxBytes) {
    const error = new Error(`session log exceeds ${maxBytes} bytes: ${file}`)
    error.code = 'SESSION_TOO_LARGE'
    throw error
  }
  const buf = readFileSync(file)
  // The file can grow between stat and read (a live append): keep the check so
  // the decoded buffer still obeys the limit.
  if (buf.length > maxBytes) {
    const error = new Error(`session log exceeds ${maxBytes} bytes: ${file}`)
    error.code = 'SESSION_TOO_LARGE'
    throw error
  }
  const { text, frames, format, torn } = decodeSessionBuffer(buf)
  if (torn) {
    // #277 R13 F2: a crash mid-append leaves the tail frame torn; zstd may even
    // decode it "successfully" into shorter text ending mid-line. Parsing it
    // would admit a half-written event — refuse and report instead.
    const error = new Error(`session log ends in an incomplete frame (truncated tail): ${file}`)
    error.code = 'SESSION_TAIL_TRUNCATED'
    error.decodedFrames = frames
    throw error
  }
  const { events, badLines } = parseSessionEvents(text)
  return { events, badLines, frames, format }
}
