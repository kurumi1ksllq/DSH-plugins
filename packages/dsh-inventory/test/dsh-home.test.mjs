import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'

import { dshHome } from '../lib/dsh-home.js'
import { dshHome as vaultHome } from '../lib/vault.js'
import { dshHome as stateHome } from '../lib/sync-state.js'
import { readDefaultWorkspace, sharedSkillRoots } from '../lib/workspaces.js'

test('all home resolvers agree for every input shape', () => {
  for (const env of [{ DSH_HOME: '/custom' }, { HOME: '/home/u' }, { USERPROFILE: 'C:\\Users\\u' }]) {
    assert.equal(vaultHome(env), dshHome(env))
    assert.equal(stateHome(env), dshHome(env))
  }
})

test('DSH_HOME override drives every resolver to the same root', () => {
  process.env.DSH_HOME = '/inv-home-agree'
  try {
    assert.equal(vaultHome(), '/inv-home-agree')
    assert.equal(stateHome(), '/inv-home-agree')
    // sharedSkillRoots puts the user-dsh root under the same home.
    const userRoot = sharedSkillRoots().find((r) => r.source === 'user-dsh')
    assert.equal(userRoot.dir, join('/inv-home-agree', 'skills'))
  } finally {
    delete process.env.DSH_HOME
  }
})

test('readDefaultWorkspace defaults to the shared resolver', () => {
  process.env.DSH_HOME = '/inv-home-agree'
  try {
    // No storages/workspace.json there, so undefined — but the resolution
    // itself must not throw and must have consulted the shared home.
    assert.equal(readDefaultWorkspace(), undefined)
  } finally {
    delete process.env.DSH_HOME
  }
})

test('an empty HOME is treated as unset, not as the process cwd (#387)', () => {
  // Windows services / CI wrappers pass `HOME=`; `??` keeps the empty string,
  // so every resolver fell back to the RELATIVE path `.dsh` inside the cwd —
  // vault, sync state, skills and sessions would all point at the wrong place.
  const home = dshHome({ HOME: '', USERPROFILE: 'C:/Users/u' })
  assert.equal(home, join('C:/Users/u', '.dsh'))
  assert.equal(vaultHome({ HOME: '', USERPROFILE: 'C:/Users/u' }), home)
  assert.equal(stateHome({ HOME: '', USERPROFILE: 'C:/Users/u' }), home)

  // With no usable home at all the OS answer is the last resort, never `.dsh`.
  const noEnv = dshHome({ HOME: '', USERPROFILE: '' })
  assert.notEqual(noEnv, '.dsh')
  assert.ok(noEnv.endsWith('.dsh'))
})
