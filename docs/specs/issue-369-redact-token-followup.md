# spec: 第七轮 review 收尾（#369 #383 #368 #349）

> 分级 **standard**（已合并改动的 review 跟进）。

## 1. 目标

- **#369（安全隐患）**：`?access_token=` 这类查询串 token 加入脱敏规则——参数名保留、值替换；
  普通参数（ref/page 等）不动。
- **#383（正确性）**：失败结果与待决加载按**工具名**配对（结果可交错；按位置取消会误丢本应成功的加载）。
- **#368（测试）**：夹具两个文件写成不同内容，「读到地址文件而非根文件」的断言能区分。
- **#349（隔离）**：env 复原放进 `after()`（保存/恢复原值），断言失败不再污染模块级 `CONFIG`。

## 2. 方案

- `lib/redact.js`：`SECRET_PATTERNS` 增加 query-token 规则
  `(?<=[?&](?:access_token|auth_token|api_token|api_key|apikey|api-secret|token)=)[^&\s"'`<>]*`。
- `lib/collect-sessions.js`：pending 行带 `tool` 字段；`tool/result(isError)` 仅当无待决或
  `data.name === pending.tool` 时取消。
- `test/issue-368-*`：根文件 `{"which":"root"}`、地址文件 `{"which":"address"}`，断言读出 address。
- `test/issue-349-*`：`saved` Map + `after()` 恢复。

## 3. 边界

- 不改探测调用点本身（gitee 该端点只认 query token，仓库既有 `apiUrlWithAuth`/发布同约定）；
  只保证泄漏面上有脱敏兜底。
- 不改窗口语义、`applyRuntime`、clone 参数。

## 4. 验收

1. `redactString('…?access_token=secret…')` → `access_token=<REDACTED>`、端点保留；
   `?ref=dev&page=2` 原样（红：无规则时原样带 token）。
2. 交错结果（先来别的工具的失败）不取消待决加载；其自身失败结果到来才取消。
3. #368 测试断言命中 `"address"` 且不含 `"root"`。
4. #349 测试 `after()` 恢复 env。
5. inventory 674 条、deep-ptc 套件与基线一致。
