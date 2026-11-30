// #373: a git-source entry must carry its `spec` from the manifest to the applier.
//
// `describeSource` records `{source: 'git', spec}` for a git specifier, and
// `resolveSpec` implements the git branch — but `diffManifest`'s row dropped
// `spec`, so checking such a row to install produced
// `来源无法解析：git`: the git support was dead code and the user had no way to
// supply the missing spec from the panel.

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { applyItems } from '../lib/sync-apply.js'
import { diffManifest } from '../lib/sync-diff.js'


const CAPS = { capabilities: { platform: 'linux', hasCommand: () => false, gpu: false } }
const scratch = []
after(() => {
  for (const dir of scratch) {
    try { rmSync(dir, { recursive: true, force: true }) } catch { /* held handle */ }
  }
})

function manifestWith(entry) {
  // Built directly: this test is about the row's `spec`, not about parsing.
  return {
    manifestVersion: 1,
    generatedAt: 1,
    repo: 'o/r',
    ref: 'main',
    plugins: [{ kind: 'plugin', platform: 'any', requires: [], self: false, ...entry }],
    mcp: [],
    skills: [],
  }
}

test('the diff row keeps the git spec', () => {
  const rows = diffManifest(
    manifestWith({ name: 'dsh-git-plugin', source: 'git', spec: 'github:o/r', version: '1.0.0' }),
    { packages: [], mcp: [], skills: [] },
    CAPS,
  )
  assert.equal(rows[0].source, 'git')
  assert.equal(rows[0].spec, 'github:o/r', 'the applier needs this to resolve the source')
})

test('applying a git row no longer fails with 来源无法解析', async () => {
  const profileDir = mkdtempSync(join(tmpdir(), 'dsh-373-'))
  scratch.push(profileDir)
  // applyItems reads the profile manifest before installing.
  writeFileSync(join(profileDir, 'package.json'), JSON.stringify({ name: 'p', private: true, dependencies: {} }))
  const rows = diffManifest(
    manifestWith({ name: 'dsh-git-plugin', source: 'git', spec: 'github:o/r', version: '1.0.0' }),
    { packages: [], mcp: [], skills: [] },
    CAPS,
  )
  const result = await applyItems(rows, { profileDir, pnpmBin: 'definitely-not-pnpm-373' })
  const error = result.results[0].error
  assert.ok(!/来源无法解析/.test(error), `source was not resolved: ${error}`)
  // The git spec reached the install step, which fails on the missing pnpm.
  assert.match(error, /pnpm/i)
})
