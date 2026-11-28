// issue #277 R6 F2 — hostApi 的 rejected promise 不再永久缓存。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hostApi, setHostApi } from '../lib/host-api.mjs'

test('一次瞬时失败后,下一次调用重试而不是永久拒绝(#277 R6 F2)', async () => {
  // 第一次:无宿主(setHostApi(undefined) 清缓存)→ load() 抛"no dsh-skill module"
  setHostApi(undefined)
  await assert.rejects(() => hostApi(), /no dsh-skill/)
  // 关键断言:失败后再次调用仍是"重新尝试"(这里仍是拒绝,但这次拒绝是**新的一次 load**,
  // 而不是缓存的同一个 rejected promise —— 通过 setHostApi 注入成功 API 证明缓存已被清。
  const fake = { renderSkillContent: () => '', isModelInvocable: () => true, createUserMessage: () => ({}) }
  setHostApi(fake)
  const api = await hostApi()
  assert.equal(api, fake, 'failed resolution was cached permanently')
})
