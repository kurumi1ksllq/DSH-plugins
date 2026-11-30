// #382: an entry's kind is the array it sits in, not a missing/contradictory field.
//
// `parseManifest` defaulted `kind` to 'unknown' when the row omitted it, so every
// such entry became `unknown:<name>`. `diffManifest` then reported it as
// `missing` (selectable) AND, on the second pass, as `plugin:<name>` local-only —
// the same item twice, and applying it failed with `不是插件`. The manifest is a
// hand-edited repository file; its three arrays already say what each row is.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { diffManifest } from '../lib/sync-diff.js'
import { flattenFleet, parseFleetDocument } from '../lib/fleet.js'
import { entriesOf, entryKey, parseManifest } from '../lib/manifest.js'

const RAW = {
  manifestVersion: 1,
  generatedAt: 1,
  repo: 'o/r',
  ref: 'main',
  plugins: [{ name: 'dsh-websearch-failover', version: '0.2.0', source: 'npm' }],
  mcp: [{ name: 'officecli' }],
  skills: [{ name: 'office' }],
}

function parsed(raw = RAW) {
  const result = parseManifest(JSON.stringify(raw))
  assert.equal(result.error, undefined, result.error)
  return result.manifest
}

test('a row without a kind takes the kind of its array', () => {
  const manifest = parsed()
  assert.deepEqual(
    entriesOf(manifest).map((entry) => entryKey(entry)),
    ['plugin:dsh-websearch-failover', 'mcp:officecli', 'skill:office'],
  )
})

test('a contradictory inline kind does not override the array', () => {
  const manifest = parsed({
    ...RAW,
    plugins: [{ name: 'dsh-websearch-failover', kind: 'skill', version: '0.2.0' }],
  })
  assert.equal(entryKey(manifest.plugins[0]), 'plugin:dsh-websearch-failover')
})

test('the diff no longer reports the same entry twice', () => {
  const manifest = parsed()
  const snapshot = {
    packages: [{ name: 'dsh-websearch-failover', version: '0.2.0', enabled: true }],
    mcp: [{ server: 'officecli', enabled: true }],
    skills: [{ name: 'office', disabled: false }],
  }
  const rows = diffManifest(manifest, snapshot, { capabilities: { platform: 'linux', hasCommand: () => false, gpu: false } })
  const keys = rows.map((row) => row.key)
  assert.deepEqual([...new Set(keys)], keys, `duplicate keys: ${JSON.stringify(keys)}`)
  assert.ok(!keys.some((key) => key.startsWith('unknown:')), `unknown kind survived: ${JSON.stringify(keys)}`)
  // Everything is installed here, so nothing is actionable/missing.
  assert.equal(rows.filter((row) => row.status === 'missing').length, 0)
})
<<<<<<< HEAD
=======
<<<<<<< HEAD
=======
test('the production fleet path stamps the array kind too', () => {
  // `parseManifest` is only used for a manifest FILE; the panel/apply path reads
  // a fleet document through parseFleetDocument → flattenFleet. The earlier fix
  // alone left `unknown:` entries on that path (review finding).
  const wire = JSON.stringify({
    fleetVersion: 2,
    machines: { m1: { generatedAt: 1, plugins: [{ name: 'p1' }], mcp: [{ name: 'm1' }], skills: [{ name: 's1' }] } },
  })
  const parsed = parseFleetDocument(wire)
  assert.equal(parsed.ok, true, parsed.error)
  const fleet = flattenFleet(parsed.fleet)
  assert.deepEqual(fleet.plugins.map((e) => e.kind), ['plugin'])
  assert.deepEqual(fleet.mcp.map((e) => e.kind), ['mcp'])
  assert.deepEqual(fleet.skills.map((e) => e.kind), ['skill'])

  const rows = diffManifest(fleet, { packages: [], mcp: [], skills: [] }, { capabilities: { platform: 'linux', hasCommand: () => false, gpu: false } })
  assert.deepEqual([...rows.map((r) => r.key)].sort(), ['mcp:m1', 'plugin:p1', 'skill:s1'])
  assert.ok(!rows.some((r) => r.key.startsWith('unknown:')), `unknown row: ${JSON.stringify(rows.map((r) => r.key))}`)
})
>>>>>>> issue-373-row-spec
>>>>>>> issue-379-fleet-proto
