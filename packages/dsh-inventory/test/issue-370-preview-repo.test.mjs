// #370: the preview must resolve the repository the same way publishing does.
//
// `syncPreview` ran `repoSlug(parseRepoUrl(state.repo))` — github-shaped parsing
// only. A gitee URL or an http mode therefore produced `repo: ''` in the preview
// while the publish path wrote the real value, so "what will be published" and
// "what was published" disagreed; an unparseable config showed a quiet empty
// preview instead of an error.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { syncPreview } from '../lib/sync-service.js'

const SNAPSHOT = { packages: [], mcp: [], skills: [] }

const BASE = {
  mode: 'github',
  repo: '',
  ref: 'main',
  path: '',
  token: '',
  repoUrl: '',
  machineId: 'm1',
  annotations: {},
}

function state(overrides = {}) {
  return { ...BASE, ...overrides }
}

test('a gitee-style repository previews the same slug the publish writes', () => {
  const preview = syncPreview({ snapshot: SNAPSHOT, state: state({ mode: 'gitee', repo: 'https://gitee.com/o/r' }), now: 1 })
  assert.equal(preview.manifest.repo, 'o/r', 'the gitee form must resolve like publish does')
  assert.equal(preview.previewError, undefined)
})

test('http mode previews the full URL', () => {
  const preview = syncPreview({
    snapshot: SNAPSHOT,
    state: state({ mode: 'http', repo: 'https://example.test/manifest.json' }),
    now: 1,
  })
  assert.equal(preview.manifest.repo, 'https://example.test/manifest.json')
})

test('an unparseable repository says so instead of previewing an empty repo', () => {
  const preview = syncPreview({ snapshot: SNAPSHOT, state: state({ repo: 'not a repository' }), now: 1 })
  assert.equal(typeof preview.previewError, 'string')
  assert.match(preview.previewError, /无法解析|为空|not/i)
})