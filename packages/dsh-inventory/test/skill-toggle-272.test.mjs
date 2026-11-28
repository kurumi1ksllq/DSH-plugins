// issue #272 — skill-toggle 混合换行与行尾注释的反向验证。旧实现下必须红。

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { applySkillEnabled, setSkillEnabled, isSkillDisabled } from '../lib/skill-toggle.js'

test('混合换行:disable 后旧 flag 移除且新 flag 恰好一份(#272 F1)', () => {
  // flag 行后面是 LF 行:split(eol) 把两行并成一行,旧实现 index 找到了但 splice
  // 删的是拼接行、push 的新 flag 又追加一行 → 重复。
  const source = '---\r\nname: x\ndisable-model-invocation: false\r\n---\r\nbody\r\n'
  const { text, changed } = applySkillEnabled(source, false)
  assert.ok(changed)
  const count = (text.match(/^disable-model-invocation:/gm) || []).length
  assert.equal(count, 1, 'flag written ' + count + ' times: ' + JSON.stringify(text))
  assert.ok(text.includes('name: x'), 'LF-prefixed line content lost')
})

test('混合换行:enable 只删 flag 行,不吞相邻行(#272 F1 反向)', () => {
  // flag 行 + LF 后继行:旧实现把两行当一行,splice 连 name 一起删。
  const source = '---\r\ndisable-model-invocation: true\nname: x\r\n---\r\nbody\r\n'
  const { text, changed } = applySkillEnabled(source, true)
  assert.ok(changed)
  assert.equal((text.match(/disable-model-invocation/g) || []).length, 0, 'flag survived')
  assert.ok(text.includes('name: x'), 'neighbouring line swallowed by the splice')
  assert.ok(text.endsWith('---\r\nbody\r\n'))
})

test('混合换行文件:enable 后 flag 被干净移除(#272 F1 反向)', () => {
  const source = '---\r\nname: demo-skill\r\ndisable-model-invocation: true\n---\r\n# demo\nbody\n'
  const { text, changed } = applySkillEnabled(source, true)
  assert.ok(changed)
  assert.equal((text.match(/disable-model-invocation/g) || []).length, 0, 'flag survived')
  assert.ok(text.includes('name: demo-skill\r\n') && text.includes('---\r\n# demo\nbody\n'))
})

test('flag 行的行尾注释在重写后保留(#272 F2)', () => {
  const source = '---\nname: demo-skill\ndisable-model-invocation: false # kept off by hand\n---\nbody\n'
  const { text, changed } = applySkillEnabled(source, false)
  assert.ok(changed)
  assert.match(text, /^disable-model-invocation: true # kept off by hand$/m, 'comment dropped')
})

test('setSkillEnabled 落盘走原子写:目标不留 .tmp 残留(#270 衔接)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'st272-'))
  const file = join(dir, 'SKILL.md')
  writeFileSync(file, '---\nname: demo\n---\nbody\n')
  try {
    const out = setSkillEnabled({ path: file, enabled: false })
    assert.equal(out.ok, true)
    assert.equal(isSkillDisabled(readFileSync(file, 'utf8')), true)
    const leftovers = rmList(dir).filter((n) => n.includes('.tmp'))
    assert.deepEqual(leftovers, [])
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

import { readdirSync } from 'node:fs'
function rmList(dir) { return readdirSync(dir) }
