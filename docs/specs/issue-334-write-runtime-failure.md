# spec: runtime.json 写失败不得报成功(#334)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

面板三个改状态的接口(`POST /order`、`POST /enable`、`POST /stats/reset`)在 runtime.json **写不进去**时
必须返回失败(500 + 明确错误码),不得 200 + 日志声称已改 + 面板显示未落盘的新状态。
搜索统计与余额读数这类附带写保持 best-effort,但失败要留痕。

## 2. 方案

- `lib/runtime.mjs`:新增 `writeRuntimeOrThrow()` —— `writeRuntime` 返回 false 时抛
  `Error{code:'state-write-failed'}`(消息带路径与常见原因)。
- `index.js`:排序 / 启用停用 / 统计重置改用它;余额刷新与搜索统计仍用 `writeRuntime`,失败时
  `appendLog('WARN runtime.json write failed: …')`。
- `lib/api.mjs`:handler 把 `state-write-failed` 映射成 500 同码响应(不再落到通用 `internal-error`)。

## 3. 边界

- 不改 runtime.json 格式、写入原子性(临时文件 + rename)与互斥。
- 不让搜索本身因统计写失败而失败(遵循 `writeRuntime` 原注释的取舍)。

## 4. 验收

1. runtimePath 指向不可创建路径(`blocked/runtime.json`,`blocked` 是普通文件)时:
   `/order`、`/enable`、`/stats/reset` 均返回 500 且 `error === 'state-write-failed'`。
2. 正常路径下三个接口行为不变(既有 `test-api.mjs`/`test-t4web.mjs` 全绿)。
3. 搜索统计/余额刷新写失败时 plugin.log 出现 `WARN runtime.json write failed`（review 补充;该路径是
   附带写，无法在不 mock 磁盘的公开接口下构造失败，故只由代码与注释保证，不新增用例）。
4. 包内 `node --test test/mock-failover.mjs test/*.test.mjs test/test-*.mjs` 全绿。
