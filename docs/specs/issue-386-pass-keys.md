# spec: 常见简写口令键 `pass`/`pwd`/`passcode` 纳入脱敏(#386)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`pass`、`pwd`、`passcode` 与已有的 `password`/`passwd`/`passphrase` 同等对待:值为**非空字符串**时
整值替换为 `<REDACTED>`,扫描侧同样报出。`pass` 兼作状态词(`pass: true` 表示"通过"),布尔/数字值
保持可读,不误伤。

## 2. 方案

`packages/dsh-inventory/lib/redact.js`:

- `SECRET_KEYS` 增加 `pass`、`pwd`、`passcode`;`keyNameCandidates` 追加「末段词」候选
  (`db-pass`→`pass`、`admin-pwd`→`pwd`),因为原有「裁掉一个尾词」的实现对复合词是左起贪婪匹配、命不中
  (review 发现)。
- 新增 `STRING_ONLY_SECRET_KEYS` 与 `stringOnlySecretKey()`;`redactValue` 与 `scanForSecrets` 的
  keyed 分支在「键属于这三个、值又不是字符串」时**不做**整值替换,继续按普通值处理。
  两处同一判断,scan 与 redact 不会分叉。

## 3. 边界

- 不改 `SECRET_LIKE_VALUE`、env 块规则、URL/path 脱敏与其余键表。
- 只有 `pass` 保留非字符串值(`pass: true` / `pass: 12` 是状态词与计数);`pwd`、`passcode` 的数字值
  照样替换——`passcode: 4821` 恰是最常见写法(review 裁决)。
- 已知取舍(recorded):`pass: "yes"`/`pass: "passed"` 这类**字符串**状态值会被整值替换;
  `pwd` 若表示工作目录(字符串路径)也会被打码。两者都属 fail-closed,记为已知现状。
- 已知缺口:camelCase 拼写(`dbPass`)不覆盖——小写化后没有分隔符可切,需另开 issue 处理。
- 不新增依赖。

## 4. 验收

1. `{pass:'s3cr3t!', pwd:'hunter2', passcode:'4821'}` → 三个值都是 `<REDACTED>`。
2. `scanForSecrets({pass:'s3cr3t!', pwd:'hunter2'})` 报两条(路径 `pass`、`pwd`),预览不含口令。
3. `{pass:true}` 保持 `true`、`{tests:{pass:12}}` 保持 `12`,扫描 0 命中。
4. `password`/`passwd`/`passphrase` 行为不变。
5. 包内测试除 main 基线那 11 条 Windows 既存失败外全绿。
