/**
 * #277 R8 F3: `undo` only rolls back git, and says so as if that were the whole
 * story. `pnpm install` and the client build leave state OUTSIDE git
 * (`node_modules/`, the regenerated `client.js`), which `git reset --hard`
 * does not touch. The update then reports "checkout restored" while the tree is
 * a mix of the old commit and the new install — the next start loads code the
 * old commit never had.
 *
 * The fix keeps the git rollback and adds an explicit statement of what was NOT
 * rolled back, so the panel tells the user to run the install again.
 */
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { performUpdate } from '../lib/plugin-update.js'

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

function git(dir, ...args) {
  return execFileSync('git', args, { cwd: dir, encoding: 'utf8' })
}

/** An origin one commit ahead, plus a clone of it. */
function makeWorld() {
  const origin = track(mkdtempSync(join(tmpdir(), 'r8f3-origin-')))
  git(origin, 'init', '-q', '-b', 'main')
  git(origin, 'config', 'user.email', 't@example.com')
  git(origin, 'config', 'user.name', 'T')
  mkdirSync(join(origin, 'packages', 'dsh-one'), { recursive: true })
  writeFileSync(join(origin, 'packages', 'dsh-one', 'package.json'), JSON.stringify({ name: 'dsh-one', version: '0.1.0' }))
  writeFileSync(join(origin, 'packages', 'dsh-one', 'index.js'), 'export const one = 1\n')
  writeFileSync(join(origin, 'pnpm-lock.yaml'), 'lockfileVersion: 9\n')
  git(origin, 'add', '.')
  git(origin, 'commit', '-q', '-m', 'one')

  const repo = track(mkdtempSync(join(tmpdir(), 'r8f3-repo-')))
  git(repo, 'clone', '-q', origin, repo)
  git(repo, 'config', 'user.email', 't@example.com')
  git(repo, 'config', 'user.name', 'T')

  // The update changes the lockfile, so needsInstall() says yes.
  writeFileSync(join(origin, 'packages', 'dsh-one', 'package.json'), JSON.stringify({ name: 'dsh-one', version: '0.2.0' }))
  writeFileSync(join(origin, 'pnpm-lock.yaml'), 'lockfileVersion: 9\n# changed\n')
  git(origin, 'add', '.')
  git(origin, 'commit', '-q', '-m', 'bump')

  return { origin, repo, stateDir: track(mkdtempSync(join(tmpdir(), 'r8f3-state-'))) }
}

test('a failed pnpm install says the install state was NOT rolled back (#277 R8 F3)', async () => {
  const { repo, stateDir } = makeWorld()
  const from = git(repo, 'rev-parse', 'HEAD').trim()

  const result = await performUpdate({
    repo,
    stateDir,
    respond: () => {},
    // The seam: pretend pnpm ran and failed. The checkout moved, so the undo
    // path is the one under test.
    runInCommand: async () => ({ ok: false, error: 'ERR_PNPM_NO_NETWORK' }),
  })

  assert.equal(result.ok, false)
  assert.equal(git(repo, 'rev-parse', 'HEAD').trim(), from, 'the checkout is still rolled back')
  // The message must admit that the install's state is still the new one.
  assert.match(result.error, /node_modules|install/i, 'the failure names the install state')
  assert.match(result.error, /未回滚|not rolled back/i, 'the failure says it was not rolled back')
})

test('a failed build says the generated artifacts were NOT rolled back (#277 R8 F3)', async () => {
  const origin = track(mkdtempSync(join(tmpdir(), 'r8f3b-origin-')))
  git(origin, 'init', '-q', '-b', 'main')
  git(origin, 'config', 'user.email', 't@example.com')
  git(origin, 'config', 'user.name', 'T')
  mkdirSync(join(origin, 'packages', 'dsh-inventory', 'client'), { recursive: true })
  writeFileSync(join(origin, 'packages', 'dsh-inventory', 'package.json'), JSON.stringify({ name: 'dsh-inventory', version: '0.1.0' }))
  writeFileSync(join(origin, 'packages', 'dsh-inventory', 'client', 'part.js'), 'export const part = 1\n')
  git(origin, 'add', '.')
  git(origin, 'commit', '-q', '-m', 'one')

  const repo = track(mkdtempSync(join(tmpdir(), 'r8f3b-repo-')))
  git(repo, 'clone', '-q', origin, repo)
  git(repo, 'config', 'user.email', 't@example.com')
  git(repo, 'config', 'user.name', 'T')

  // A change under client/ is what needsBuild() looks for.
  writeFileSync(join(origin, 'packages', 'dsh-inventory', 'client', 'part.js'), 'export const part = 2\n')
  writeFileSync(join(origin, 'packages', 'dsh-inventory', 'package.json'), JSON.stringify({ name: 'dsh-inventory', version: '0.2.0' }))
  git(origin, 'add', '.')
  git(origin, 'commit', '-q', '-m', 'bump')

  const stateDir = track(mkdtempSync(join(tmpdir(), 'r8f3b-state-')))
  const from = git(repo, 'rev-parse', 'HEAD').trim()

  const result = await performUpdate({
    repo,
    stateDir,
    respond: () => {},
    runInCommand: async (cwd, file, args) =>
      args.includes('install') ? { ok: true } : { ok: false, error: 'build exploded' },
  })

  assert.equal(result.ok, false)
  assert.equal(git(repo, 'rev-parse', 'HEAD').trim(), from)
  assert.match(result.error, /client\.js|generated|产物/i, 'the failure names the generated artifact')
  assert.match(result.error, /未回滚|not rolled back/i)
})
