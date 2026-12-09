import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

/**
 * #509 — 切换视图丢弃未保存输入。
 *
 * ## 为什么这条测试是结构断言
 *
 * React 用「父链 + key」识别一个组件实例。早先的实现把 `PromptInjector` 等
 * 组件同时渲染在总览的 Section 里和专用视图的 wrapper div 里——两条父链不同，
 * 即使 key 相同也是两个实例，导航一次就重挂载、本地状态清零。
 * （`test/support/react-runtime.mjs` 的 hook 槽按组件函数分配，新建 runtime
 * 才等价于新挂载，无法表达「同函数、不同父链」的差异，所以不能用渲染断言
 * 复现这条 React 语义。）
 *
 * ## 真正要钉住的契约
 *
 * 每个有本地状态的组件**只能有一个挂载点**。一个挂载点意味着它不可能因为
 * 换父链而被重挂载，视图切换只能改它的显隐。
 *
 * 反向验证：把任一组件重新渲染到第二个位置（例如在总览分支里再放一份），
 * 本文件即变红。
 */

const PANEL = readFileSync(new URL('../client/95-panel.js', import.meta.url), 'utf8')

/** Count how many times `h(Component,` appears at a render site. */
function mountCount(component) {
  return (PANEL.match(new RegExp(`h\\(${component},`, 'g')) ?? []).length
}

test('#509 有本地状态的组件各只有一个挂载点', () => {
  // 这几个组件各自持有未保存的本地输入，重挂载就会丢失。
  const stateful = ['WebSearchProviders', 'CredentialVault', 'PromptInjector', 'SyncPanel']
  for (const component of stateful) {
    assert.equal(
      mountCount(component),
      1,
      `${component} 必须只有一个挂载点；多个挂载点 = 两条父链 = 切视图重挂载并丢输入`,
    )
  }
})

test('#509 挂载点由常驻宿主承载，按视图切显隐而非增删', () => {
  // 唯一的渲染点必须是 persistentHost(...)，它用 style.display / hidden 控制可见性。
  for (const component of ['WebSearchProviders', 'CredentialVault', 'PromptInjector', 'SyncPanel']) {
    const line = PANEL.split('\n').find((text) => text.includes(`h(${component},`))
    assert.ok(line, `${component} 的渲染点找不到`)
    assert.match(
      line,
      /persistentHost\(/,
      `${component} 必须挂在 persistentHost 里（显隐控制），而不是视图片段的条件分支里`,
    )
  }

  // persistentHost 必须真的用 display:none 而不是从树里移除。
  assert.match(PANEL, /const persistentHost = \(key, visible, node\) =>/, 'persistentHost 定义缺失')
  assert.match(PANEL, /display: 'none'/, 'persistentHost 隐藏时必须用 display:none，不能返回 null')
  assert.match(PANEL, /hidden: visible \? undefined : true/, 'persistentHost 必须同时设 hidden 属性')
})

test('#509 总览里的 live 入口改成导航，不再原地展开同一组件', () => {
  // 总览里允许出现的是「跳转行」，不是组件本身。
  assert.match(PANEL, /const liveSectionRow = \(key, title, hint, target\) =>/, '总览 live 行构造器缺失')
  assert.match(PANEL, /onClick: \(\) => setView\(target\)/, '总览 live 行必须跳转到目标视图')

  const liveSectionRowBlock = PANEL.slice(
    PANEL.indexOf('const liveSectionRow'),
    PANEL.indexOf('const liveSections'),
  )
  for (const component of ['WebSearchProviders', 'CredentialVault', 'PromptInjector']) {
    assert.doesNotMatch(
      liveSectionRowBlock,
      new RegExp(component),
      `总览跳转行里不得内嵌 ${component}：那会造出第二个挂载点`,
    )
  }
})

test('#509 同步面板的表单态不会被重挂载重置', () => {
  // SyncPanel 的 seed 由 ref 控制，重挂载会让 ref 归零并重新从服务端 seed。
  // 它的单一挂载点保证了不会发生，这里钉住这个前提。
  const syncSource = readFileSync(new URL('../client/60-sync.js', import.meta.url), 'utf8')
  assert.match(syncSource, /const seeded = React\.useRef\(false\)/, 'SyncPanel 的表单 seed 由 ref 控制')
  assert.equal(mountCount('SyncPanel'), 1, 'SyncPanel 重挂载即重新 seed，必须只有一个挂载点')
})