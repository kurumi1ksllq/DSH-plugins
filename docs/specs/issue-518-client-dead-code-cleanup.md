# issue-518 客户端死代码清理

分级:standard(客户端 3 个文件删死代码,接口不变;超出 trivial 的 ≤1 文件门槛)

## 问题(来源 UI 审查)
`packages/dsh-inventory/client/` 下存在四处死代码:

1. `60-sync.js:169,174` `selfPublished` 计算后只出现在 `+ (selfPublished ? '' : '')`,恒为空串,舰队行从不提示"本机是否已发布",逻辑意图未落地。
2. `70-vault.js:333` `readFile` 声明后从未使用(导入是粘贴文本,不是文件选择)。
3. `70-vault.js:426-427` `exportForm`/`importForm` 状态只被置 `null`、从不读取,表单实际由 `aux` 状态驱动。
4. `95-panel.js:343` `counts` 声明后当前未被读取，但**不是死代码**：服务端 `lib/inventory.js:260-270` 已返回该字段，#516 会消费它。本 issue 保留 `counts`，不删。

## 修法
- `selfPublished`:若舰队行确实需要"本机是否已发布"提示,则落地该逻辑;否则删除变量与无意义三元。
- `readFile`、`exportForm`/`importForm`:删除未使用的声明与状态
- `counts`:保留（#516 会消费，见上）

## 验收
- 删除后无 lint/静态检查报错,功能不受影响。
- 若 `selfPublished` 落地,断言舰队行在 `publishedByThisMachine` 为真/假时显示对应提示。
- 反向验证:恢复死代码,断言其存在(变红)。

## 变更点
仅客户端死代码清理,无接口变更。
