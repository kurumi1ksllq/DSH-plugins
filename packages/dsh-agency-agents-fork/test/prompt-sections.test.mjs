// Contract: agency-agents 的三段提示词必须通过 ctx.inject 惰性注册，且纪律段
// 声明 summon_expert 对 delegate_role 的优先级。
//
// 背景（issue-391）：fork 的三段原先在 apply 期对 systemPrompt 的 section 方法
// 直接调用；systemPrompt 服务未就绪时该调用抛 TypeError，落得"工具在场、三段全无"。
// 修复方式与 dispatcher/deep-ptc 同款：三段经 ctx.inject 惰性注册。
//
// 本测试锁两件事：
//  1. shipped artifact（lib chunk）与源码的纪律段逐条一致——宿主运行时装的是 lib，
//     源码审计看的是 src，两份文本一旦漂移即静默失效；
//  2. 优先级条款（summon_expert 先于 delegate_role）在两端存在。
//
// 注：lib 依赖链不在本仓测试环境内，无法 import 行为级验证；此处的结构契约是
// 当前环境可复核的最强形态。计数类断言被刻意避免（仓库硬规则禁断言调用次数）。

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const PKG = join(here, '..')

const srcDiscipline = readFileSync(join(PKG, 'src', 'dispatch-discipline.ts'), 'utf8')

/** 解析 src 纪律段的单引号字符串数组为纯文本条目（实现公开导出 DISCIPLINE_SECTION 的内容）。 */
function srcBullets() {
  const start = srcDiscipline.indexOf('export const DISCIPLINE_SECTION = [')
  assert.ok(start >= 0, 'dispatch-discipline.ts must export DISCIPLINE_SECTION')
  const end = srcDiscipline.indexOf("].join('\\n')", start)
  assert.ok(end > start, 'DISCIPLINE_SECTION must end with ].join')
  const body = srcDiscipline.slice(start, end)
  const items = []
  const re = /'((?:[^'\\]|\\.)*)'/g
  let m
  while ((m = re.exec(body)) !== null) items.push(m[1])
  return items
}

/** lib chunk 文件：按 glob 找 src-*.js，重建改名时不写死哈希。 */
function chunkFiles() {
  const lib = join(PKG, 'lib')
  assert.ok(existsSync(lib), 'lib/ must exist (shipped artifact)')
  const files = readdirSync(lib).filter((f) => /^src-.*\.js$/.test(f))
  assert.ok(files.length >= 1, 'lib/src-*.js chunk must exist; found none in ' + lib)
  return files.map((f) => join(lib, f))
}

/** 提取 chunk 中 DISCIPLINE_SECTION 数组的字符串条目（双引号字符串字面量）。 */
function chunkBullets(text) {
  const start = text.indexOf('DISCIPLINE_SECTION = [')
  assert.ok(start >= 0, 'chunk must define DISCIPLINE_SECTION')
  const end = text.indexOf('].join', start)
  assert.ok(end > start, 'chunk DISCIPLINE_SECTION must end with ].join')
  const body = text.slice(start, end)
  const items = []
  const re = /"((?:[^"\\]|\\.)*)"/g
  let m
  while ((m = re.exec(body)) !== null) items.push(m[1])
  return items
}

test('纪律段逐条一致：src 与 shipped lib chunk 是同一份文本', () => {
  const src = srcBullets()
  assert.ok(src.length >= 8, 'src discipline must carry at least the original bullets, got ' + src.length)
  for (const file of chunkFiles()) {
    const lib = chunkBullets(readFileSync(file, 'utf8'))
    assert.equal(
      lib.length,
      src.length,
      `${file}: discipline bullet count diverges (src ${src.length} vs lib ${lib.length})`,
    )
    for (let i = 0; i < src.length; i++) {
      assert.equal(lib[i], src[i], `${file}: bullet #${i} diverges between src and shipped lib`)
    }
  }
})

for (const file of chunkFiles()) {
  const chunk = readFileSync(file, 'utf8')
  test(`shipped chunk ${file.split(/[\\/]/).pop()} 经 ctx.effect 直接注册三段（结构契约）`, () => {
    // 每个三段注册点：ctx.effect 调用内经 ctx.systemPrompt.section 注册对应段名。
    // 引号无关，不计数——只要求三个段名各有其注册。
    // issue-514: ctx.inject 创建的 fiber 销毁时，其 scope.effect 注册的 section
    // 一并被移除（section 的 disposer 绑在 fiber 上），导致"工具在场、三段全无"。
    // 改用 ctx.effect 直接注册，section 的 disposer 绑在插件自身 context 上，
    // 与 dsh-persona / deep-ptc-mode 同款。
    for (const name of ['agency:discipline', 'agency:experts', 'agency:teams']) {
      const at = chunk.indexOf(`name: "${name}"`)
      assert.ok(at >= 0, `chunk must register section ${name}`)
      const before = chunk.slice(Math.max(0, at - 800), at)
      assert.match(
        before,
        /ctx\.effect\(/,
        `section ${name} must be registered inside ctx.effect`,
      )
      assert.match(
        before,
        /ctx\.systemPrompt\.section\(/,
        `section ${name} must be registered via ctx.systemPrompt.section`,
      )
    }
    assert.equal(
      (chunk.match(/ctx\.inject\(\[['"]systemPrompt['"]\]/g) ?? []).length,
      0,
      'shipped chunk must not register the three sections through ctx.inject (issue-514: fiber disposal drops them)',
    )
  })

  test(`shipped chunk ${file.split(/[\\/]/).pop()} 纪律段声明专家优先级`, () => {
    assert.ok(chunk.includes('summon_expert'), 'must mention summon_expert')
    assert.ok(chunk.includes('delegate_role'), 'must mention delegate_role')
    assert.ok(
      chunk.includes('**优先 `summon_expert`**'),
      'must state summon_expert precedence over delegate_role',
    )
    assert.ok(
      chunk.includes('继承当前会话完整工具组合'),
      'delegate_role exemption must include the inherit-full-toolkit branch',
    )
  })
}

test('src 纪律段声明专家优先级', () => {
  assert.ok(srcDiscipline.includes('summon_expert'), 'must mention summon_expert')
  assert.ok(srcDiscipline.includes('delegate_role'), 'must mention delegate_role')
  assert.ok(
    srcDiscipline.includes('**优先 `summon_expert`**'),
    'must state summon_expert precedence over delegate_role',
  )
  assert.ok(
    srcDiscipline.includes('继承当前会话完整工具组合'),
    'delegate_role exemption must include the inherit-full-toolkit branch',
  )
})
