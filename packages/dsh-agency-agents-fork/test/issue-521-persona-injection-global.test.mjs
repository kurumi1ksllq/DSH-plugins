import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * #521 — 召唤的专家没有人格注入。
 *
 * 根因：宿主 `agent/created` 是用**子代理的 scope carrier** 发出的
 * （`ctx.serial(entry.carrier, 'agent/created', …)`），cordis 的 `_resolve`
 * 按 `hook.global || filter.call(thisArg, hook.ctx)` 过滤监听器。bundle 在
 * **根 ctx** 上注册 `ctx.on?.('agent/created', …)` 时没有带 `{ global: true }`，
 * 于是被 scope 过滤掉，监听器从不触发，人格 section 永不注入——子代理拿到
 * 的是通用编码助手人设。对照：宿主 `dsh-api-session-controller` 正是用
 * `{ global: true }` 注册才收到子代理的 `agent/created`。
 *
 * 本工作区不安装 `@deepseek-ai/*` peer 包，无法直接 import 构建产物做行为
 * 测试；这里对**源码与构建产物**做契约断言：两者都必须把该监听器注册为
 * global，并带可观测日志。反向验证：去掉 `{ global: true }`（或删掉日志）
 * 即变红。
 */

const here = dirname(fileURLToPath(import.meta.url))
const PKG = join(here, '..')
const SOURCE = readFileSync(join(PKG, 'src', 'index.ts'), 'utf8')
const ARTIFACT = readFileSync(join(PKG, 'lib', 'src-CPtSZfTc.js'), 'utf8')

/**
 * The whole `agent/created` registration: from its `ctx.on?.(` up to the next
 * `ctx.on?.(` registration.
 *
 * Deliberately does NOT look for a `});` terminator: with the options argument
 * present the registration closes as `}, { global: true })`, and with it absent
 * as `})`. Slicing at the next registration is terminator-agnostic, so the same
 * helper reads both the fixed and the pre-fix shape (the pre-fix shape is what
 * makes these tests go red).
 */
function registrationOf(text, quote) {
  const start = text.indexOf(`ctx.on?.(${quote}agent/created${quote}`)
  assert.notEqual(start, -1, `找不到 agent/created 监听器注册: ${quote}`)
  const nextOn = text.indexOf('ctx.on?.(', start + 1)
  assert.notEqual(nextOn, -1, '找不到下一个 ctx.on 注册')
  return text.slice(start, nextOn)
}

test('#521 源码把 agent/created 监听器注册为 global', () => {
  const registration = registrationOf(SOURCE, "'")
  assert.match(registration, /\{ global: true \}/, '源码必须以 { global: true } 注册 agent/created，否则根 ctx 收不到子代理的 scope 事件')
})

test('#521 构建产物把 agent/created 监听器注册为 global', () => {
  const registration = registrationOf(ARTIFACT, '"')
  assert.match(registration, /\{ global: true \}/, '构建产物必须以 { global: true } 注册 agent/created，否则运行时人格不注入')
})

test('#521 找不到子代理配置时打可观测日志（不再静默返回）', () => {
  assert.match(SOURCE, /no subagent config for agent %s on agent\/created/, '源码必须对静默失败打可观测日志')
  assert.match(ARTIFACT, /no subagent config for agent %s on agent\/created/, '构建产物必须对静默失败打可观测日志')
})

test('#521 源码与构建产物的监听器注册一致', () => {
  const srcReg = registrationOf(SOURCE, "'")
  const artReg = registrationOf(ARTIFACT, '"')
  // 同一条契约：都注册为 global。两者都带该选项，防止只改一处导致源码与产物漂移。
  assert.match(srcReg, /\{ global: true \}/)
  assert.match(artReg, /\{ global: true \}/)
})
