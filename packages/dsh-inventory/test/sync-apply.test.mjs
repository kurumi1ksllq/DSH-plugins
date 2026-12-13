import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

import { applyItems, bootstrapRepoClone, findPackageDir, resolveSpec, writePluginDependencies } from '../lib/sync-apply.js'

// #145: every scratch directory this file makes is registered and removed at the
// end of the run. Leaving them behind accumulated hundreds of dsh-* trees in the
// OS temp dir on every full test run.
const scratchRegistry = []
after(() => {
  for (const dir of scratchRegistry) {
    try {
      rmSync(dir, { recursive: true, force: true })
    } catch {
      // Windows may still hold a handle; a temp leftover is harmless.
    }
  }
})

/** Register a directory for cleanup at the end of the run. */
function track(dir) {
  scratchRegistry.push(dir)
  return dir
}

function scratch() {
  return track(mkdtempSync(join(tmpdir(), 'dsh-apply-')))
}

/** A profile directory with a package.json, as dsh actually stores it. */
function makeProfile(dependencies = {}) {
  const dir = scratch()
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'profile', dependencies }, null, 2))
  return dir
}

/** A plugin repository clone with packages/<name>/package.json. */
function makeRepo(packages) {
  const root = scratch()
  mkdirSync(join(root, 'packages'), { recursive: true })
  for (const [dir, name] of Object.entries(packages)) {
    mkdirSync(join(root, 'packages', dir), { recursive: true })
    writeFileSync(join(root, 'packages', dir, 'package.json'), JSON.stringify({ name, version: '1.0.0' }))
  }
  return root
}

test('resolveSpec points a repo-sourced plugin at the local clone', () => {
  const repoRoot = makeRepo({ 'dsh-ctx-guard': 'dsh-ctx-guard' })
  const result = resolveSpec({ kind: 'plugin', name: 'dsh-ctx-guard', source: 'repo' }, { repoRoot })
  assert.equal(result.spec.startsWith('link:'), true)
  assert.equal(result.spec.includes(join('packages', 'dsh-ctx-guard')), true)
})

test('resolveSpec fails per item when the local clone is absent', () => {
  const result = resolveSpec({ kind: 'plugin', name: 'x', source: 'repo' }, { repoRoot: null })
  assert.match(result.error, /没有找到插件仓库副本/)
})

test('resolveSpec uses the npm version, defaulting to latest', () => {
  assert.equal(resolveSpec({ kind: 'plugin', name: 'a', source: 'npm', version: '1.2.3' }).spec, '1.2.3')
  assert.equal(resolveSpec({ kind: 'plugin', name: 'a', source: 'npm' }).spec, 'latest')
})

test('resolveSpec passes a git spec through unchanged', () => {
  const spec = 'git+https://github.com/o/r.git'
  assert.equal(resolveSpec({ kind: 'plugin', name: 'a', source: 'git', spec }).spec, spec)
})

test('resolveSpec rejects non-plugins and unknown sources', () => {
  assert.match(resolveSpec({ kind: 'skill', name: 's' }).error, /不是插件/)
  assert.match(resolveSpec({ kind: 'plugin', name: 'a', source: 'weird' }).error, /来源无法解析/)
})

test('findPackageDir matches by package name, not directory name', () => {
  const root = makeRepo({ 'dsh-prompt-inject': '@local/dsh-prompt-inject' })
  const found = findPackageDir(root, '@local/dsh-prompt-inject')
  assert.ok(found)
  assert.equal(found.includes('dsh-prompt-inject'), true)
  assert.equal(findPackageDir(root, 'nope'), null)
})

test('findPackageDir finds a bundle nested one level deeper', () => {
  const root = scratch()
  mkdirSync(join(root, 'packages', 'dsh-websearch-failover', 'plugin'), { recursive: true })
  writeFileSync(
    join(root, 'packages', 'dsh-websearch-failover', 'plugin', 'package.json'),
    JSON.stringify({ name: 'dsh-websearch-failover' }),
  )
  const found = findPackageDir(root, 'dsh-websearch-failover')
  assert.equal(found.includes('plugin'), true)
})

test('writePluginDependencies only rewrites what actually changed', () => {
  const dir = makeProfile({ a: '1.0.0' })
  const result = writePluginDependencies(dir, [
    { entry: { name: 'a' }, spec: '1.0.0' },
    { entry: { name: 'b' }, spec: 'link:E:/x' },
  ])
  assert.deepEqual(result.changed, ['b'])
  const written = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
  assert.equal(written.dependencies.a, '1.0.0')
  assert.equal(written.dependencies.b, 'link:E:/x')
})

test('writePluginDependencies leaves the file alone when nothing changed', () => {
  const dir = makeProfile({ a: '1.0.0' })
  const before = readFileSync(join(dir, 'package.json'), 'utf8')
  const result = writePluginDependencies(dir, [{ entry: { name: 'a' }, spec: '1.0.0' }])
  assert.deepEqual(result.changed, [])
  assert.equal(readFileSync(join(dir, 'package.json'), 'utf8'), before)
})

test('applyItems reports per-item failures without aborting the batch', async () => {
  const profileDir = makeProfile()
  const repoRoot = makeRepo({ 'dsh-ctx-guard': 'dsh-ctx-guard' })
  const result = await applyItems(
    [
      { kind: 'plugin', name: 'dsh-ctx-guard', source: 'repo' },
      { kind: 'plugin', name: 'ghost', source: 'repo' },
    ],
    { profileDir, repoRoot, pnpmBin: 'definitely-not-pnpm' },
  )
  const byKey = new Map(result.results.map((r) => [r.key, r]))
  // The ghost never reached pnpm: it failed at spec resolution.
  assert.match(byKey.get('plugin:ghost').error, /插件仓库里没有 ghost/)
  // The real one reached pnpm, which is missing here.
  assert.match(byKey.get('plugin:dsh-ctx-guard').error, /pnpm install 失败/)
  assert.equal(result.failed, 2)
})

test('applyItems rolls back dependencies when install fails (issue #8)', async () => {
  const profileDir = makeProfile()
  const repoRoot = makeRepo({ 'dsh-ctx-guard': 'dsh-ctx-guard' })
  const result = await applyItems([{ kind: 'plugin', name: 'dsh-ctx-guard', source: 'repo' }], {
    profileDir,
    repoRoot,
    pnpmBin: 'definitely-not-pnpm',
  })
  assert.equal(result.ok, false)
  // The failed install must NOT leave a rewritten package.json behind: a
  // `link:` dependency on a path that was never installed can break the next
  // DSH startup without the user knowing why.
  const written = JSON.parse(readFileSync(join(profileDir, 'package.json'), 'utf8'))
  assert.equal(written.dependencies['dsh-ctx-guard'], undefined)
})

test('applyItems rejects an unusable profile directory', async () => {
  const result = await applyItems([], { profileDir: '/nonexistent-profile' })
  assert.equal(result.ok, false)
  assert.match(result.error, /找不到 profile 目录/)
})

test('applyItems refuses mcp entries instead of pretending to install them', async () => {
  const result = await applyItems([{ kind: 'mcp', name: 'context7' }], { profileDir: makeProfile() })
  assert.match(result.results[0].error, /暂不支持自动安装/)
})

test('applyItems refuses traversal / absolute / nested skill names with no files written', async () => {
  const profileDir = makeProfile()
  const workdir = scratch()
  const result = await applyItems(
    [
      { kind: 'skill', name: '../../evil' },
      { kind: 'skill', name: 'C:/evil' },
      { kind: 'skill', name: 'a/b' },
      { kind: 'skill', name: 'UPPER' },
    ],
    { profileDir, vaultDir: workdir, repoRoot: workdir },
  )
  const byKey = new Map(result.results.map((r) => [r.key, r]))
  for (const name of ['../../evil', 'C:/evil', 'a/b', 'UPPER']) {
    assert.match(byKey.get(`skill:${name}`).error, /非法技能名/)
  }
  assert.equal(result.failed, 4)
  assert.equal(result.applied, 0)
  // Nothing escaped anywhere: the scratch dir stays empty.
  assert.deepEqual(readdirSync(workdir), [])
  // package.json untouched too (skills never touch it, but guard anyway).
  assert.deepEqual(JSON.parse(readFileSync(join(profileDir, 'package.json'), 'utf8')).dependencies, {})
})

// ---- bootstrapRepoClone(issue #287)----

/**
 * A real git binary, discovered explicitly: `$GIT_BIN`, then `where`/`which`.
 *
 * The clone cases used to drive a `#!/bin/sh` stub. Windows cannot execute a
 * shell script at all, so execFile answered ENOENT and the host looked broken
 * (#531). The fixtures below clone a REAL local repository instead: same code
 * path, no network, no platform shim, and `options.gitBin` gets an absolute path
 * rather than a bare name.
 * @returns {string|null} absolute path, or null when this machine has no git
 */
function discoverGit() {
  const listed = []
  try {
    const out = execFileSync(process.platform === 'win32' ? 'where' : 'which', ['git'], { encoding: 'utf8' })
    for (const line of out.split(/\r?\n/)) if (line.trim() !== '') listed.push(line.trim())
  } catch {
    // No where/which, or no git on PATH: the candidates below still get probed.
  }
  for (const candidate of [process.env.GIT_BIN, ...listed, 'git']) {
    if (typeof candidate !== 'string' || candidate.trim() === '') continue
    try {
      execFileSync(candidate, ['--version'], { stdio: 'ignore' })
      return candidate
    } catch {
      // Not runnable here; try the next candidate.
    }
  }
  return null
}

const GIT_BIN = discoverGit()
const NO_GIT = GIT_BIN === null ? '本机没有可用的 git 可执行文件 (#531 的 clone 用例需要真实 git)' : false

/** `file://` URL of a path, the form git takes on every platform. */
function fileUrlOf(path) {
  return pathToFileURL(path).href
}

/** A real local repository standing in for the plugin repo (no network). */
function makeUpstreamRepo() {
  const dir = scratch()
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'dsh-upstream' }))
  const git = (args) => execFileSync(GIT_BIN, ['-C', dir, ...args], { stdio: 'ignore' })
  git(['init', '--quiet', '--initial-branch=main'])
  git(['add', '-A'])
  // A commit needs an identity, and a machine-wide signing config must not turn
  // this fixture into a gpg prompt.
  git(['-c', 'user.email=test@example.invalid', '-c', 'user.name=test', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'seed'])
  return fileUrlOf(dir)
}

test('bootstrapRepoClone clones into a fresh (nested) repo root', { skip: NO_GIT }, async () => {
  const repoUrl = makeUpstreamRepo()
  const repoRoot = join(scratch(), 'deep', 'plugin-repo')
  const result = await bootstrapRepoClone({ repoUrl, repoRoot, gitBin: GIT_BIN })
  assert.equal(result.ok, true)
  assert.equal(result.cloned, true)
  assert.equal(existsSync(join(repoRoot, 'package.json')), true)
})

test('bootstrapRepoClone keeps an existing clone untouched', async () => {
  const repoRoot = scratch()
  mkdirSync(join(repoRoot, 'keep'), { recursive: true })
  const result = await bootstrapRepoClone({
    repoUrl: 'https://example.invalid/r.git',
    repoRoot,
    gitBin: 'dsh-no-such-git-287',
  })
  assert.equal(result.ok, true)
  assert.equal(result.cloned, false)
  assert.equal(existsSync(join(repoRoot, 'keep')), true)
})

test('bootstrapRepoClone reports a missing git binary in Chinese, not a ReferenceError', async () => {
  const repoRoot = join(scratch(), 'nope')
  const result = await bootstrapRepoClone({
    repoUrl: 'https://example.invalid/r.git',
    repoRoot,
    gitBin: 'dsh-no-such-git-287',
  })
  assert.equal(result.ok, false)
  assert.match(result.error, /克隆插件仓库失败/)
  assert.match(result.error, /找不到 git/)
  assert.doesNotMatch(result.error, /ReferenceError|not defined/)
})

test('bootstrapRepoClone surfaces clone stderr and cleans the slate for retry', { skip: NO_GIT }, async () => {
  // A `file://` URL that is not a repository: git itself produces the exit-128
  // stderr this case asserts on, so the fixture cannot drift from real git.
  const repoUrl = fileUrlOf(join(scratch(), 'missing-repo'))
  const repoRoot = join(scratch(), 'retry')
  const result = await bootstrapRepoClone({
    repoUrl,
    repoRoot,
    gitBin: GIT_BIN,
  })
  assert.equal(result.ok, false)
  assert.match(result.error, /克隆插件仓库失败/)
  assert.match(result.error, /退出码 128/)
  assert.match(result.error, /Could not read from remote repository/)
  // 失败后目录被清掉,下次重试从「没有副本」开始。
  assert.equal(existsSync(repoRoot), false)
})
