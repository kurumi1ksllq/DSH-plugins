# spec: 常见简写口令键 `pass`/`pwd`/`passcode` 纳入脱敏(#386)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`pass`、`pwd`、`passcode` 与已有的 `password`/`passwd`/`passphrase` 同等对待:值为**非空字符串**时
整值替换为 `<REDACTED>`,扫描侧同样报出。`pass` 兼作状态词(`pass: true` 表示"通过"),布尔/数字值
保持可读,不误伤。

## 2. 方案

`packages/dsh-inventory/lib/redact.js`:

- `SECRET_KEYS` 增加 `pass`、`pwd`、`passcode`(仍走 `isSecretKey` 的归一与后缀裁剪)。
- 新增 `STRING_ONLY_SECRET_KEYS` 与 `stringOnlySecretKey()`;`redactValue` 与 `scanForSecrets` 的
  keyed 分支在「键属于这三个、值又不是字符串」时**不做**整值替换,继续按普通值处理。
  两处同一判断,scan 与 redact 不会分叉。

## 3. 边界

- 不改 `SECRET_LIKE_VALUE`、env 块规则、URL/path 脱敏与其余键表。
- 数字型口令(如 `pwd: 1234`)按 issue 建议保留可读,属已知取舍;真正的口令几乎总是字符串。
- 不新增依赖。

## 4. 验收

1. `{pass:'s3cr3t!', pwd:'hunter2', passcode:'4821'}` → 三个值都是 `<REDACTED>`。
2. `scanForSecrets({pass:'s3cr3t!', pwd:'hunter2'})` 报两条(路径 `pass`、`pwd`),预览不含口令。
3. `{pass:true}` 保持 `true`、`{tests:{pass:12}}` 保持 `12`,扫描 0 命中。
4. `password`/`passwd`/`passphrase` 行为不变。
5. 包内测试除 main 基线那 11 条 Windows 既存失败外全绿。
