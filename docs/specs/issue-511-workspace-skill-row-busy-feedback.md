# issue-511 工作区技能行缺少进行中反馈

分级:trivial(客户端 1 处 spinner 分支补全,接口不变)

## 问题(来源 UI 审查)
`packages/dsh-inventory/client/40-workspaces.js`:
- `40-workspaces.js:165` MCP 行有 spinner:`blocked && busy.includes('|mcp|') && busy.endsWith(`|${row.name}`)`。
- `40-workspaces.js:227-261` `skillRowNode` 对 `kind=skill` 的 `wsBusy` 完全没有对应的 spinner 分支。仅靠全局 `blocked` 禁用所有开关,用户点技能开关后无行内反馈,与同一页面的 MCP 行不一致。

## 修法
在 `skillRowNode` 增加与 MCP 行一致的 spinner 分支:`blocked && busy.includes('|skill|') && busy.endsWith(`|${skill.name}`)`。

## 验收
- 点技能开关后,该技能行出现 spinner,与 MCP 行行为一致。
- 反向验证:删掉 skill 行 spinner 分支,断言无 spinner(变红)。

## 变更点
仅客户端行内反馈,无接口变更。
