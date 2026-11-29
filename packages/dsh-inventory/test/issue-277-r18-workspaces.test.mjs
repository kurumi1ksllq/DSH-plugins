/**
 * #277 R18 F1 + R18 F2 — the per-workspace view.
 *
 * F1: DSH resolves a project root as the nearest .git ancestor, so several
 *     workspaces nested in one repository share the SAME project skill roots.
 *     collectWorkspaces scanned them once per workspace: a machine with 5
 *     worktrees of one repo paid 5x for identical directories.
 *
 * F2: planMount walks UP to find .dsh/mcp.json, so a workspace with no
 *     declaration of its own is shown the PARENT directory's servers as if it
 *     declared them. The view must say where the declaration came from.
 */
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { collectWorkspaces } from '../lib/workspaces.js'

const created = []
after(() => {
  for (const dir of created) {
    try {
      rmSync(dir, { recursive: true, force: true })
    } catch {
      // A temp leftover is harmless.
    }
  }
})
function scratch() {
  const dir = mkdtempSync(join(tmpdir(), 'inv-r18-'))
  created.push(dir)
  return dir
}

/** A repo root with a .git marker, so projectRootOf() stops there. */
function repoRoot() {
  const dir = scratch()
  mkdirSync(join(dir, '.git'), { recursive: true })
  mkdirSync(join(dir, '.dsh', 'skills'), { recursive: true })
  return dir
}

const emptyScan = () => ({ skills: [], diagnostics: [] })

test('nested workspaces of one repo share project roots and are scanned once (#277 R18 F1)', () => {
  const root = repoRoot()
  const a = join(root, 'worktree-a')
  const b = join(root, 'worktree-b')
  mkdirSync(a, { recursive: true })
  mkdirSync(b, { recursive: true })

  const scanned = []
  const countingScan = (roots) => {
    for (const root of roots) scanned.push(root.dir)
    return emptyScan()
  }

  const result = collectWorkspaces({
    registry: {
      list: () => [
        { id: 'a', title: 'A', path: a },
        { id: 'b', title: 'B', path: b },
      ],
    },
    scan: countingScan,
  })

  assert.equal(result.workspaces.length, 2)
  // Both workspaces resolve to the SAME project roots, so the identical pair
  // must be scanned once, not twice.
  const projectScans = scanned.filter((dir) => dir.startsWith(root))
  assert.equal(projectScans.length, 2, 'project roots scanned once each, got ' + projectScans.length + ': ' + projectScans.join(', '))
  assert.equal(new Set(projectScans).size, 2, 'and they are two distinct directories')

  for (const workspace of result.workspaces) {
    assert.ok(workspace.skills.length > 0, workspace.id + ' still sees its project roots')
  }
})

test('a declaration found in a parent directory says so (#277 R18 F2)', () => {
  const root = repoRoot()
  writeFileSync(
    join(root, '.dsh', 'mcp.json'),
    JSON.stringify({ servers: { shared: { transport: 'stdio', command: 'node' } } }),
  )
  const nested = join(root, 'nested')
  mkdirSync(nested, { recursive: true })

  const result = collectWorkspaces({
    registry: { list: () => [{ id: 'n', title: 'N', path: nested }] },
    scan: emptyScan,
  })

  const mcp = result.workspaces[0].mcp
  assert.equal(mcp.servers.length, 1, 'the inherited server is still shown')
  assert.equal(mcp.declaredIn, root, 'the view names the directory that declared it')
  assert.equal(mcp.inherited, true, 'and marks it as inherited, not local')
})

test('a workspace with its own declaration is not marked inherited (#277 R18 F2)', () => {
  const root = repoRoot()
  const own = join(root, 'own')
  mkdirSync(join(own, '.dsh'), { recursive: true })
  writeFileSync(
    join(own, '.dsh', 'mcp.json'),
    JSON.stringify({ servers: { mine: { transport: 'stdio', command: 'node' } } }),
  )

  const result = collectWorkspaces({
    registry: { list: () => [{ id: 'o', title: 'O', path: own }] },
    scan: emptyScan,
  })

  const mcp = result.workspaces[0].mcp
  assert.equal(mcp.inherited, false, 'a local declaration is not inherited')
  assert.equal(mcp.declaredIn, own, 'and it names the workspace itself')
})
