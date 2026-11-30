// #369: the repository probe must carry the token a Gitee API actually accepts.
//
// Gitee takes `?access_token=` and its apiHeaders carry no Authorization, so a
// private repo answered 404 to the unauthenticated probe. The read then reported
// `repoAccess: 'denied'`, turned a valid token into "expired", and refused the
// first publish instead of seeing an empty remote.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { fetchManifestText } from '../lib/sync-remote.js'

const GITEE = { host: 'gitee.com', owner: 'o', repo: 'r', ref: 'main', path: 'dsh-manifest.json' }
const GITHUB = { host: 'github.com', owner: 'o', repo: 'r', ref: 'main', path: 'dsh-manifest.json' }

/** The reads 404 (file absent) so the repo probe is the one under test. */
function stubbedFetch(captured) {
  return async (url, init = {}) => {
    const asText = String(url)
    captured.urls.push(asText)
    captured.headers.push(init.headers ?? {})
    const isRepoProbe = asText.includes('/repos/o/r') && !asText.includes('/contents/')
    if (isRepoProbe) {
      return { ok: true, status: 200, json: async () => ({ default_branch: 'main' }) }
    }
    return { ok: false, status: 404, json: async () => ({ message: 'Not Found' }), text: async () => '' }
  }
}

test('the gitee repo probe carries the token in the query', async () => {
  const captured = { urls: [], headers: [] }
  await fetchManifestText(GITEE, { token: 'secret-token', fetchImpl: stubbedFetch(captured) })
  const probe = captured.urls.find((url) => url.includes('/api/v5/repos/o/r'))
  assert.ok(probe, `probe missing: ${JSON.stringify(captured.urls)}`)
  assert.match(probe, /access_token=secret-token/, 'the probe must authenticate like the contents call does')
})

test('github keeps its header-based probe', async () => {
  const captured = { urls: [], headers: [] }
  await fetchManifestText(GITHUB, { token: 'ghp_x', fetchImpl: stubbedFetch(captured) })
  const probe = captured.urls.find((url) => url.includes('api.github.com') && url.endsWith('/repos/o/r'))
  assert.ok(probe, `probe missing: ${JSON.stringify(captured.urls)}`)
  assert.doesNotMatch(probe, /access_token/)
})
