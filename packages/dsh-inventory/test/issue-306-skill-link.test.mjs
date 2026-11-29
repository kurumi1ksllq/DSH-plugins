/**
 * #306 — two related defects found while verifying #277.
 *
 * 1. PRODUCT: `linkSkillToRoot` treats an occupied path as success via
 *    `existsSync`, which is FALSE for a dangling symlink. A link left pointing
 *    at a deleted vault therefore falls through to `symlinkSync` (EEXIST) and
 *    then `cpSync`, which refuses to write over a non-directory — the reinstall
 *    fails on a path the function had just declared free.
 *
 * 2. TESTS: `withTempHome` isolates `DSH_HOME` but not `DSH_AGENTS_HOME`, so
 *    `skillRootOf` falls back to the REAL `~/.agents/skills`. Every run leaves
 *    a symlink into a throwaway vault there; the next run finds it dangling and
 *    fails. Running the suite twice in a row must be green both times.
 */
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, lstatSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { syncApply } from '../lib/sync-service.js'

const scratch = []
after(() => {
  for (const dir of scratch) {
    try {
      rmSync(dir, { recursive: true, force: true })
    } catch {
      // A temp leftover is harmless.
    }
  }
})
const track = (dir) => (scratch.push(dir), dir)

const MANIFEST = JSON.stringify({
  manifestVersion: 1,
  generatedAt: 0,
  repo: 'o/r',
  ref: 'main',
  plugins: [],
  mcp: [],
  skills: [{ kind: 'skill', name: 'ui-design', platform: 'any' }],
})

/** A world whose skill root is a throwaway directory, never the real one. */
function makeWorld({ danglingLink = false } = {}) {
  const profile = track(mkdtempSync(join(tmpdir(), 'i306-profile-')))
  writeFileSync(join(profile, 'package.json'), '{"name":"p","dependencies":{}}')
  const repoRoot = track(mkdtempSync(join(tmpdir(), 'i306-repo-')))
  mkdirSync(join(repoRoot, 'skills', 'ui-design'), { recursive: true })
  writeFileSync(join(repoRoot, 'skills', 'ui-design', 'SKILL.md'), '# ui-design')
  const vaultDir = track(mkdtempSync(join(tmpdir(), 'i306-vault-')))
  const skillRoot = track(mkdtempSync(join(tmpdir(), 'i306-root-')))
  if (danglingLink) {
    // The exact shape a previous run leaves behind: a link whose vault is gone.
    symlinkSync(join(vaultDir, 'vanished'), join(skillRoot, 'ui-design'), 'dir')
  }
  return { profile, repoRoot, vaultDir, skillRoot, home: track(mkdtempSync(join(tmpdir(), 'i306-home-'))) }
}

function apply(world) {
  const previousHome = process.env.DSH_HOME
  process.env.DSH_HOME = world.home
  return syncApply({
    snapshot: { packages: [], mcp: [], skills: [] },
    state: { repo: 'o/r', ref: 'main', path: 'dsh-manifest.json', token: '', annotations: {}, lastPullAt: 0, lastPushAt: 0 },
    selection: ['skill:ui-design'],
    options: {
      profileDir: world.profile,
      repoRoot: world.repoRoot,
      vaultDir: world.vaultDir,
      skillRoot: world.skillRoot,
      capabilities: { platform: 'linux', hasCommand: () => false, gpu: false },
      fetchImpl: async () => ({ ok: true, status: 200, text: async () => MANIFEST }),
    },
  }).finally(() => {
    if (previousHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previousHome
  })
}

test('reinstalling over a dangling link succeeds instead of failing (#306)', async () => {
  const world = makeWorld({ danglingLink: true })
  const result = await apply(world)

  assert.equal(result.applied, 1, 'the skill installs: ' + JSON.stringify(result.results))
  const link = join(world.skillRoot, 'ui-design')
  assert.ok(existsSync(link), 'the link now resolves to the new vault copy')
  assert.ok(lstatSync(link).isSymbolicLink(), 'and it is still a link, not a copy')
})

test('a link that already resolves is left alone (#306)', async () => {
  const world = makeWorld()
  const first = await apply(world)
  assert.equal(first.applied, 1)
  // Second run: the link exists and resolves, so it must not be replaced.
  const second = await apply(world)
  assert.equal(second.applied, 1, 'a repeat install stays green')
})

