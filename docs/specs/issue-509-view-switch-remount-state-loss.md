# issue-509 视图切换重挂载导致未保存输入丢失

分级:standard(客户端挂载结构重构 + 状态提升,接口不变)

## 问题(来源 UI 审查)
侧栏导航切视图时整树重挂载,两类组件的本地状态丢失:

1. **live 组件**(`packages/dsh-inventory/client/95-panel.js`):全局视图的 `liveSections` 用 key `providers-panel`/`credentials-panel`/`prompt-panel`(`95-panel.js:758/772/786`),而 `isLiveView` 分支用 key `providers`/`credentials`/`prompt`(`95-panel.js:858-862`),且二者位于不同父节点(Section 卡片内 vs 独立 div)。切视图时 key 与位置都变,React 必然重挂载,`PromptInjector` 半截文本、`CredentialVault` 选中项、`WebSearchProviders` 选中项全部丢失。注释(`95-panel.js:740-744`)声称"stay mounted,折叠不丢输入",该意图对导航切换不成立。

2. **SyncPanel 表单**(`95-panel.js:865`):以 key `sync-panel` 渲染,切走再切回即重挂载,`repo/repoUrl/mode/ref/path/token` 本地表单态全部丢弃并重新从服务端 seed。在同步配置里输入未保存内容、切到总览再切回,输入被清空。

## 修法
- live 组件与 SyncPanel 的挂载 key 统一,或把需要跨视图保留的状态(提示词文本、凭据选中、提供方选中、同步表单)提升到面板级 state / 独立 hook,使切视图不重挂载这些组件。
- 提示词文本与同步表单属"未提交的本地输入",优先提升为面板级 state,避免重挂载清空。

## 验收
- 在全局视图展开 `PromptInjector` 输入半截文本 → 切到「提示词注入」视图 → 文本保留。
- 同步配置输入内容 → 切到总览再切回 → 表单内容保留。
- 反向验证:恢复旧 key 结构,断言切视图后输入被清空(变红)。

## 变更点
仅客户端挂载与状态归属,无接口变更。
