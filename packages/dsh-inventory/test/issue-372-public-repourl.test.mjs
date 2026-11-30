// #372: `publicState` must expose `repoUrl`.
//
// The panel reads `state.repoUrl` to fill its "plugin repository address" field
// and sends that value back on every save. Without the field the input was
// always empty, and the save wrote `repoUrl: ''` over the stored address — the
// next manifest then carried no address, so a fresh machine could not clone the
// plugin repository at all. `repoUrl` is not a secret; only `token` is.

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { publicState, readState, writeState } from '../lib/sync-state.js'

const scratch = []
after(() => {
  for (const dir of scratch) {
    try { rmSync(dir, { recursive: true, force: true }) } catch { /* held handle */ }
  }
})

function withHome(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-372-'))
  scratch.push(dir)
  const previous = process.env.DSH_HOME
  process.env.DSH_HOME = dir
  return Promise.resolve(fn()).finally(() => {
    if (previous === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previous
  })
}

test('the panel-visible state carries the repository address', async () => {
  await withHome(async () => {
    await writeState({ repoUrl: 'https://github.com/o/plugin-repo' })
    const state = publicState(readState())
    assert.equal(state.repoUrl, 'https://github.com/o/plugin-repo')
    // The token is the one secret this projection must never publish.
    assert.equal('token' in state, false)
    assert.equal(state.hasToken, false)
  })
})

test('saving another field does not drop the address', async () => {
  await withHome(async () => {
    await writeState({ repoUrl: 'https://gitlab.example/o/r' })
    // A later panel save sends back exactly what publicState showed it.
    const shown = publicState(readState())
    await writeState({ ref: 'main', repoUrl: shown.repoUrl })
    assert.equal(publicState(readState()).repoUrl, 'https://gitlab.example/o/r')
  })
})
