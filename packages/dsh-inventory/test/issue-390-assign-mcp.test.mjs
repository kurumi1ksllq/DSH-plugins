// #390: "already declared" must mean an OWN server entry, not an inherited
// Object.prototype member.
//
// `doc.servers[name] !== undefined` read through the prototype chain, so the
// perfectly legal server names `constructor`, `toString`, `valueOf` … were
// always "already declared in this workspace" — assigning one failed with a
// misleading message, and the same lookup made `removeMcp` report the mirror
// error for names that were never there.

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { assignMcp, mcpFileOf, removeMcp } from '../lib/assign.js'

const scratch = []
after(() => {
  for (const dir of scratch) {
    try { rmSync(dir, { recursive: true, force: true }) } catch { /* held handle */ }
  }
})

function workspace() {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-390-'))
  scratch.push(dir)
  return dir
}

test('a server named constructor / toString can be declared and removed', () => {
  for (const name of ['constructor', 'toString', 'valueOf', 'hasOwnProperty']) {
    const dir = workspace()
    const server = { command: 'node', args: ['server.js'] }
    const assigned = assignMcp({ workspaceDir: dir, name, server })
    assert.equal(assigned.ok, true, `assigning "${name}" must not be refused: ${assigned.error}`)

    const written = JSON.parse(readFileSync(mcpFileOf(dir), 'utf8'))
    assert.ok(Object.hasOwn(written.servers, name), `"${name}" must be written as an own entry`)
    assert.deepEqual(written.servers[name], server)

    const removed = removeMcp({ workspaceDir: dir, name })
    assert.equal(removed.ok, true, `removing "${name}" must succeed: ${removed.error}`)
  }
})

test('a server named __proto__ is stored as an own key and never pollutes the map', () => {
  const dir = workspace()
  const server = { command: 'node', args: ['p.js'] }
  const assigned = assignMcp({ workspaceDir: dir, name: '__proto__', server })
  assert.equal(assigned.ok, true, assigned.error)

  const written = JSON.parse(readFileSync(mcpFileOf(dir), 'utf8'))
  assert.ok(Object.hasOwn(written.servers, '__proto__'), 'the entry must be an own key in the file')
  assert.deepEqual(written.servers.__proto__, server)
  assert.equal(Object.getPrototypeOf(written.servers), Object.prototype, 'the map prototype must be untouched')

  const removed = removeMcp({ workspaceDir: dir, name: '__proto__' })
  assert.equal(removed.ok, true, removed.error)
})

test('a name that is merely inherited is not reported as declared', () => {
  const dir = workspace()
  // No declaration file yet: nothing is declared, so removal must refuse. The
  // exact message differs (missing file vs "not declared"); what matters is
  // that it never succeeds on a phantom Object.prototype entry.
  const removed = removeMcp({ workspaceDir: dir, name: 'toString' })
  assert.equal(removed.ok, false, 'an inherited name is not a declaration')
  assert.equal(existsSync(mcpFileOf(dir)), false, 'a failed removal must not create the file')
})
