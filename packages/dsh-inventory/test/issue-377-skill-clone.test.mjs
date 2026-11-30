// #377: selecting only skills must still bootstrap the plugin repository.
//
// `needsClone` only looked at `kind === 'plugin' && source === 'repo'`, but a
// skill is copied from the SAME clone (`<repoRoot>/skills/<name>`). On a fresh
// machine a skill-only install therefore failed with `仓库里没有 skills/<name>` —
// a misleading "that skill does not exist" for a repository that was never
// cloned, and the user could not tell that installing any plugin would help.

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { applyItems } from '../lib/sync-apply.js'

const scratch = []
after(() => {
  for (const dir of scratch) {
    try { rmSync(dir, { recursive: true, force: true }) } catch { /* held handle */ }
  }
})

function profile() {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-377-'))
  scratch.push(dir)
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'p', private: true, dependencies: {} }))
  return dir
}

test('a skill-only selection attempts the clone and reports its failure once', async () => {
  const profileDir = profile()
  const repoRoot = join(profileDir, 'repo-that-does-not-exist')
  const result = await applyItems([{ kind: 'skill', name: 'ponytail' }], {
    profileDir,
    repoRoot,
    repoUrl: 'file:///nonexistent-xyz/plugin-repo',
    gitBin: 'definitely-not-git-377',
  })

  assert.equal(result.results.length, 1, `expected one row, got ${JSON.stringify(result.results)}`)
  const error = result.results[0].error
  assert.match(error, /克隆插件仓库失败/, `the clone must be attempted: ${error}`)
  assert.doesNotMatch(error, /仓库里没有 skills/, 'the misleading "no such skill" message must not appear')
})
