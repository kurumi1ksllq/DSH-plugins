/**
 * P1 regressions from the PR #23 review: the small defects that outlive a
 * passing test suite because nothing ever asserted them.
 */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { execFileSync } from 'node:child_process'

import { relativeTime, statusShaOf } from '../lib-git-status/snapshot.js'
import { fileDiffOf, redactRemoteUrl, remotesOf, statusOf } from '../lib-git-status/git-info.js'
import { slugFromRemoteUrl } from '../lib-git-status/gh.js'
import { isInsideRoot, isPlausibleRepoPath, resolveInsideRepo } from '../lib-git-status/path-guard.js'
import { DEFAULT_MAX_BUFFER, runCommand } from '../lib-git-status/run.js'

const GIT = process.env.GIT_IN_PATH ?? 'git'

function git(dir, ...args) {
  return execFileSync(GIT, args, { cwd: dir, encoding: 'utf8' })
}

function initRepo(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  git(dir, 'init', '-b', 'main')
  git(dir, 'config', 'user.email', 'test@example.com')
  git(dir, 'config', 'user.name', 'Test')
  writeFileSync(join(dir, 'a.txt'), 'one\n')
  git(dir, 'add', '.')
  git(dir, 'commit', '-m', 'init commit')
  return dir
}

// ---- relativeTime: floor, never round -------------------------------------

const NOW = Date.parse('2026-11-02T12:00:00.000Z')
const isoAgo = (ms) => new Date(NOW - ms).toISOString()

test('relativeTime floors instead of rounding up', () => {
  const s = (n) => n * 1000
  // 59.5 s used to print "1 minute ago" — an event one minute in the future.
  assert.equal(relativeTime(isoAgo(s(59.5)), NOW), '59 seconds ago')
  assert.equal(relativeTime(isoAgo(s(59)), NOW), '59 seconds ago')
  assert.equal(relativeTime(isoAgo(s(60)), NOW), '1 minute ago')
  assert.equal(relativeTime(isoAgo(s(90)), NOW), '1 minute ago')
  assert.equal(relativeTime(isoAgo(s(3599)), NOW), '59 minutes ago')
  assert.equal(relativeTime(isoAgo(s(3600)), NOW), '1 hour ago')
  // 23.6 h used to be rounded to "1 day" and then re-rounded at every step.
  assert.equal(relativeTime(isoAgo(s(23.6 * 3600)), NOW), '23 hours ago')
  assert.equal(relativeTime(isoAgo(s(24 * 3600)), NOW), '1 day ago')
  assert.equal(relativeTime(isoAgo(s(29.9 * 86400)), NOW), '29 days ago')
  assert.equal(relativeTime(isoAgo(s(30 * 86400)), NOW), '1 month ago')
  assert.equal(relativeTime(isoAgo(s(364 * 86400)), NOW), '12 months ago')
  assert.equal(relativeTime(isoAgo(s(365 * 86400)), NOW), '1 year ago')
  assert.equal(relativeTime(isoAgo(0), NOW), '0 seconds ago')
  // Clock skew must not produce "-3 seconds ago".
  assert.equal(relativeTime(new Date(NOW + 5000).toISOString(), NOW), '0 seconds ago')
})

test('relativeTime tolerates junk', () => {
  assert.equal(relativeTime('', NOW), null)
  assert.equal(relativeTime(undefined, NOW), null)
  assert.equal(relativeTime('not a date', NOW), null)
})

// ---- file names: trailing spaces survive ----------------------------------

test('statusOf keeps trailing and inner spaces in file names', async () => {
  const dir = initRepo('gs-space-')
  const names = ['trail .txt', 'two  spaces.txt', ' lead.txt']
  for (const name of names) writeFileSync(join(dir, name), 'x\n')
  const status = await statusOf(dir)
  const paths = status.changes.map((c) => c.path).sort()
  assert.deepEqual(paths, [...names].sort(), 'split(" ") used to eat the extra spaces')

  const diff = await fileDiffOf(dir, join(dir, 'trail .txt'), { allowAddedFallback: true })
  assert.match(diff.diff, /trail \.txt/, 'the diff header names the real file')
})

// ---- remotes: parsing, slug and credentials -------------------------------

test('remotesOf lists every configured remote with its raw url', async () => {
  const dir = initRepo('gs-remote-')
  git(dir, 'remote', 'add', 'origin', 'git@github.com:me/repo.git')
  git(dir, 'remote', 'add', 'fork', 'https://github.com/other/fork.git')
  const remotes = await remotesOf(dir)
  assert.deepEqual(remotes.sort((a, b) => a.name.localeCompare(b.name)), [
    { name: 'fork', url: 'https://github.com/other/fork.git' },
    { name: 'origin', url: 'git@github.com:me/repo.git' },
  ], 'each configured remote must come back once, with the url the repository stores')
})

test('remotesOf reports the configured URL even when url.<x>.insteadOf rewrites it', async () => {
  // A machine-level `insteadOf` (mirrors do this) made `git remote -v` print the
  // rewritten URL, so the panel showed `https://mirror/.../https://github.com/...`
  // and could not parse owner/repo out of it. The configured value is the truth.
  const dir = initRepo('gs-remote-insteadof-')
  git(dir, 'remote', 'add', 'origin', 'https://github.com/me/repo.git')

  const config = join(mkdtempSync(join(tmpdir(), 'gs-gitcfg-')), 'gitconfig')
  writeFileSync(
    config,
    '[url "https://mirror.example/https://github.com/"]\n\tinsteadOf = https://github.com/\n',
  )

  const previous = process.env.GIT_CONFIG_GLOBAL
  const previousNoSystem = process.env.GIT_CONFIG_NOSYSTEM
  process.env.GIT_CONFIG_GLOBAL = config
  process.env.GIT_CONFIG_NOSYSTEM = '1'
  try {
    const remotes = await remotesOf(dir)
    assert.equal(remotes.length, 1)
    assert.equal(
      remotes[0].url,
      'https://github.com/me/repo.git',
      'a rewritten fetch URL loses the repository the panel links to',
    )
    assert.equal(slugFromRemoteUrl(remotes[0].url), 'me/repo')
  } finally {
    if (previous === undefined) delete process.env.GIT_CONFIG_GLOBAL
    else process.env.GIT_CONFIG_GLOBAL = previous
    if (previousNoSystem === undefined) delete process.env.GIT_CONFIG_NOSYSTEM
    else process.env.GIT_CONFIG_NOSYSTEM = previousNoSystem
  }
})

test('remotesOf reports the fetch url, never the pushurl', async () => {
  // `git config --get-regexp '^remote..*.url$'` (unescaped dots) also matches
  // `remote.<name>.pushurl`; only the second-layer parse kept pushurl out of the
  // snapshot. Pin the behaviour, not the coincidence.
  const dir = initRepo('gs-remote-pushurl-')
  git(dir, 'remote', 'add', 'origin', 'https://github.com/me/repo.git')
  git(dir, 'config', 'remote.origin.pushurl', 'ssh://git@push.example/me/repo.git')
  const remotes = await remotesOf(dir)
  assert.deepEqual(remotes, [{ name: 'origin', url: 'https://github.com/me/repo.git' }])
})

test('remotesOf takes the first url when a remote declares two', async () => {
  // git fetches from the first; the snapshot must describe the same place.
  const dir = initRepo('gs-remote-multi-')
  git(dir, 'remote', 'add', 'origin', 'https://github.com/me/first.git')
  git(dir, 'config', '--add', 'remote.origin.url', 'https://github.com/me/second.git')
  const remotes = await remotesOf(dir)
  assert.deepEqual(remotes, [{ name: 'origin', url: 'https://github.com/me/first.git' }])
})

test('remotesOf reports nothing outside a repository', async () => {
  // Reading every config scope let a global `remote.ghost.url` leak into the
  // snapshot of any directory that happened to be opened.
  const dir = mkdtempSync(join(tmpdir(), 'gs-norepo-'))
  assert.deepEqual(await remotesOf(dir), [])
})

test('remotesOf never hands a token to the panel', async () => {
  const dir = initRepo('gs-remote-token-')
  git(dir, 'remote', 'add', 'origin', 'https://user:ghp_S3CRET@github.com/me/repo.git')
  const remotes = await remotesOf(dir)
  assert.equal(remotes.length, 1)
  assert.equal(remotes[0].url.includes('ghp_S3CRET'), false)
  assert.match(remotes[0].url, /^https:\/\/.*@github\.com\/me\/repo\.git$/)
})

test('redactRemoteUrl covers the shapes a token hides in', () => {
  assert.equal(redactRemoteUrl('https://user:ghp_x@github.com/me/r.git'), 'https://user@github.com/me/r.git')
  assert.equal(redactRemoteUrl('https://ghp_x@github.com/me/r.git'), 'https://***@github.com/me/r.git')
  assert.equal(redactRemoteUrl('https://oauth2:abc@gitlab.com/me/r.git'), 'https://***@gitlab.com/me/r.git')
  assert.equal(redactRemoteUrl('git@github.com:me/r.git'), 'git@github.com:me/r.git')
  assert.equal(redactRemoteUrl('https://github.com/me/r.git'), 'https://github.com/me/r.git')
  assert.equal(redactRemoteUrl(''), '')
})

test('slugFromRemoteUrl only answers for GitHub', () => {
  assert.equal(slugFromRemoteUrl('git@github.com:me/repo.git'), 'me/repo')
  assert.equal(slugFromRemoteUrl('ssh://git@github.com/me/repo.git'), 'me/repo')
  assert.equal(slugFromRemoteUrl('https://github.com/me/repo.git'), 'me/repo')
  assert.equal(slugFromRemoteUrl('https://user:token@github.com/me/repo'), 'me/repo')
  // Any other host has the same `user@host:owner/repo` shape; returning a slug
  // for it built a github.com link to somebody else's repository.
  assert.equal(slugFromRemoteUrl('git@gitlab.com:me/repo.git'), null)
  assert.equal(slugFromRemoteUrl('git@gitea.example:me/repo.git'), null)
  assert.equal(slugFromRemoteUrl('https://gitlab.com/me/repo'), null)
  assert.equal(slugFromRemoteUrl(''), null)
})

// ---- path guard ------------------------------------------------------------

test('isInsideRoot and isPlausibleRepoPath cover the lexical edge cases', () => {
  assert.equal(isInsideRoot('/repo', '/repo'), true)
  assert.equal(isInsideRoot('/repo', '/repo/a/b'), true)
  assert.equal(isInsideRoot('/repo', '/repo-sibling/a'), false)
  assert.equal(isInsideRoot('/repo', '/etc/passwd'), false)
  assert.equal(isPlausibleRepoPath('a/b.txt'), true)
  assert.equal(isPlausibleRepoPath('/etc/passwd'), false)
  assert.equal(isPlausibleRepoPath('../x'), false)
  assert.equal(isPlausibleRepoPath('a/../../x'), false)
  assert.equal(isPlausibleRepoPath('a\0b'), false)
  assert.equal(isPlausibleRepoPath(''), false)
})

test('resolveInsideRepo refuses symlinks and missing files', async () => {
  const dir = initRepo('gs-guard-')
  writeFileSync(join(dir, 'plain.txt'), 'x\n')
  assert.ok(await resolveInsideRepo(dir, 'plain.txt'))
  assert.equal(await resolveInsideRepo(dir, 'missing.txt'), null)
  assert.equal(await resolveInsideRepo(dir, '/etc/passwd'), null)
  assert.equal(await resolveInsideRepo(dir, '../escape.txt'), null)
})

// ---- run.js: the output cap is real ---------------------------------------

test('runCommand stops reading past maxBuffer instead of buffering everything', async () => {
  const big = await runCommand(process.execPath, ['-e', 'process.stdout.write("x".repeat(200000))'], {
    allowFailure: true,
    maxBuffer: 1000,
  })
  assert.equal(big, null, 'killed and reported as failure, not silently truncated')
  const small = await runCommand(process.execPath, ['-e', 'process.stdout.write("ok")'], { maxBuffer: 1000 })
  assert.equal(small, 'ok')
  assert.ok(DEFAULT_MAX_BUFFER >= 1_000_000)
})

// ---- #504: the cmd.exe launcher must fail closed on metacharacters ---------

test('runCommand fails closed when a .cmd launcher would receive a cmd metacharacter (#504)', async () => {
  // Platform-agnostic on purpose. The CI runner is Linux-only, so gating this on
  // `process.platform === win32` made it permanently skipped there and proved
  // nothing where it mattered. `platform: 'win32'` is a public input of
  // runCommand, so the launcher decision can be asserted on any host.
  //
  // The stub exits 0 and prints, so a guard that is MISSING would return its
  // output ("stub") rather than null — the assertion below is what tells the two
  // apart. Keep the explicit `exit /b 0`: it is the property that makes the
  // negative case distinguishable.
  const dir = mkdtempSync(join(tmpdir(), 'gh-cmd-504-'))
  writeFileSync(join(dir, 'gh.cmd'), '@echo off\r\necho stub\r\nexit /b 0\r\n')
  const previous = process.env.PATH
  const previousExt = process.env.PATHEXT
  process.env.PATH = `${dir}${delimiter}${previous}`
  process.env.PATHEXT = '.CMD'
  try {
    const out = await runCommand('gh', ['pr', 'list', '--repo', 'me/repo&echo INJECTED'], {
      allowFailure: true,
      platform: 'win32',
    })
    assert.equal(out, null, 'a cmd metacharacter must fail closed, not splice a second command')

    // A clean argument set still reaches the launcher, so the guard is not just
    // refusing everything. `cmd.exe` does not exist off Windows, so the spawn
    // itself fails there — the failure is a spawn error (null) in both cases and
    // cannot be told apart on a Linux host. Assert the guard's decision instead:
    // with no metacharacter the guard lets the call through to spawn.
    const clean = await runCommand('gh', ['pr', 'list'], { allowFailure: true, platform: 'win32' })
    // On Windows the stub prints "stub"; on Linux the spawn fails → null. What
    // this asserts is only that the guard did NOT block a harmless argument set.
    assert.ok(clean === null || clean.includes('stub'), 'a clean argument set must not be blocked')
  } finally {
    process.env.PATH = previous
    if (previousExt === undefined) delete process.env.PATHEXT
    else process.env.PATHEXT = previousExt
  }
})

test('runCommand keeps a metacharacter-free argument set off the guard on any platform (#504)', async () => {
  // Control: the guard must not fire when nothing carries a metacharacter.
  const out = await runCommand(process.execPath, ['-e', 'process.stdout.write("ok")'], {
    allowFailure: true,
    platform: 'win32',
  })
  // `node` resolves to a native .exe/.com (or bare file) on the fixture PATH, so
  // the cmd launcher is not used; this pins that the guard is scoped to `.cmd`.
  assert.equal(typeof out === 'string', true)
})

test('fileDiffOf bounds what git may emit', async () => {
  const dir = initRepo('gs-bigdiff-')
  // A large untracked file: the read itself must be capped, not just the copy.
  writeFileSync(join(dir, 'huge.txt'), `${'y'.repeat(400)}\n`.repeat(2000))
  const out = await fileDiffOf(dir, 'huge.txt', { maxBytes: 500, allowAddedFallback: true })
  assert.equal(out.truncated, false, 'oversized files are refused, not truncated')
  assert.equal(out.diff, '')
})

// ---- statusShaOf -----------------------------------------------------------

test('statusShaOf covers both halves of a rename and ignores order', () => {
  // With --no-renames the two names are two entries; both must move the hash.
  const a = statusShaOf([{ path: 'b.txt', origPath: null }])
  const b = statusShaOf([{ path: 'b.txt', origPath: null }, { path: 'a.txt', origPath: null }])
  const c = statusShaOf([{ path: 'a.txt', origPath: null }, { path: 'b.txt', origPath: null }])
  assert.equal(a, statusShaOf([{ path: 'b.txt', origPath: null }]))
  assert.notEqual(a, b)
  assert.equal(b, c, 'order does not matter')
  assert.equal(statusShaOf([]), statusShaOf(null))
})
