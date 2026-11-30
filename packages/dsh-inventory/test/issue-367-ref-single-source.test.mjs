// #367: publish must write the branch the reads use.
//
// A repository address may carry `/tree/<branch>/` — the very fix the read-error
// message recommends. Reads (raw and contents API) already honour it through
// `parsed.ref`, but `syncPublish` passed `state.ref` to `publishManifest`: the
// manifest was committed to `main` while every status read looked at `dev`, so
// the panel said "published" and then showed the old content forever — and a
// commit landed on a branch the user never intended to write.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { syncPublish } from '../lib/sync-service.js'

const SNAPSHOT = { packages: [], mcp: [], skills: [] }

const BASE = {
  mode: 'github',
  repo: '',
  ref: 'main',
  path: '',
  token: 't',
  repoUrl: '',
  machineId: 'm1',
  annotations: {},
}

test('the write goes to the ref named in the repository address', async () => {
  const puts = []
  const state = { ...BASE, repo: 'https://github.com/o/r/tree/dev', path: '.dsh/manifest.json' }
  const result = await syncPublish({
    snapshot: SNAPSHOT,
    state,
    now: 1,
    options: {
      fetchImpl: async (url, init) => {
        if (init?.method === 'PUT') {
          puts.push({ url: String(url), body: init.body === undefined ? '' : String(init.body) })
          return { ok: true, status: 201, json: async () => ({ content: { sha: 'x' } }) }
        }
        if (/\/repos\/o\/r$/.test(String(url))) {
          return { ok: true, status: 200, json: async () => ({ default_branch: 'main' }) }
        }
        return { ok: false, status: 404, json: async () => ({}) }
      },
    },
  })
  assert.equal(result.ok, true, result.error)
  assert.equal(puts.length, 1)
  const body = JSON.parse(puts[0].body)
  assert.equal(body.branch, 'dev', `the manifest was written to ${body.branch}`)
  assert.match(puts[0].url, /contents\/\.dsh\/manifest\.json$/, 'the write targets the configured path')
  assert.doesNotMatch(puts[0].url, /ref=main/, 'the write URL must not pin the old branch')
  // The manifest inside the written document names the same branch (#367 review:
  // asserting only that a field is absent proved nothing).
  const document = JSON.parse(Buffer.from(body.content, 'base64').toString('utf8'))
  assert.equal(document.machines.m1.ref, 'dev', 'the manifest body must carry the resolved ref')
})
test('a plain repository still writes main', async () => {
  const puts = []
  const state = { ...BASE, repo: 'o/r', path: '.dsh/manifest.json' }
  const result = await syncPublish({
    snapshot: SNAPSHOT,
    state,
    now: 2,
    options: {
      fetchImpl: async (url, init) => {
        if (init?.method === 'PUT') {
          puts.push(String(init.body))
          return { ok: true, status: 201, json: async () => ({ content: { sha: 'x' } }) }
        }
        if (/\/repos\/o\/r$/.test(String(url))) {
          return { ok: true, status: 200, json: async () => ({ default_branch: 'main' }) }
        }
        return { ok: false, status: 404, json: async () => ({}) }
      },
    },
  })
  assert.equal(result.ok, true, result.error)
  const body = JSON.parse(puts[0])
  assert.equal(body.branch, 'main')
  const document = JSON.parse(Buffer.from(body.content, 'base64').toString('utf8'))
  assert.equal(document.machines.m1.ref, 'main')
})
