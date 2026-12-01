// #351: `web_fetch` targets that differ only by query string are different targets.
//
// The URL branch keyed `origin + pathname`, so `?page=1..4` collapsed into one
// target and G2-A blocked a model that was simply paging. The `read` branch in
// the same file deliberately puts offset/limit into the key — one notion of
// "same target" per tool, not two.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { targetKey } from '../lib/governor-core.mjs'

test('different query strings are different targets', () => {
  const keys = [1, 2, 3, 4].map((page) => targetKey('web_fetch', { url: `https://example.test/list?page=${page}` }))
  assert.equal(new Set(keys).size, 4, `pages collapsed into one key: ${JSON.stringify(keys)}`)
})

test('the same URL is still the same target', () => {
  const a = targetKey('web_fetch', { url: 'https://example.test/search?q=alpha' })
  const b = targetKey('web_fetch', { url: 'https://example.test/search?q=alpha' })
  assert.equal(a, b)
})

test('the fragment is not part of the target', () => {
  const plain = targetKey('web_fetch', { url: 'https://example.test/doc' })
  const withHash = targetKey('web_fetch', { url: 'https://example.test/doc#section-3' })
  assert.equal(plain, withHash)
})

test('read still separates pages by offset', () => {
  const first = targetKey('read', { file_path: 'a.txt', offset: 0 })
  const second = targetKey('read', { file_path: 'a.txt', offset: 200 })
  assert.notEqual(first, second)
})
