import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

/**
 * #509 — 侧栏导航切视图时整树重挂载，未保存的本地输入被丢弃。
 *
 * 为什么这里断言源码结构而不是渲染结果：`test/support/react-runtime.mjs` 的
 * hook 槽按「组件函数」分配（WeakMap<Function, slots>），对同一个组件函数
 * 重复 render 时槽位沿用，模拟不出 React 的「key/父节点变化 → 卸载重挂载」
 * 语义。实测：把 key 改回旧值 `providers` 后，一个"切视图 → 输入仍在"的
 * 渲染断言在未修复代码上**也是绿的**（假绿）。所以这里钉住那条决定重挂载
 * 的结构契约：同一个 live 组件在两种视图下必须是同一个 key，而 key 唯一才能
 * 让 React 走复用路径。
 *
 * 这条契约是公开的（组件在 React 树里的身份），不涉及私有实现细节。
 */

const SOURCE = readFileSync(new URL('../client/95-panel.js', import.meta.url), 'utf8')

/** 取某一行号所在的行。 */
const lineAt = (needle) => {
  const lines = SOURCE.split('\n')
  const index = lines.findIndex((line) => line.includes(needle))
  assert.notEqual(index, -1, `源码里找不到: ${needle}`)
  return { line: lines[index], number: index + 1 }
}

test('#509 总览里的 live 组件与专用视图用同一个 key（否则切视图必重挂载）', () => {
  // 三个 live 组件在「总览」的 Section 卡片内、和在「专用视图」里，必须挂同一个 key。
  // 历史 bug：总览用 `providers-panel`/`credentials-panel`/`prompt-panel`，
  // 专用视图用 `providers`/`credentials`/`prompt` —— key 一变 React 就重挂载，
  // PromptInjector 的半截文本、CredentialVault 的选中项全部丢失。
  const cases = [
    { component: 'WebSearchProviders', sectionKeyHint: 'providers' },
    { component: 'CredentialVault', sectionKeyHint: 'credentials' },
    { component: 'PromptInjector', sectionKeyHint: 'prompt' },
  ]

  for (const { component } of cases) {
    const occurrences = SOURCE.split('\n')
      .map((line, index) => ({ line, number: index + 1 }))
      .filter(({ line }) => line.includes(`h(${component},`) && line.includes('key:'))
    assert.ok(occurrences.length >= 2, `${component} 应同时出现在总览和专用视图两处，实际 ${occurrences.length} 处`)

    const keys = occurrences.map(({ line }) => {
      const match = /key:\s*'([^']+)'/.exec(line)
      assert.ok(match, `${component} 的挂载点必须有显式 key: ${line.trim()}`)
      return match[1]
    })
    const unique = [...new Set(keys)]
    assert.equal(
      unique.length,
      1,
      `${component} 在不同视图里的 key 必须一致，否则切视图会重挂载并丢输入；实际: ${keys.join(' / ')}`,
    )
  }
})

test('#509 同步面板与提示词输入不因视图切换改变挂载身份', () => {
  const sync = lineAt('h(SyncPanel,')
  assert.match(sync.line, /key:\s*'sync-panel'/, 'SyncPanel 的 key 应保持 sync-panel')

  // 同步面板的表单态由 seeded ref 拥有：组件重挂载后 ref 归零，会重新从服务端 seed。
  // 只要它一直挂在同一个 key 上，切视图就不会重挂载。
  const syncSource = readFileSync(new URL('../client/60-sync.js', import.meta.url), 'utf8')
  assert.match(
    syncSource,
    /const seeded = React\.useRef\(false\)/,
    'SyncPanel 的表单 seed 由 ref 控制，重挂载会让它重新 seed',
  )
})

test('#509 折叠 live 分区时组件仍留在树里（keepMounted），不因折叠丢输入', () => {
  // Section 原本在 open=false 时返回 null body，组件被卸载。三个 live 分区都
  // 必须传 keepMounted，让折叠只隐藏、不卸载。
  const shared = readFileSync(new URL('../client/30-shared-ui.js', import.meta.url), 'utf8')
  assert.match(
    shared,
    /keepMounted\s*=\s*false/,
    'Section 必须接受 keepMounted 参数（默认 false，保持既有调用方行为）',
  )
  // 折叠分支必须仍然渲染 body 节点，而不是返回 null。
  assert.match(
    shared,
    /: keepMounted\s*\n\s*/,
    'keepMounted 为真时，折叠分支仍要产出 body 节点（隐藏而非卸载）',
  )

  const panel = SOURCE.split('\n')
  const liveSectionStarts = panel
    .map((line, index) => ({ line, index }))
    .filter(({ line }) => /^\s+key: '(providers|credentials|prompt)',$/.test(line))
  assert.ok(liveSectionStarts.length >= 3, `应找到三个 live 分区的 Section 定义，实际 ${liveSectionStarts.length}`)

  for (const { index } of liveSectionStarts) {
    // 在该 Section 的 props 块（到下一个 `},` 为止）里必须有 keepMounted。
    const block = panel.slice(index, index + 12).join('\n')
    assert.match(
      block,
      /keepMounted:\s*true/,
      `live 分区 Section 必须传 keepMounted: true，否则折叠会卸载组件\n${block}`,
    )
  }
})
