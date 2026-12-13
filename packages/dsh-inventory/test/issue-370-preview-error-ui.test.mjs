// #370 review: the preview card must SHOW the resolver error.
//
// `syncPreview` gained `previewError`, but nothing read it: the panel still
// rendered an empty-repo manifest with no explanation. The sync panel has no
// render harness in this repo (its routes need a full snapshot), so this is a
// wiring contract: both dictionaries carry the label and the card renders the
// field. `client-build.test.mjs` separately proves the artifact matches parts.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const read = (name) => readFileSync(join(here, '..', 'client', name), 'utf8')

test('both locale dictionaries label the preview error', () => {
  const header = read('90-locale/10-locale.js')
  const zh = header.match(/syncPreviewError: '仓库地址无法解析'/)
  const en = header.match(/syncPreviewError: 'Repository could not be resolved'/)
  assert.ok(zh, 'zh label missing')
  assert.ok(en, 'en label missing')
})

test('the preview card renders previewError', () => {
  const sync = read('30-views/30-sync.js')
  assert.match(sync, /preview\.previewError/, 'the card must read the error the server sends')
  assert.match(sync, /syncPreviewError/, 'and label it')
})