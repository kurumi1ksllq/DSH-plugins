# spec: 保存期间锁定失速治理控件，避免响应覆盖在途编辑(#364)

> 分级 **standard**。issue 原文即验收口径。TDD 在主上下文执行。

## 1. 目标

保存 POST 在途期间，失速治理设置页所有控件和「重新读取」不可用，防止继续输入后
被成功响应整份替换，或被并发 `load()` 覆盖。

## 2. 方案

- `Control` 接收 `disabled`，boolean / number / select / multi-select / text 输入统一施加。
- `renderRow` 传入 `saving`；「重新读取」在 `saving` 时禁用。
- 控件 change 处理与 `load()` 增加保存期守卫，避免禁用状态尚未渲染时的事件或其它入口
  修改草稿。
- 成功、失败、网络错误都在 finally 解锁；成功响应只在保存期草稿未被改变时替换草稿。

## 3. 边界

- 只改 `packages/dsh-deep-ptc-mode` 客户端与包元数据、README、CHANGELOG，以及本 issue 的 spec/.flow。
- 不改后端 API、schema、检测逻辑、其它包或其它 issue 文件；不合并 PR。
- 不把 `saving` 状态扩展为跨窗口的分布式锁。

## 4. 验收

1. 新增 React 渲染公开行为测试：五种控件 + 保存 + 重新读取在延迟响应期间禁用；响应后恢复。
2. 保存期间调用控件 change / 重新读取入口不覆盖草稿；成功响应不丢在途编辑。
3. 保存失败后保留草稿并恢复编辑。
4. 包测试与根 docs-contract 通过；Windows 本地既有 CRLF 假红须复跑/留证说明。
5. 版本 1.19.26，双语 README + install target、根与包 CHANGELOG 条目/计数同步。
6. 自审 diff，提交、显式 HTTPS token URL push、创建 Closes #364 的 PR；CI 自修最多两轮。

## 5. 留证

- 红测：待填。
- 绿测：待填。
- CRLF：待填。
- CI / review：待填。
