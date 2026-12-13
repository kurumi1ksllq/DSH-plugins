import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readdirSync, existsSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

import { listParts } from '../../../scripts/client-parts.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const pkgRoot = join(here, '..')
const repoRoot = join(pkgRoot, '..', '..')
const partsDir = join(pkgRoot, 'client')

/**
 * Host dsh.client contract serves exactly one entry file per bundle (the
 * package's "./client" export). The browser half is therefore kept as a
 * single built artifact (client.js) assembled from ordered source parts in
 * client/. This test fails when the artifact drifts from its parts.
 */
test('client.js is byte-identical to the client/ source parts', () => {
  assert.doesNotThrow(
    () => execFileSync(process.execPath, [join(repoRoot, 'scripts', 'build-inventory-client.mjs'), '--check'], { cwd: repoRoot }),
    'client.js is stale: edit client/ parts and run node scripts/build-inventory-client.mjs',
  )
})

test('client source parts exist and stay ordered', () => {
  // The same helper the build uses: group prefix, then file prefix, flat parts
  // last inside their prefix group (99-tail.js must close the artifact).
  const parts = listParts(partsDir)
  const names = parts.map((part) => part.name)
  assert.ok(names.length >= 10, 'expected the ordered source parts, got: ' + names.join(','))
  assert.equal(names[0], '00-runtime/00-runtime.js', 'first part must be the runtime shard')
  assert.equal(names[names.length - 1], '99-tail.js', 'last part must be the epilogue')

  const order = parts.map((part) => part.order)
  const sorted = [...order].sort((left, right) => left[0] - right[0] || left[1] - right[1])
  assert.deepEqual(order, sorted, 'part order must already be the numeric-prefix order the build uses')
  assert.ok(
    names.some((name) => name.startsWith('30-views/')),
    'the view layer must be grouped under 30-views/: ' + names.join(','),
  )
})

test('every .js under client/ is either the banner or an ordered part', () => {
  // A part the scan does not pick up would vanish from the artifact with no
  // build error. Enumerate the tree independently and compare.
  const found = []
  const walk = (dir, prefix) => {
    for (const name of readdirSync(dir)) {
      if (name.startsWith('.')) continue
      const full = join(dir, name)
      if (statSync(full).isDirectory()) {
        walk(full, `${prefix}${name}/`)
        continue
      }
      if (name.endsWith('.js')) found.push(`${prefix}${name}`)
    }
  }
  walk(partsDir, '')
  const parts = listParts(partsDir).map((part) => part.name)
  assert.deepEqual(
    [...found].sort(),
    [...parts].sort(),
    'the build would silently drop a .js file under client/',
  )
  assert.ok(existsSync(join(partsDir, '.banner.js')), 'the banner is read separately and must exist')
})
