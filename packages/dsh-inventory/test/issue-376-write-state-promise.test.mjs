// #376: `writeState` returns a Promise, and `syncConfigure` treated it as state.
//
// `syncConfigure` returned `publicState(writeState(next))` — `publicState` got a
// Promise, every field read as `undefined`, and `hasToken` (`typeof !== 'string'`)
// came back false. Saving a token therefore answered "not configured" and dropped
// repo/ref/path from the response. A failed write was swallowed by the queue's
// `.catch(() => {})`, so the panel still said "saved".

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { syncConfigure } from '../lib/sync-service.js'

const scratch = []
after(() => {
  for (const dir of scratch) {
    try { rmSync(dir, { recursive: true, force: true }) } catch { /* held handle */ }
  }
})

function scratchDir() {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-376-'))
  scratch.push(dir)
  return dir
}

function withHome(dir, fn) {
  const previous = process.env.DSH_HOME
  process.env.DSH_HOME = dir
  return Promise.resolve(fn()).finally(() => {
    if (previous === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previous
  })
}

test('saving config answers with the state that was actually written', async () => {
  const dir = scratchDir()
  await withHome(dir, async () => {
    const state = await syncConfigure({ repo: 'owner/repo', token: 'tkn-123456789' })
    assert.equal(state.hasToken, true, 'a just-saved token must not be reported as missing')
    assert.equal(state.repo, 'owner/repo')
  })
})

test('a failed write is reported to the caller, not swallowed', async () => {
  const dir = scratchDir()
  const blocked = join(dir, 'blocked')
  // `$DSH_HOME` is a regular FILE: creating the state directory must fail.
  writeFileSync(blocked, 'not a directory')
  await withHome(blocked, async () => {
    await assert.rejects(
      () => syncConfigure({ repo: 'owner/repo' }),
      /ENOTDIR|EEXIST|not a directory|no such file/i,
      'a write that cannot land must reject',
    )
  })
})
