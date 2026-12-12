// Contract tests for scripts/check-bundle-versions.mjs rule 1 (engines.dsh).
//
// Rule 1 exists so a bundle declares the DSH runtime it is built for. Its first
// form pinned one literal range (`^0.2.0`), which turned the gate into "every
// bundle must claim the 0.2 line". A later form matched a minor line by regex,
// which let `^0.3.1` and `^0.3.0-rc.2` pass while the host skips the bundle —
// the very failure rule 1 is supposed to catch.
//
// These cases pin the contract that actually matters: the declaration must
// ACCEPT the target runtime under SemVer semantics. A bundle still on the legacy
// 0.2 line is reported as a migration note, not a failure, so the nine bundles
// can move one at a time.
//
// Each case builds its own workspace and runs the script through --root, so no
// private helper is imported and this repository is never touched.

import assert from 'node:assert/strict'
import { test, after } from 'node:test'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const ROOT = join(here, '..')
const SCRIPT = join(ROOT, 'scripts', 'check-bundle-versions.mjs')
// Workspace-local scratch, per the repository rule that temporary artifacts stay
// inside the workspace. mkdtempSync adds the unique suffix per case.
const SCRATCH_ROOT = join(ROOT, '.tmp', 'check-bundle-versions-engines')

const GIT_ENV = (() => {
  mkdirSync(SCRATCH_ROOT, { recursive: true })
  const home = mkdtempSync(join(SCRATCH_ROOT, 'git-home-'))
  const globalConfig = join(home, '.gitconfig')
  writeFileSync(globalConfig, '')
  return { HOME: home, GIT_CONFIG_GLOBAL: globalConfig, GIT_CONFIG_NOSYSTEM: '1' }
})()

const scratch = []
after(() => {
  try { rmSync(GIT_ENV.HOME, { recursive: true, force: true }) } catch { /* ignore */ }
  for (const dir of scratch) {
    try { rmSync(dir, { recursive: true, force: true }) } catch { /* ignore */ }
  }
})

function sh(cwd, ...args) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, ...GIT_ENV } })
  if (r.status !== 0) throw new Error('git ' + args.join(' ') + ': ' + (r.stderr ?? ''))
  return (r.stdout ?? '').trim()
}

function run(rootDir) {
  // The SUT shells out to git too; without this env a host mirror `insteadOf` or
  // `commit.gpgSign` can turn a rule-1 case red for an unrelated reason.
  const r = spawnSync(process.execPath, [SCRIPT, '--root', rootDir], {
    encoding: 'utf8',
    env: { ...process.env, ...GIT_ENV },
  })
  return { status: r.status, out: (r.stdout ?? '') + (r.stderr ?? '') }
}

/** A tagged, CHANGELOG-documented one-bundle workspace with the given engines.dsh. */
function makeWorkspace(dshRange) {
  mkdirSync(SCRATCH_ROOT, { recursive: true })
  const dir = mkdtempSync(join(SCRATCH_ROOT, 'ws-'))
  scratch.push(dir)
  const name = 'demo-bundle'
  const version = '1.0.0'
  const bundle = join(dir, 'packages', name)
  mkdirSync(join(bundle, 'lib'), { recursive: true })
  mkdirSync(join(bundle, 'test'), { recursive: true })
  writeFileSync(join(bundle, 'package.json'), JSON.stringify({
    name,
    version,
    engines: { dsh: dshRange },
    scripts: { test: 'node --test test/*.test.mjs' },
    dsh: { bundle: { patch: './cordis.patch.yml' } },
  }, null, 2) + '\n')
  writeFileSync(join(bundle, 'cordis.patch.yml'), '# fake\n')
  writeFileSync(join(bundle, 'lib', 'a.js'), 'module.exports = 1\n')
  writeFileSync(join(bundle, 'test', 'a.test.mjs'), '// test\n')
  writeFileSync(join(dir, 'CHANGELOG.md'), '# CHANGELOG\n\n## Unreleased\n\n### ' + name + ' ' + version + ' — init\n')
  sh(dir, 'init', '-q')
  sh(dir, 'checkout', '-q', '-b', 'main')
  sh(dir, 'config', 'user.email', 'a@b.c')
  sh(dir, 'config', 'user.name', 'test')
  sh(dir, 'add', '-A')
  sh(dir, 'commit', '-qm', 'init')
  sh(dir, 'tag', name + '@' + version)
  return dir
}

test('a declaration that accepts the target runtime passes rule 1', () => {
  const dir = makeWorkspace('^0.3.0-rc.1')
  const r = run(dir)
  assert.equal(r.status, 0, 'a migrated engines.dsh must not be a packaging problem: ' + r.out)
  assert.doesNotMatch(r.out, /legacy/)
})

test('a legacy 0.2 declaration passes with a migration note', () => {
  const dir = makeWorkspace('^0.2.0')
  const r = run(dir)
  assert.equal(r.status, 0, 'an unmigrated bundle must stay green: ' + r.out)
  assert.match(r.out, /still on the legacy 0\.2 line/)
})

test('a legacy range written as a bounded interval is recognised at either end', () => {
  // `>=0.2.2-rc.2 <0.3.0-0` accepts 0.2.99 but NOT 0.2.0. Probing only the floor
  // called this range "admits neither" instead of "still on 0.2".
  const dir = makeWorkspace('>=0.2.2-rc.2 <0.3.0-0')
  const r = run(dir)
  assert.equal(r.status, 0, 'a bounded 0.2 interval is still the legacy line: ' + r.out)
  assert.match(r.out, /still on the legacy 0\.2 line/)
})

test('a lower bound above the target is reported, not waved through', () => {
  // The defect this file was rewritten for: `^0.3.1` mentions 0.3, so a
  // minor-line regex passed it, but 0.3.0-rc.1 does not satisfy it and the host
  // skips the bundle.
  for (const range of ['^0.3.1', '>=0.3.1', '~0.3.1', '^0.3.0-rc.2', '^0.3.0-rc.10']) {
    const dir = makeWorkspace(range)
    const r = run(dir)
    assert.equal(r.status, 1, range + ' must not satisfy the target 0.3.0-rc.1: ' + r.out)
    assert.match(r.out, /admits neither the target/)
  }
})

test('a declaration outside every targeted DSH line fails rule 1', () => {
  const dir = makeWorkspace('^0.1.0')
  const r = run(dir)
  assert.equal(r.status, 1, 'a stale line must be reported: ' + r.out)
  assert.match(r.out, /admits neither the target/)
})

test('an unparseable range is reported instead of silently passing', () => {
  const dir = makeWorkspace('latest')
  const r = run(dir)
  assert.equal(r.status, 1, 'a non-SemVer range must fail: ' + r.out)
  assert.match(r.out, /not a usable SemVer range/)
})

test('a missing engines.dsh is still reported', () => {
  const dir = makeWorkspace('^0.3.0-rc.1')
  const manifestPath = join(dir, 'packages', 'demo-bundle', 'package.json')
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  delete manifest.engines
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n')
  sh(dir, 'add', '-A')
  sh(dir, 'commit', '-qm', 'chore: drop engines')
  const r = run(dir)
  assert.equal(r.status, 1, 'no engines.dsh must fail: ' + r.out)
  assert.match(r.out, /no engines\.dsh/)
})
