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

## 实现（含一次被推翻的修法，附理由）

### 第一版（错误，已推翻）

只把两处的 key 统一成 `providers`/`credentials`/`prompt`，并给 `Section` 加 `keepMounted` 让折叠时不卸载。
**这个前提是错的**：React 的 key 只在**同一个父节点内**区分兄弟。总览里组件的父链是
`S.page > Section > div.inv-section-body`，专用视图里是 `S.page > div(wrapper)`——父链不同，
key 相同依然是两个实例，切视图照样重挂载。独立审查实际比对渲染路径并建模验证了这一点。

第一版的测试也测不出来：它只断言「两处 key 相同」，而这恰好是错误修法的产物。

### 第二版（当前）

**每个有状态组件只保留一个挂载点**：

- `persistentLiveHosts`：四个组件（providers / credentials / prompt / sync）各渲染一次，作为
  `S.page` 的直接子节点；视图切换只改 `display:none` + `hidden`，不增删节点。
- 总览里的三个 live 分区改为**跳转入口**（`setView(target)`），不再原地展开。原地展开与单一挂载点
  不可兼得，取舍已写进代码注释。
- workspace 分支加回 `view === 'workspaces' || view === 'workspace'` 条件——常驻化后
  `WorkspaceDetail` 会在 `workspace === null` 时被渲染并崩溃（首次实现即踩到，已修）。

## 测试口径

- `test/issue-509-view-switch-remount.test.mjs` 4 项：单挂载点 / 由 persistentHost 承载 /
  总览入口是跳转 / SyncPanel 不因重挂载重置 seed。
- **反向验证**：给任一组件加第二个挂载点 → 2 项变红。这覆盖了第一版测不到的失效模式
  （key 相同但挂载点重复）。
- `client.test.mjs` 的统计用例改为只统计可见节点：常驻后隐藏视图的节点仍在树里，原断言会误收
  （实测从 4 个 cell 变 5 个）。

## 已接受代价

- 折叠区不再原地展开，改为跳转到专用视图（用户在意图确认阶段选择了这个取舍）。
- 隐藏宿主仍会挂载，其 `useEffect` 在面板打开时就跑：折叠状态下默认多 **4** 个 GET
  （`/credential-vault/api/list`、`/audit`、`/prompt-inject/state`、`/inventory/sync`）。换成「首次打开才挂载、之后常驻」
  需要额外的 per-component 标志，未在本 issue 内引入。
