// #375: one entry must produce one result, even when the repo clone failed.
//
// When `bootstrapRepoClone` failed, `applyItems` pushed a failure row for every
// repo-source entry first, and then the main loop pushed a second row for the
// same key (spec resolution also failed, because the clone never appeared). The
// panel rendered two red rows per plugin and `failed` counted 2N instead of N.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { applyItems } from '../lib/sync-apply.js'

function scratchDir() {
  return mkdtempSync(join(tmpdir(), 'dsh-375-'))
}

function makeProfile() {
  const dir = scratchDir()
  // A profile only needs to exist for applyItems to get past its first check.
  return dir
}

test('a failed clone produces exactly one result per repo entry', async () => {
  const profileDir = makeProfile()
  const parent = scratchDir()
  const repoRoot = join(parent, 'repo-that-does-not-exist')
  try {
    const result = await applyItems(
      [{ kind: 'plugin', name: 'dsh-ctx-guard', source: 'repo' }],
      {
        profileDir,
        repoRoot,
        repoUrl: 'file:///nonexistent-xyz/plugin-repo',
        // A missing binary fails the clone deterministically and fast.
        gitBin: 'definitely-not-git-375',
      },
    )
    const keys = result.results.map((row) => row.key)
    assert.deepEqual(keys, ['plugin:dsh-ctx-guard'], `expected one row, got ${JSON.stringify(keys)}`)
    assert.equal(result.failed, 1, 'the failure must be counted once')
    assert.match(result.results[0].error, /克隆插件仓库失败|插件仓库/)
  } finally {
    rmSync(parent, { recursive: true, force: true })
    rmSync(profileDir, { recursive: true, force: true })
  }
})