// #374: a `self` entry is skipped even when this machine has it installed.
//
// The not-installed branch honoured the module contract ("`self` entries are
// always skip"), but the installed branch only tested `self` at the eligibility
// check and then fell through to version comparison. So the sync plugin itself
// came out `outdated` (actionable, with a checkbox) on any machine whose version
// differed from the manifest — and applying it writes the plugin into the
// profile's own dependencies.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { diffManifest, summarizeDiff } from '../lib/sync-diff.js'

function manifest(entries) {
  return {
    manifestVersion: 1,
    generatedAt: 0,
    repo: 'o/r',
    ref: 'main',
    plugins: entries.filter((e) => e.kind === 'plugin'),
    mcp: entries.filter((e) => e.kind === 'mcp'),
    skills: entries.filter((e) => e.kind === 'skill'),
  }
}

const CAPS = { capabilities: { platform: 'linux', hasCommand: () => false, gpu: false } }

function snapshot(version) {
  return { packages: [{ name: 'dsh-inventory', version, enabled: true }], mcp: [], skills: [] }
}

test('an installed self entry is skip, not outdated', () => {
  const rows = diffManifest(
    manifest([{ kind: 'plugin', name: 'dsh-inventory', version: '9.9.9', self: true, platform: 'any' }]),
    snapshot('0.1.0'),
    CAPS,
  )
  assert.equal(rows[0].status, 'skip', `expected skip, got ${rows[0].status}`)
  assert.match(rows[0].reason, /自身/)
  assert.equal(summarizeDiff(rows).actionable, 0, 'a self entry must never be actionable')
})

test('an installed self entry at the same version is still skip, not current', () => {
  const rows = diffManifest(
    manifest([{ kind: 'plugin', name: 'dsh-inventory', version: '0.1.0', self: true, platform: 'any' }]),
    snapshot('0.1.0'),
    CAPS,
  )
  assert.equal(rows[0].status, 'skip')
})

test('an installed self entry that is disabled is still skip', () => {
  const rows = diffManifest(
    manifest([{ kind: 'plugin', name: 'dsh-inventory', version: '1.0.0', self: true, platform: 'any' }]),
    { packages: [{ name: 'dsh-inventory', version: '1.0.0', enabled: false }], mcp: [], skills: [] },
    CAPS,
  )
  assert.equal(rows[0].status, 'skip')
})
