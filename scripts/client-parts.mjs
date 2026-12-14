/**
 * The one definition of "which files become client.js, in which order".
 *
 * `packages/dsh-inventory/client/` is a set of ordered source parts that are
 * concatenated into a single artifact (the host `dsh.client` contract serves
 * exactly one entry file per bundle). Parts may be flat or grouped in one
 * subdirectory, because the tree mirrors the browser half's layers:
 *
 *   client/<NN>-<name>.js             a part with no group (99-tail.js)
 *   client/<NN>-<dir>/<NN>-<name>.js  a part inside a group (30-views/<view>.js)
 *
 * Sort key is the group's numeric prefix first, then the file's. A flat part
 * sorts AFTER the grouped parts that share its prefix, so `99-tail.js` (the
 * `return { … }` epilogue) stays the last thing in the artifact.
 *
 * A JavaScript file that is not picked up disappears from the artifact with no
 * build failure — the one failure mode this build cannot afford — so every .js
 * file under `client/` must be a part, or the build stops and names it.
 * Non-JavaScript files (README.md) are documentation, not parts.
 */
import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const PART = /^(\d{2,})-(.+)\.js$/

/** Numeric prefix of a part name; NaN when it does not match. */
function prefixOf(name) {
  const match = PART.exec(name)
  return match === null ? Number.NaN : Number.parseInt(match[1], 10)
}

/**
 * Ordered part descriptors for one `client/` directory.
 *
 * @param {string} partsDir absolute path to `packages/dsh-inventory/client`
 * @returns {Array<{ name: string, path: string, group: string|null, order: number[] }>}
 */
export function listParts(partsDir) {
  const parts = []
  const skipped = []
  const entries = readdirSync(partsDir).sort()
  for (const name of entries) {
    if (name.startsWith('.')) continue // .banner.js and editor droppings
    const full = join(partsDir, name)
    if (statSync(full).isDirectory()) {
      if (!PART.test(`${name}.js`)) {
        if (containsJs(full)) skipped.push(name)
        continue
      }
      const group = Number.parseInt(PART.exec(`${name}.js`)[1], 10)
      for (const inner of readdirSync(full).sort()) {
        if (inner.startsWith('.')) continue
        const innerFull = join(full, inner)
        if (statSync(innerFull).isDirectory()) {
          throw new Error(`${name}/${inner}: parts are grouped one level deep, no further nesting`)
        }
        if (!PART.test(inner)) {
          if (inner.endsWith('.js')) skipped.push(`${name}/${inner}`)
          continue
        }
        parts.push({ name: `${name}/${inner}`, path: innerFull, group: name, order: [group, prefixOf(inner)] })
      }
      continue
    }
    if (!PART.test(name)) {
      if (name.endsWith('.js')) skipped.push(name)
      continue
    }
    // A flat part is the epilogue of its prefix group: it sorts last so a
    // `99-tail.js` cannot be overtaken by `99-boot/…`.
    parts.push({ name, path: full, group: null, order: [prefixOf(name), Number.MAX_SAFE_INTEGER] })
  }

  if (skipped.length > 0) {
    throw new Error(
      'client/ holds files the build would silently drop: ' +
        skipped.join(', ') +
        ' — name them <NN>-<name>.js (flat) or <NN>-<group>/<NN>-<name>.js (one level deep)',
    )
  }
  if (parts.length === 0) throw new Error('client/ has no parts: expected <NN>-<name>.js files')

  return parts.sort(
    (left, right) =>
      left.order[0] - right.order[0] || left.order[1] - right.order[1] || (left.name < right.name ? -1 : 1),
  )
}

/** True when a directory holds any .js file: it should have been a group. */
function containsJs(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) {
      if (containsJs(full)) return true
      continue
    }
    if (name.endsWith('.js')) return true
  }
  return false
}
