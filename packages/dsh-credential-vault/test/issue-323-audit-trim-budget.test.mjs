// #323: a zero budget must keep ONLY the protected (reveal) lines.
//
// `ordinary.slice(-budget)` looks like "the newest `budget` lines", but
// `slice(-0)` is `slice(0)` — the WHOLE array. Once reveal records fill
// AUDIT_MAX_LINES the budget is 0, so every self-trim wrote every ordinary line
// straight back: the file stopped shrinking, the "over cap" check stayed true
// forever, and every later trim re-read + re-sorted the growing log.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { AUDIT_MAX_LINES, trimAudit } from '../lib/audit.js'

function withDir(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'vault-323-'))
  return Promise.resolve(fn(dir)).finally(() => rmSync(dir, { recursive: true, force: true }))
}

function lineAt(index, extra = {}) {
  return JSON.stringify({
    at: new Date(1700000000000 + index * 1000).toISOString(),
    name: `n-${index}`,
    outcome: 'ok',
    source: 'tool',
    ...extra,
  })
}

function readLines(dir) {
  return readFileSync(join(dir, 'audit.log'), 'utf8').split('\n').filter((line) => line.length > 0)
}

test('a full budget of reveal lines trims the log back to the cap', async () => {
  await withDir((dir) => {
    const lines = []
    for (let i = 0; i < AUDIT_MAX_LINES; i += 1) lines.push(lineAt(i, { action: 'reveal' }))
    for (let i = 0; i < 10; i += 1) lines.push(lineAt(AUDIT_MAX_LINES + i))
    writeFileSync(join(dir, 'audit.log'), lines.join('\n') + '\n')

    trimAudit(dir)

    const after = readLines(dir)
    assert.equal(after.length, AUDIT_MAX_LINES, 'the trim must actually shrink the log to the cap')
    const plain = after.filter((line) => JSON.parse(line).action !== 'reveal')
    assert.deepEqual(plain, [], 'with a zero budget no ordinary line fits')
    assert.equal(after.filter((line) => JSON.parse(line).action === 'reveal').length, AUDIT_MAX_LINES)
  })
})

test('a positive budget still keeps the newest ordinary lines', async () => {
  await withDir((dir) => {
    const lines = []
    for (let i = 0; i < AUDIT_MAX_LINES - 1; i += 1) lines.push(lineAt(i, { action: 'reveal' }))
    for (let i = 0; i < 100; i += 1) lines.push(lineAt(AUDIT_MAX_LINES + i))
    writeFileSync(join(dir, 'audit.log'), lines.join('\n') + '\n')

    trimAudit(dir)

    const after = readLines(dir)
    assert.equal(after.length, AUDIT_MAX_LINES)
    const plain = after.map((line) => JSON.parse(line)).filter((record) => record.action !== 'reveal')
    assert.equal(plain.length, 1, 'the single free slot goes to the newest ordinary line')
    assert.equal(plain[0].name, `n-${AUDIT_MAX_LINES + 99}`, 'the newest ordinary line survives')
  })
})
