// #338: the data base of an asar must be 4-byte aligned after the JSON header.
//
// Electron writes the header as a pickle: `uint32` sizes, then the JSON, then
// zero padding to a 4-byte boundary. `16 + headerSize` ignores that padding, so
// every read started `align4(len) - len` bytes early (1–3 bytes): JSON files
// began with `}\n{`, JS lost their first characters, and the tool still exited 0.

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const tool = join(here, '..', 'tools', 'asar-get.cjs')
const scratch = []
after(() => {
  for (const dir of scratch) {
    try { rmSync(dir, { recursive: true, force: true }) } catch { /* held handle */ }
  }
})

/** Build a minimal one-file asar whose header JSON length is NOT a multiple of 4. */
function makeAsar(contents, { aligned = false } = {}) {
  let name = 'a.txt'
  const treeFor = () => ({ files: { [name]: { size: contents.length, offset: '0' } } })
  let json = JSON.stringify(treeFor())
  if (aligned) {
    // JSON.parse tolerates trailing whitespace: pad the header to a 4-byte
    // boundary to exercise the formula's exact-division branch.
    const pad = (4 - (Buffer.byteLength(json, 'utf8') % 4)) % 4
    json += ' '.repeat(pad)
  } else {
    // Grow the name until the header JSON is deliberately unaligned.
    while (Buffer.byteLength(json, 'utf8') % 4 === 0) {
      name += 'x'
      json = JSON.stringify(treeFor())
    }
  }
  const jsonBuf = Buffer.from(json, 'utf8')
  const dataBase = 16 + Math.ceil(jsonBuf.length / 4) * 4
  const head = Buffer.alloc(16)
  head.writeUInt32LE(4, 0)
  head.writeUInt32LE(0, 4)
  head.writeUInt32LE(0, 8)
  head.writeUInt32LE(jsonBuf.length, 12)
  const padding = Buffer.alloc(dataBase - 16 - jsonBuf.length)
  const file = Buffer.concat([head, jsonBuf, padding, Buffer.from(contents, 'utf8')])
  const dir = mkdtempSync(join(tmpdir(), 'asar-338-'))
  scratch.push(dir)
  const path = join(dir, 'app.asar')
  writeFileSync(path, file)
  return { path, name, jsonLength: jsonBuf.length }
}

test('a file is read from the aligned data base', () => {
  const contents = 'hello-asar-alignment'
  const { path, name, jsonLength } = makeAsar(contents)
  assert.notEqual(jsonLength % 4, 0, 'the fixture must have an unaligned header')
  const out = execFileSync(process.execPath, [tool, `/${name}`], {
    env: { ...process.env, ASAR: path },
    encoding: 'utf8',
  })
  assert.equal(out, contents, 'the read must start at 16 + align4(headerSize)')
})
test('an already-aligned header reads correctly too', () => {
  const contents = 'aligned-header-ok'
  const { path, name, jsonLength } = makeAsar(contents, { aligned: true })
  assert.equal(jsonLength % 4, 0, 'the fixture must have an aligned header')
  const out = execFileSync(process.execPath, [tool, `/${name}`], {
    env: { ...process.env, ASAR: path },
    encoding: 'utf8',
  })
  assert.equal(out, contents)
})

test('a hostile header size is refused instead of allocating it', () => {
  const dir = mkdtempSync(join(tmpdir(), 'asar-338-bad-'))
  scratch.push(dir)
  const path = join(dir, 'bad.asar')
  const head = Buffer.alloc(16)
  head.writeUInt32LE(4, 0)
  head.writeUInt32LE(0, 4)
  head.writeUInt32LE(0, 8)
  head.writeUInt32LE(0x7fffffff, 12) // ~2 GiB, far beyond the file
  writeFileSync(path, head)
  let status = 0
  let stderr = ''
  try {
    execFileSync(process.execPath, [tool, '/x'], { env: { ...process.env, ASAR: path }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  } catch (error) {
    status = error.status ?? 1
    stderr = String(error.stderr ?? '')
  }
  assert.equal(status, 1)
  assert.match(stderr, /invalid asar header size/)
})
