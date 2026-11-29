// Smoke contract for the adopted agency-agents fork bundle (#316).
//
// The upstream vitest suite needs 30+ devDependencies this workspace does not
// install (the host on this machine is 0.2.2-rc.5, upstream devDeps target
// 0.2.3-alpha). These tests pin the minimum a DSH host needs from the bundle:
// its exports resolve, its patch names the package it ships, and the lib
// entry parses as JavaScript. Breaking any of them turns a host-side load
// failure into a red CI row instead of a silently dead plugin.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { existsSync, globSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const PKG = join(here, '..')
const manifest = JSON.parse(readFileSync(join(PKG, 'package.json'), 'utf8'))
const NAME = '@michengai/dsh-agency-agents-fork'
const UPSTREAM = "@michengai/dsh-agency-agents" // without the -fork suffix

test('manifest self-describes the fork bundle', () => {
  assert.equal(manifest.name, NAME)
  assert.ok(manifest.dsh?.bundle?.patch, 'dsh.bundle.patch must be declared')
  assert.ok(existsSync(join(PKG, manifest.dsh.bundle.patch)), 'patch file must exist')
  assert.ok(manifest.engines?.dsh, 'engines.dsh must be declared')
  assert.equal(manifest.license, 'Apache-2.0')
})

test('every export target exists on disk', () => {
  for (const [key, value] of Object.entries(manifest.exports ?? {})) {
    const rel = typeof value === 'string' ? value : value?.default
    assert.ok(rel, 'export ' + key + ' must map to a path')
    if (rel.includes('*')) {
      // glob exports (./locale/*.json): the pattern must match at least one file
      const hits = globSync(join(PKG, rel))
      assert.ok(hits.length > 0, 'export ' + key + ' -> ' + rel + ' must match at least one file')
    } else {
      assert.ok(existsSync(join(PKG, rel)), 'export ' + key + ' -> ' + rel + ' must exist')
    }
  }
})

test('the patch registers the fork package, never a bare upstream row', () => {
  const patch = readFileSync(join(PKG, manifest.dsh.bundle.patch), 'utf8')
  assert.ok(patch.includes(NAME), 'patch must register the fork package name')
  // The regression this guards: a copy that still says the upstream name mounts
  // nothing, and the host logs "patch: entry not found" and moves on.
  const lines = patch.split('\n').filter((l) => l.trim().startsWith('- id:'))
  for (const line of lines) {
    assert.ok(
      !line.includes(UPSTREAM) || line.includes(NAME),
      'patch row must use the fork name: ' + line.trim(),
    )
  }
  assert.ok(patch.includes('- insert:'), 'new rows must sit under - insert:')
})

test('the lib entry parses as JavaScript', () => {
  const entry = manifest.main ?? 'lib/index.js'
  assert.ok(existsSync(join(PKG, entry)), entry + ' must exist')
  const src = readFileSync(join(PKG, entry), 'utf8')
  // Strip ESM import/export lines, then syntax-check the remainder: catches a
  // truncated copy without executing plugin code.
  const body = src
    .split('\n')
    .filter((l) => !/^\s*import\b/.test(l) && !/^\s*export\s+\{|^\s*export\s+default\b/.test(l))
    .join('\n')
  new Function(body)
})
