// Tests for lib/audit.js — append, read, trim.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { appendAudit, readAudit, trimAudit, AUDIT_MAX_LINES, TRIM_CHECK_EVERY } from '../lib/audit.js'
import { assertOwnerOnly } from './owner-mode.mjs'

function tempDir() {
  return mkdtempSync(join(tmpdir(), 'vault-audit-test-'))
}

test('appendAudit writes JSON lines without secret material', () => {
  const dir = tempDir()
  try {
    appendAudit(dir, { name: 'github-token', outcome: 'ok', source: 'tool' })
    const records = readAudit(dir)
    assert.equal(records.length, 1)
    assert.equal(records[0].name, 'github-token')
    assert.equal(records[0].outcome, 'ok')
    assert.ok(records[0].at)
    const raw = readFileSync(join(dir, 'audit.log'), 'utf8')
    assert.equal(raw.includes('secret'), false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('appendAudit self-trims so the log cannot grow without an API request (issue-232)', () => {
  const dir = tempDir()
  try {
    // 工具路径(模型 use/reveal)只调 appendAudit,从不经过 HTTP API 的 trimAudit。
    // 写满上限之后继续写,文件必须自己保持在有界范围内。
    const total = AUDIT_MAX_LINES + 200
    for (let i = 0; i < total; i += 1) {
      appendAudit(dir, { name: 'n' + i, outcome: 'ok', source: 'tool', action: 'use' })
    }
    const lines = readFileSync(join(dir, 'audit.log'), 'utf8').split('\n').filter((line) => line.length > 0)
    // Tolerance is the check interval itself, so it tracks the implementation
    // instead of a hand-picked 50 that would hide a drifting trim point.
    assert.ok(lines.length <= AUDIT_MAX_LINES + TRIM_CHECK_EVERY, 'audit log grew unbounded: ' + lines.length + ' lines')
    // 最近的记录必须还在(截断是从旧的删)。
    const records = readAudit(dir, 1)
    assert.equal(records[0].name, 'n' + (total - 1))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('readAudit is newest-first and capped', () => {
  const dir = tempDir()
  try {
    for (let i = 0; i < 5; i += 1) {
      appendAudit(dir, { name: `n${i}`, outcome: 'ok', source: 'tool' })
      // Ensure distinct timestamps would not be needed: order is append order.
    }
    const records = readAudit(dir, 3)
    assert.equal(records.length, 3)
    assert.equal(records[0].name, 'n4')
    assert.equal(records[2].name, 'n2')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('readAudit on a missing file is empty; corrupt lines become records', async () => {
  const dir = tempDir()
  try {
    assert.deepEqual(readAudit(dir), [])
    appendAudit(dir, { name: 'x', outcome: 'ok', source: 'tool' })
    const { appendFileSync } = await import('node:fs')
    appendFileSync(join(dir, 'audit.log'), 'not-json\n', 'utf8')
    const records = readAudit(dir)
    assert.equal(records.length, 2)
    assert.equal(records[0].outcome, 'corrupt')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('trimAudit keeps only the newest AUDIT_MAX_LINES lines', () => {
  const dir = tempDir()
  try {
    for (let i = 0; i < AUDIT_MAX_LINES + 50; i += 1) {
      appendAudit(dir, { name: `n${i}`, outcome: 'ok', source: 'tool' })
    }
    trimAudit(dir)
    const records = readAudit(dir, AUDIT_MAX_LINES + 10)
    assert.equal(records.length, AUDIT_MAX_LINES)
    assert.equal(records[0].name, `n${AUDIT_MAX_LINES + 49}`)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('trimAudit is a no-op on a missing file', () => {
  const dir = tempDir()
  try {
    trimAudit(dir)
    assert.equal(existsSync(join(dir, 'audit.log')), false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})


// ---- #103 D2/D11:审计文件的原子收缩与权限收紧 ----
import { chmodSync, statSync, writeFileSync } from 'node:fs'
import { AUDIT_FILE } from '../lib/audit.js'

test('trimAudit rewrites the trimmed file atomically with 0600 even if it was 0644', () => {
  const dir = mkdtempSync(join(tmpdir(), 'audit-trim-'))
  const file = join(dir, AUDIT_FILE)
  const lines = []
  for (let i = 0; i < AUDIT_MAX_LINES + 50; i += 1) lines.push(JSON.stringify({ at: 't', name: 'n' + i }))
  writeFileSync(file, lines.join('\n') + '\n')
  chmodSync(file, 0o644)
  trimAudit(dir)
  const after = readFileSync(file, 'utf8').split('\n').filter(Boolean)
  assert.equal(after.length, AUDIT_MAX_LINES)
  // #327: Windows has no POSIX permission bits (mode reports 0o666), so the
  // 0600 half is untestable there — use the package's shared helper.
  assertOwnerOnly(file)
  assert.equal(existsSync(file + '.tmp-'), false, 'no temp file may linger')
})

test('appendAudit tightens a legacy 0644 audit file to 0600', () => {
  const dir = mkdtempSync(join(tmpdir(), 'audit-mode-'))
  const file = join(dir, AUDIT_FILE)
  writeFileSync(file, '')
  chmodSync(file, 0o644)
  appendAudit(dir, { name: 'x', outcome: 'ok' })
  assertOwnerOnly(file)
})
