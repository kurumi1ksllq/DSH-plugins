// #368: the git fallback must read the same (ref, path) the URL names.
//
// Raw and the contents API honour `/tree/<ref>/<path>`; `fetchManifestText` used
// its `options.ref/path` for the clone, so a fallback picked `main` and read the
// repo root — and when a stale root manifest existed the call returned it
// happily, with no hint that it was not the file the address pointed at.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import { fetchManifestText } from '../lib/sync-remote.js'

const parsed = { host: 'github.com', owner: 'o', repo: 'r', ref: 'dev', path: 'manifests/list.json' }

function captureClone() {
  const calls = []
  const clone = async (args, options) => {
    calls.push({ args: [...args], options })
    const dir = String(args.at(-1))
    const root = join(dir, 'dsh-manifest.json')
    const file = join(dir, 'manifests', 'list.json')
    mkdirSync(dirname(file), { recursive: true })
    // Distinct contents (#368 review): with identical files the final assertion
    // could not tell which one was read.
    writeFileSync(root, '{"which":"root"}')
    writeFileSync(file, '{"which":"address"}')
  }
  return { calls, clone }
}

test('the clone fallback uses the ref and path from the repository address', async () => {
  const { calls, clone } = captureClone()
  const result = await fetchManifestText(parsed, {
    ref: 'main',
    path: 'dsh-manifest.json',
    fetchImpl: async () => ({ ok: false, status: 404, json: async () => ({}) }),
    clone,
  })

  assert.equal(result.via, 'git')
  assert.equal(calls.length, 1)
  const args = calls[0].args
  assert.ok(args.includes('dev'), `clone must take the URL's branch: ${JSON.stringify(args)}`)
  assert.ok(!args.includes('main'), 'clone must not fall back to the configured main')
  assert.match(result.text, /"address"/, "the read must come from the address's file, not the root manifest")
  assert.doesNotMatch(result.text, /"root"/)
})

test('a config without a URL suffix still reads main and the root path', async () => {
  const { calls, clone } = captureClone()
  const result = await fetchManifestText({ host: 'github.com', owner: 'o', repo: 'r' }, {
    fetchImpl: async () => ({ ok: false, status: 404, json: async () => ({}) }),
    clone,
  })
  assert.equal(result.via, 'git')
  const args = calls[0].args
  assert.ok(args.includes('main'), `no URL ref means the configured/default ref: ${JSON.stringify(args)}`)
})
