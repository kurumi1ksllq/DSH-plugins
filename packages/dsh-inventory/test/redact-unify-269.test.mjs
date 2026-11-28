// issue #269 + #274 — 脱敏口径统一的反向验证用例。
// 全部用例在旧实现下必须变红:深度放行、env 数组漏扫、SAFE_ENV_VALUE 放行短凭据、
// URL userinfo 泄露、publicFields 漏 secret、工具名 RegExp 注入。

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { redactValue, scanForSecrets, REDACTED } from '../lib/redact.js'
import { summarizeConfig } from '../lib/inventory.js'
import { buildPluginToolIndex } from '../lib/plugin-tool-index.js'
import { publicFields } from '../../dsh-credential-vault/lib/resolve.js'

test('redactValue 打码超过深度上限的嵌套 secret(#269 F1)', () => {
  // 13 层嵌套的 apiKey:旧实现在 depth>12 原样返回,明文泄露。
  let deep = { apiKey: 'sk-live-abcdefghijklmnop' }
  for (let i = 0; i < 13; i += 1) deep = { nested: deep }
  const out = JSON.stringify(redactValue(deep))
  assert.ok(!out.includes('sk-live-abcdefghijklmnop'), 'depth-13 secret leaked: ' + out.slice(0, 200))
})

test('scanForSecrets 扫描 env 块内数组元素的短凭据(#269 F2)', () => {
  // 短凭据不匹配 SECRET_PATTERNS 字面规则,只能靠 env 块规则——旧实现的
  // 数组分支不传 inEnvBlock,这里必然漏报。
  const doc = { env: { values: ['p4ssw0rd!x'] } }
  const found = scanForSecrets(doc)
  assert.ok(found.length > 0, 'env-block array member not scanned: ' + JSON.stringify(found))
  const redacted = JSON.stringify(redactValue(doc))
  assert.ok(!redacted.includes('p4ssw0rd!x'), 'short env credential survived redact')
})

test('scanForSecrets 与 redactValue 报告集合一致(抽样属性用例,#269 验收)', () => {
  const docs = [
    { env: { A: 'aaabbbccc111222333', list: ['p4ssw0rd!x'], ok: 'production' } },
    { env: [{ TOKEN: 'tok-0123456789' }] },
    { nested: { env: { deep: [{ k: 's3cr3t-value-99' }] } } },
    { env: { values: ['p4ssw0rd!x'] } },
  ]
  for (const doc of docs) {
    const found = scanForSecrets(doc)
    const serialized = JSON.stringify(redactValue(doc))
    for (const hit of found) {
      // scan 报出来的每个命中,redact 后原文不得存活
      assert.ok(!serialized.includes(String(hit.preview).replace(/…/, '')), `scan hit ${hit.path} survived redact`)
    }
  }
})

test('SAFE_ENV_VALUE 不放行 16 字符内的混合凭据(#269 F3)', () => {
  const doc = { env: { FLAG: 'Ab123456789012x' } }
  const out = JSON.stringify(redactValue(doc))
  assert.ok(out.includes(REDACTED), 'short mixed credential slipped through SAFE_ENV_VALUE')
  // 普通模式开关仍然可读
  const plain = JSON.stringify(redactValue({ env: { NODE_ENV: 'production', DEBUG: 'true' } }))
  assert.ok(!plain.includes(REDACTED), 'plain env values must stay readable')
})

test('summarizeConfig 脱敏 URL userinfo(#274 F2 / #269 第4条)', () => {
  const out = summarizeConfig({ url: 'https://user:supersecrettoken@example.com/path' })
  assert.ok(!out.url.includes('supersecrettoken'), 'userinfo token leaked: ' + out.url)
})

test('publicFields 不携带 secret(#269 第5条)', () => {
  const out = publicFields({ name: 'x', preview: 'ab…cd', hasSecret: true, secret: 'cipherblob', username: 'u' })
  assert.ok(!('secret' in out), 'secret key survived publicFields')
  assert.ok(!('preview' in out) && !('hasSecret' in out))
})

test('buildPluginToolIndex 容忍正则元字符工具名(#274 F1)', () => {
  const dir = makePkg('dummy-plugin', "export const name = 'dummy'\nregisterTool('plain-tool', {})")
  try {
    const index = buildPluginToolIndex({
      profileDir: dir,
      packages: [{ name: 'dummy-plugin', installed: true }],
      toolNames: ['a(b', 'a[b', '*', 'plain-tool'],
      builtinTools: [],
    })
    assert.equal(index['plain-tool'], 'dummy-plugin')
    // 元字符名不抛错即可;归属结果无所谓
    assert.ok(['a(b', 'a[b', '*'].every((n) => typeof index[n] === 'string' || index[n] === undefined))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
function makePkg(pkgName, body) {
  const root = mkdtempSync(join(tmpdir(), 'pti-269-'))
  const pkgDir = join(root, 'node_modules', pkgName)
  mkdirSync(pkgDir, { recursive: true })
  writeFileSync(join(pkgDir, 'index.js'), body)
  return root
}
