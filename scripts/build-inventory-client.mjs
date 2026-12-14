#!/usr/bin/env node
/**
 * Build packages/dsh-inventory/client.js from client/ source parts.
 *
 * The host dsh.client contract serves exactly one entry file per bundle
 * (packages' "./client" export), so the artifact stays a single file. This
 * script concatenates the ordered parts in packages/dsh-inventory/client/
 * and verifies the result matches the committed artifact (add --check to
 * fail instead of rewrite, used by tests to prevent drift).
 *
 * Order and membership come from scripts/client-parts.mjs, which is also what
 * test/client-build.test.mjs asserts against: one algorithm, two callers, so a
 * part can never be ordered one way by the build and another way by the test.
 * Parts may be grouped one level deep (`30-views/10-overview.js`).
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

import { listParts } from './client-parts.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const pkgDir = join(here, '..', 'packages', 'dsh-inventory')
const partsDir = join(pkgDir, 'client')
const outFile = join(pkgDir, 'client.js')

const banner = readFileSync(join(partsDir, '.banner.js'), 'utf8')
const parts = listParts(partsDir)
const body = parts.map((part) => {
  const text = readFileSync(part.path, 'utf8')
  if (text !== '' && !text.endsWith('\n')) {
    console.error(part.name + ': part does not end with a newline — concatenation would fuse its last line into the next part')
    process.exit(1)
  }
  return text
})
// Generated-file marker so nobody edits the artifact by hand (P2: artifact self-identification).
const marker = '/** GENERATED FILE — built from client/ parts by scripts/build-inventory-client.mjs; edit the parts, not this file. */\n'
const built = marker + banner + body.join('')

const check = process.argv.includes('--check')
if (check) {
  const current = readFileSync(outFile, 'utf8')
  if (current !== built) {
    console.error('client.js is stale: rebuild with node scripts/build-inventory-client.mjs')
    process.exit(1)
  }
  console.log('client.js is up to date with', parts.length, 'parts')
} else {
  writeFileSync(outFile, built)
  console.log('built client.js from', parts.length, 'parts,', Buffer.byteLength(built), 'bytes')
}
