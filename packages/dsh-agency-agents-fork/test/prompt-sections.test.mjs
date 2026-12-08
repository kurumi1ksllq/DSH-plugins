// Contract: agency-agents 的三段提示词必须以 `ctx.effect(() => ctx.systemPrompt.section(...))`
// 直接注册（不经 `ctx.inject` 包裹），且纪律段声明 summon_expert 对 delegate_role 的优先级。
//
// 来龙去脉：
//   issue-391 —— 三段原为 apply 期裸调 `systemPrompt.section()`；服务未就绪时抛
//     TypeError，落得"工具在场、三段全无"。当时改用 ctx.inject 惰性注册。
//   issue-514 —— ctx.inject 创建的 fiber 销毁时，其 scope.effect 注册的 section 的
//     disposer 绑在 fiber 上，一并被移除，症状与 issue-391 相同。现改为 ctx.effect
//     直接注册（与宿主 dsh-persona 同款），section 生命周期与插件自身一致。
//
// 本测试覆盖什么：源码与构建产物里三段的**注册形态**（锚定各自 disposer label）。
// 本测试不覆盖什么：运行时是否真的渲染进系统提示词——lib 的依赖链不在本仓测试
// 环境内，无法 import 做行为级验证。宿主侧 `ctx.get('systemPrompt')` 的时序由
// `export const inject` 声明保证，属于宿主任职，不由本测试断言。
//
// 注：计数类断言被刻意避免（仓库硬规则禁断言调用次数）。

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
    // 锚定该段自己的 disposer label（'agency:section:<kind>'）而不是取字符窗口：
    // 窗口里落进无关的 ctx.effect 会让"改回 ctx.inject"仍然变绿（#514 轴1 P1）。
    assertSectionsRegisteredViaEffect(chunk, 'lib/src-*.js')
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

/**
 * 断言三段各自以 `ctx.effect(() => ctx.systemPrompt.section(...), 'agency:section:...')`
 * 的形式注册，且不出现 `ctx.inject(['systemPrompt'], ...)` 包裹。
 *
 * 锚点是 disposer label：三段各自唯一，与相邻无关 `ctx.effect` 调用无法混淆。
 * 不做"出现次数为 0"的断言（仓库硬规则禁次数断言）；改为逐段验证注册形态。
 * @param {string} text - 源码或构建产物全文
 * @param {string} label - 断言消息里用的文件标识
 */
function assertSectionsRegisteredViaEffect(text, label) {
  const kinds = ['discipline', 'experts', 'teams']
  for (const kind of kinds) {
    const sectionName = `agency:${kind}`
    const disposerLabel = `agency:section:${kind}`
    // 只看该段自己的注册语句：从 disposer label 往回取一次 `ctx.effect(...)` 调用。
    const at = text.indexOf(`'${disposerLabel}'`) >= 0
      ? text.indexOf(`'${disposerLabel}'`)
      : text.indexOf(`"${disposerLabel}"`)
    assert.ok(at >= 0, `${label}: section ${sectionName} must register with disposer label ${disposerLabel}`)
    const callStart = text.lastIndexOf('ctx.effect(', at)
    assert.ok(callStart >= 0, `${label}: ${disposerLabel} must sit inside a ctx.effect call`)
    const registered = text.slice(callStart, at)
    assert.match(
      registered,
      /ctx\.effect\(\s*\(\)\s*=>\s*ctx\.systemPrompt\.section\(/,
      `${label}: ${sectionName} must be registered as ctx.effect(() => ctx.systemPrompt.section(...))`,
    )
    // 段名可以内联成对象字面量，也可以先定义成 `agency<Kind>Section` 变量。
    const camelKind = kind[0].toUpperCase() + kind.slice(1)
    const namesThisSection = registered.includes(`agency${camelKind}Section`)
      || new RegExp(`name:\\s*["']${sectionName}["']`).test(registered)
    assert.ok(
      namesThisSection,
      `${label}: that ctx.effect call must register ${sectionName} (inline name or agency${camelKind}Section)`,
    )
    assert.doesNotMatch(
      registered,
      /ctx\.inject\(/,
      `${label}: ${sectionName} must not be wrapped in ctx.inject (issue-514: fiber disposal drops the section)`,
    )
  }
}

test('src/index.ts 与 shipped chunk 同形态：三段均经 ctx.effect 直接注册', () => {
  // src 是维护者读的那份，lib 是宿主实际加载的那份；两份形态必须一致，
  // 否则重建产物时改动会被悄悄还原（#514 轴2）。
  assertSectionsRegisteredViaEffect(readFileSync(join(PKG, 'src', 'index.ts'), 'utf8'), 'src/index.ts')
})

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
