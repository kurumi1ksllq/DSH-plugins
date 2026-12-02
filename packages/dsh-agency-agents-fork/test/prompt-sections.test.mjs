// Contract: agency-agents 的三段提示词必须通过 ctx.inject 惰性注册，
// 且纪律段声明 summon_expert 对 delegate_role 的优先级。
//
// 背景（issue-391）：fork 的三段原先走裸调 ctx.systemPrompt.section(...)，
// 在 systemPrompt 服务未就绪时会在工具注册完成后抛 TypeError，导致
// 工具在场、三段全无的失效形态。dispatcher/deep-ptc 同款注入段走
// ctx.inject(['systemPrompt'], scope => scope.systemPrompt.xxx(...)) 均正常。
// 本测试锁住 src 与构建产物 lib 两端，防止回归到裸调。

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const PKG = join(here, '..')

const srcIndex = readFileSync(join(PKG, 'src', 'index.ts'), 'utf8')
const srcDiscipline = readFileSync(join(PKG, 'src', 'dispatch-discipline.ts'), 'utf8')
const chunk = readFileSync(join(PKG, 'lib', 'src-CPtSZfTc.js'), 'utf8')

const SECTIONS = ['agency:discipline', 'agency:experts', 'agency:teams']

test('src 不裸调 section，三段都经 ctx.inject 注册', () => {
  assert.equal(
    (srcIndex.match(/ctx\.systemPrompt\.section\(/g) ?? []).length,
    0,
    'src/index.ts must not register prompt sections by bare ctx.systemPrompt.section — wrap in ctx.inject',
  )
  for (const name of SECTIONS) {
    assert.ok(
      srcIndex.includes(`name: '${name}'`),
      `src/index.ts must still register section ${name}`,
    )
  }
  assert.equal(
    (srcIndex.match(/ctx\.inject\(\['systemPrompt'\]/g) ?? []).length,
    3,
    'src must wrap all three sections with ctx.inject(["systemPrompt"])',
  )
  assert.equal(
    (srcIndex.match(/scope\.systemPrompt\.section\(/g) ?? []).length,
    3,
    'each wrapped block must register via scope.systemPrompt.section',
  )
})

test('构建产物 lib 与 src 同构', () => {
  assert.equal(
    (chunk.match(/ctx\.systemPrompt\.section\(/g) ?? []).length,
    0,
    'lib chunk must not register prompt sections by bare ctx.systemPrompt.section',
  )
  assert.equal(
    (chunk.match(/ctx\.inject\(\["systemPrompt"\]/g) ?? []).length,
    3,
    'lib chunk must mirror the src inject wrap (double-quoted bundle)',
  )
  assert.equal(
    (chunk.match(/scope\.systemPrompt\.section\(/g) ?? []).length,
    3,
    'lib chunk must register via scope.systemPrompt.section',
  )
  for (const name of SECTIONS) {
    assert.ok(chunk.includes(`name: "${name}"`), `lib chunk must keep section ${name}`)
  }
})

test('纪律段声明 summon_expert 对 delegate_role 的优先级', () => {
  const require = (text, label) => {
    assert.ok(text.includes('summon_expert'), `${label}: must mention summon_expert`)
    assert.ok(text.includes('delegate_role'), `${label}: must mention delegate_role`)
    assert.ok(
      /优先\s*[`（(].*summon_expert/.test(text) || /summon_expert.*优先/.test(text),
      `${label}: must state summon_expert precedence`,
    )
  }
  require(srcDiscipline, 'src/dispatch-discipline.ts')
  require(chunk, 'lib chunk')
})
