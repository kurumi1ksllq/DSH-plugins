// #325: a failed audit trim must not leave its temp file behind.
//
// `trimAudit` writes the rewritten log to `audit.log.tmp-<pid>-<ts>` and then
// renames it over the log. If the rename fails (the log is held open by another
// process on Windows, a full disk, a read-only directory), the whole function
// fell into an empty `catch {}`: the temp file stayed in the vault forever, no
// diagnostic was left, and every later trim failed the same way — the log never
// shrank.

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { createVaultStore } from '../lib/vault-store.js'
import { AUDIT_MAX_LINES, appendAudit, auditTestHooks, trimAudit } from '../lib/audit.js'

const LF = String.fromCharCode(10)
const scratch = []
after(() => {
  for (const dir of scratch) {
    try { rmSync(dir, { recursive: true, force: true }) } catch { /* held handle */ }
  }
})

function tempDir() {
  const dir = mkdtempSync(join(tmpdir(), 'vault-trim-325-'))
  scratch.push(dir)
  return dir
}

function tmpFiles(dir) {
  return readdirSync(dir).filter((name) => name.startsWith('audit.log.tmp-'))
}

test('a store opening the vault sweeps leftover audit temp files', () => {
  const dir = tempDir()
  // A trim that died between writing the temp and the rename.
  writeFileSync(join(dir, 'audit.log.tmp-99999-1'), 'stale copy')
  writeFileSync(join(dir, 'audit.log.tmp-88888-2'), 'stale copy')

  createVaultStore(dir)

  assert.deepEqual(tmpFiles(dir), [], `leftover temp files survived: ${JSON.stringify(tmpFiles(dir))}`)
})

test('a failed trim leaves no temp file and warns', () => {
  const dir = tempDir()
  // `audit.log` as a directory makes the rewrite fail deterministically on every
  // platform (reading it fails, so the temp file must never appear).
  mkdirSync(join(dir, 'audit.log'), { recursive: true })

  const warnings = []
  const original = console.warn
  console.warn = (...args) => { warnings.push(args.join(' ')) }
  try {
    trimAudit(dir)
  } finally {
    console.warn = original
  }

  assert.deepEqual(tmpFiles(dir), [], `a failed trim left a temp file: ${JSON.stringify(tmpFiles(dir))}`)
  assert.ok(warnings.some((line) => line.includes('audit trim failed')), `no diagnostic: ${JSON.stringify(warnings)}`)
})

test('a healthy trim keeps the log and leaves no temp', () => {
  const dir = tempDir()
  const store = createVaultStore(dir)
  store.set('a', { secret: 'alpha' })
  for (let i = 0; i < 5; i += 1) appendAudit(dir, { action: 'reveal', at: new Date(Date.now() + i * 1000).toISOString() })

  trimAudit(dir)

  assert.deepEqual(tmpFiles(dir), [])
  assert.ok(readdirSync(dir).includes('audit.log'), 'the audit log must survive a trim')
})

test('a rename failure after the temp file exists removes that temp file', () => {
  const dir = tempDir()
  const lines = []
  for (let i = 0; i < AUDIT_MAX_LINES + 5; i += 1) lines.push(JSON.stringify({ at: new Date(i).toISOString(), name: `n${i}` }))
  writeFileSync(join(dir, 'audit.log'), lines.join(LF) + LF)

  const warnings = []
  const original = console.warn
  console.warn = (...args) => { warnings.push(args.join(' ')) }
  auditTestHooks.failRename = true
  try {
    trimAudit(dir)
  } finally {
    auditTestHooks.failRename = false
    console.warn = original
  }

  assert.deepEqual(tmpFiles(dir), [], `a failed rename left its temp file: ${JSON.stringify(tmpFiles(dir))}`)
  assert.ok(warnings.some((line) => line.includes('audit trim failed')), 'the failure must be reported')
})

test("the sweep leaves a live process' recent temp file alone", () => {
  const dir = tempDir()
  const live = `audit.log.tmp-${process.pid}-${Date.now()}`
  const dead = 'audit.log.tmp-999999-' + Date.now()
  const stale = `audit.log.tmp-${process.pid}-${Date.now() - 60 * 60 * 1000}`
  for (const name of [live, dead, stale]) writeFileSync(join(dir, name), 'copy')

  createVaultStore(dir)

  assert.deepEqual(tmpFiles(dir), [live], 'only the still-active temp file may survive the sweep')
})
