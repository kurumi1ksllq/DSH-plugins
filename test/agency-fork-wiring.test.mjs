// Repo-level wiring contract for the eighth bundle (#316).
//
// packages/dsh-agency-agents-fork was adopted from a local fork checkout. Its
// wiring must survive in three places: verify-packages EXPECTED, check-profile
// SHIPPED, and the docs. This test fails while any of them is missing, so the
// next bundle adoption cannot forget one.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const ROOT = join(here, '..')

const FORK = '@michengai/dsh-agency-agents-fork'

test('verify-packages EXPECTED carries the eighth bundle', () => {
  const src = readFileSync(join(ROOT, 'scripts/verify-packages.mjs'), 'utf8')
  assert.ok(
    src.includes(`['${FORK}', 'dsh-agency-agents-fork']`),
    'scripts/verify-packages.mjs EXPECTED must map the fork bundle to its directory',
  )
})

test('check-profile SHIPPED carries the eighth bundle', () => {
  const src = readFileSync(join(ROOT, 'scripts/check-profile.mjs'), 'utf8')
  assert.ok(
    src.includes(`['${FORK}', 'packages/dsh-agency-agents-fork']`),
    'scripts/check-profile.mjs SHIPPED must map the fork bundle to its package directory',
  )
})

test('the README names the eighth bundle with its path and install line', () => {
  const readme = readFileSync(join(ROOT, 'README.md'), 'utf8')
  assert.ok(readme.includes(FORK), 'README must mention the fork bundle')
  assert.ok(readme.includes('packages/dsh-agency-agents-fork'), 'README must give the bundle path')
  const links = new Set(
    [...readme.matchAll(/"([^"]+)"\s*:\s*"link:([^"]+)"/g)].map((m) => m[1]),
  )
  assert.ok(links.has(FORK), 'README dependencies snippet must carry a link: line for the fork')
})
