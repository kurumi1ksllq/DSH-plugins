// Contract tests for scripts/check-bundle-versions.mjs rule 1 (engines.dsh).
//
// Rule 1 exists so a bundle declares the DSH runtime it is built for. Its old
// form pinned one literal range (`^0.2.0`), which turned the gate into "every
// bundle must claim the 0.2 line" and made a bundle that had migrated to the
// running 0.3.0-rc.1 fail for being MORE accurate. These cases pin both sides:
// a migrated declaration passes, the legacy line still passes during the
// migration, and a declaration outside every targeted line still fails.
//
// Each case builds its own workspace and runs the script through --root, so no
// private helper is imported and this repository is never touched.

import assert from 'node:assert/strict'
import { test, after } from 'node:test'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const SCRIPT = join(here, '..', 'scripts', 'check-bundle-versions.mjs')

const GIT_ENV = (() => {
  const home = mkdtempSync(join(tmpdir(), 'dsh-engines-git-home-'))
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
  const r = spawnSync(process.execPath, [SCRIPT, '--root', rootDir], { encoding: 'utf8' })
  return { status: r.status, out: (r.stdout ?? '') + (r.stderr ?? '') }
}

/** A tagged, CHANGELOG-documented one-bundle workspace with the given engines.dsh. */
function makeWorkspace(dshRange) {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-engines-'))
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

test('a bundle migrated to the running DSH line passes rule 1', () => {
  const dir = makeWorkspace('^0.3.0-rc.1')
  const r = run(dir)
  assert.equal(r.status, 0, 'a migrated engines.dsh must not be a packaging problem: ' + r.out)
  assert.doesNotMatch(r.out, /does not admit any expected range/)
})

test('the legacy 0.2 line still passes while the workspace migrates', () => {
  const dir = makeWorkspace('^0.2.0')
  const r = run(dir)
  assert.equal(r.status, 0, 'an unmigrated bundle must stay green: ' + r.out)
})

test('a declaration outside every targeted DSH line fails rule 1', () => {
  // Reverting EXPECTED_DSH_RANGES to a single `^0.2.0` entry would let this case
  // fail for the wrong reason only if it stopped being reported; the assertion
  // names the rule-1 message so an unrelated failure cannot satisfy it.
  const dir = makeWorkspace('^0.1.0')
  const r = run(dir)
  assert.equal(r.status, 1, 'a stale line must be reported: ' + r.out)
  assert.match(r.out, /does not admit any expected range/)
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
