// issue #271 — websearch 五项加固的反向验证用例。旧实现下全部必须红。

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { clearCooldown, classifyFailure, writeStateChanges } from '../lib/core.mjs'
import { normalizeBalance } from '../lib/balance.mjs'
import { fillTemplateVars } from '../lib/template.mjs'

function stateFile(initial) {
  const dir = mkdtempSync(join(tmpdir(), 'ws271-'))
  const file = join(dir, 'state.json')
  writeFileSync(file, JSON.stringify(initial))
  return file
}

test('fillTemplateVars 对替换模式元字符原样输出(#271 F2)', () => {
  // `${query}` 的值里带 $& / $' / $1 时,replaceAll 的美元模式会注入
  const out = fillTemplateVars('https://x?q=${query}&k=${key}', { query: 'a$&b', key: "c$'d", limit: '3' })
  assert.equal(out, 'https://x?q=a$&b&k=c$\'d')
})

test('classifyFailure:500 正文含 authentication 不再判 auth(#271 F3)', () => {
  const out = classifyFailure({ status: 500, bodyText: '{"error":"authentication failed upstream"}' })
  assert.equal(out.kind, 'error')
  // 401/403 仍判 auth
  assert.equal(classifyFailure({ status: 401, bodyText: '' }).kind, 'auth')
  assert.equal(classifyFailure({ status: 403, bodyText: 'invalid api key' }).kind, 'auth')
})

test('classifyFailure:巨大的 retry_after 被夹到 86400(#271 F4)', () => {
  const out = classifyFailure({ status: 429, bodyText: '{"retry_after": 999999999}' })
  assert.equal(out.retryAfter, 86400)
})

test('normalizeBalance:负 remaining 不出现(#271 R15 F2)', () => {
  const out = normalizeBalance({ remaining: -5, total: 100 })
  assert.equal(out.remaining, 0)
})

test('writeStateChanges 合并写:A 的删除不被旧快照复活(#271 F1)', () => {
  // 并发时间线:搜索 S 读到 {A,B} 快照 → 另一个 writer 把 A 的冷却删了
  // (成功路径的 del 变更集)→ S 基于旧快照给 B 写失败条目。
  // 旧实现整体覆盖会把 A 复活;新实现以磁盘最新为底,A 保持已删。
  const file = stateFile({ providers: { A: { until: 9e15, reason: 'auth' }, B: { until: 9e15, reason: 'error' } } })
  // 另一个 writer 删 A(模拟成功搜索清理 / clearCooldown)
  writeStateChanges(file, { del: ['A'] })
  // S 的旧快照不知此事,变更集只写 B 的失败冷却
  writeStateChanges(file, { set: { B: { until: 9e15, reason: 'quota' } } })
  const onDisk = JSON.parse(readFileSync(file, 'utf8')).providers
  assert.equal(onDisk.A, undefined, 'cleared cooldown resurrected by concurrent write')
  assert.equal(onDisk.B.reason, 'quota', 'B update lost')
})

test('writeStateChanges 删除语义:clearCooldown(A) 后旧快照写 B,A 仍消失(#271 F1 反向)', () => {
  const file = stateFile({ providers: { A: { until: 9e15, reason: 'auth' }, B: { until: 9e15, reason: 'error' } } })
  const cleared = clearCooldown(file, 'A')
  assert.deepEqual(cleared.cleared, ['A'])
  // 旧快照(以为 A 还在)写 B
  writeStateChanges(file, { set: { B: { until: 9e15, reason: 'error' } } })
  const onDisk = JSON.parse(readFileSync(file, 'utf8')).providers
  assert.equal(onDisk.A, undefined, 'cleared cooldown resurrected')
  const again = clearCooldown(file, 'A')
  assert.deepEqual(again.cleared, [])
})
