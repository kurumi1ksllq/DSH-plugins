# spec: 原生会话里加载失败的技能不开窗(#383)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

原生会话的 `tool/call`（加载技能）失败信息在配对的 `tool/result`（`message.isError`）上，
不在 call 事件上。采集器必须在结果到来前**暂存**这一行加载，失败则丢弃、不开窗；
成功照常统计随后窗口内的工具调用。

## 2. 方案

`packages/dsh-inventory/lib/collect-sessions.js` `collectSkillToolEvidence`：

- 新增 `pending`：加载行先入暂存，不再立刻 `rows.push`。
- `tool/result` 且 `message.isError === true` → 清掉暂存（不开窗）。
- 遇到下一个加载调用或第一个非加载工具调用时提交暂存（设置 current/remaining）。
- 循环结束提交剩余暂存。

## 3. 边界

- 不改窗口语义、dispatch(`tool/ptc-dispatch`)的 isError 路径、参数解析。
- 不改快照/面板渲染。

## 4. 验收

1. `call skill(ghost)` + `result(isError)` + read/write → 无该技能行（红：旧实现开出 8 次窗口并记录工具）。
2. 成功加载 → 后续工具照常统计。
3. 失败加载不吞掉下一次成功加载。
4. 既有窗口/忽略用例全绿。
