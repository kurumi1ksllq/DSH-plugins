// #328: the CLI export must record how many corrupt entries it skipped, and the
// CLI import must report it — the same numbers the HTTP API round-trips.
//
// `exportEntries()` skips an undecryptable entry and counts it; the API seals
// `corruptCount` into the envelope and the API import reports it back. The CLI
// sealed only `{sourceVaultVersion, entries}`, so a CLI export → import said
// "0 corrupt" while the export log said "1 corrupt skipped": the same file gave
// two different answers depending on which half of the tool produced it.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { runExport, runImport } from '../bin/vault-sync.mjs'
import { openEnvelope } from '../lib/envelope.mjs'
import { createVaultStore } from '../lib/vault-store.js'

const PASSPHRASE = 'passphrase-123456'

function withDirs(fn) {
  const root = mkdtempSync(join(tmpdir(), 'vault-328-'))
  return Promise.resolve(fn({ root, vaultDir: join(root, 'vault') }))
    .finally(() => rmSync(root, { recursive: true, force: true }))
}

/** A vault with one healthy entry and one whose sealed secret cannot be opened. */
function seed(vaultDir) {
  const store = createVaultStore(vaultDir)
  store.set('good', { kind: 'api-key', secret: 'healthy-secret-value' })
  const file = join(vaultDir, 'vault.json')
  const doc = JSON.parse(readFileSync(file, 'utf8'))
  const now = new Date().toISOString()
  doc.entries.broken = {
    id: randomUUID(),
    kind: 'api-key',
    secret: 'this-is-not-a-valid-sealed-value',
    createdAt: now,
    updatedAt: now,
  }
  writeFileSync(file, JSON.stringify(doc, null, 2) + '\n')
}

test('the export envelope carries the corrupt-entry count', async () => {
  await withDirs(async ({ root, vaultDir }) => {
    seed(vaultDir)
    const out = join(root, 'export.dsvault')
    const lines = []
    await runExport({ vaultDir, out, passphrase: PASSPHRASE, log: (line) => lines.push(line) })

    const payload = openEnvelope(PASSPHRASE, JSON.parse(readFileSync(out, 'utf8')))
    assert.equal(payload.corruptCount, 1, 'the envelope must record the skipped corrupt entry')
    assert.equal(payload.entries.length, 1, 'only the healthy entry is exported')
    assert.ok(lines.some((line) => /1 corrupt/.test(line)), 'the export log names the skipped entry')
  })
})

test('the CLI import reports the corrupt count the file carries', async () => {
  await withDirs(async ({ root, vaultDir }) => {
    seed(vaultDir)
    const out = join(root, 'export.dsvault')
    await runExport({ vaultDir, out, passphrase: PASSPHRASE, log: () => {} })

    const lines = []
    const code = await runImport({
      vaultDir: join(root, 'target'),
      in: out,
      passphrase: PASSPHRASE,
      log: (line) => lines.push(line),
    })
    assert.equal(code, 0)
    assert.ok(
      lines.some((line) => /1 corrupt/.test(line)),
      `the import must report the corrupt entry the file lost: ${JSON.stringify(lines)}`,
    )
  })
})
