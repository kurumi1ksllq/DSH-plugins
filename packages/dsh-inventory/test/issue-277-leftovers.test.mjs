// issue #277 — runCapture 字节上限与 target 参数注入、readSessionEvents 上限。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { performUpdate, moveCheckout } from '../lib/plugin-update.js'
import { MAX_SESSION_BYTES, readSessionEvents } from '../lib/decode-session.js'

test('target 以 - 开头被拒绝,不进 git 参数(#277 R8 F2)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pu277-'))
  try {
    const result = await performUpdate({ repo: dir, stateDir: dir, target: '--upload-pack=/tmp/evil origin/main', respond: () => {} })
    assert.equal(result.ok, false)
    assert.equal(result.stage, 'target')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('moveCheckout 的 remote/ref 前导 - 被拒绝(#277 R8 F2)', async () => {
  const result = await moveCheckout('/tmp/does-not-matter', { remote: '--upload-pack=/tmp/evil', ref: 'main' })
  assert.equal(result.ok, false)
  assert.match(result.error, /invalid ref arguments/)
})

test('超过上限的会话日志被拒绝,错误带 SESSION_TOO_LARGE(#277 R13 F1)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ds277-'))
  const file = join(dir, 'session.v4.jsonl')
  writeFileSync(file, '{"a":1}\n')
  try {
    // 注入小上限触发拒绝路径:旧实现整读不设防,超限照样解析(红)。
    assert.throws(
      () => readSessionEvents(file, { maxBytes: 5 }),
      (e) => e.code === 'SESSION_TOO_LARGE' && /session log exceeds/.test(e.message),
    )
    // 上限内照常解析
    const { events } = readSessionEvents(file)
    assert.deepEqual(events, [{ a: 1 }])
    assert.ok(MAX_SESSION_BYTES >= 1024)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
