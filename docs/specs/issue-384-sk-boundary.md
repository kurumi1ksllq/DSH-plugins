# spec: `sk-` 密钥规则补左边界(#384)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`sk-` 规则只在**凭据边界**处命中:字符串开头,或前面不是字母数字(空白、引号、`=`、`:`、`(` 等)。
普通标识符里的 `sk-`(`desk-`、`task-`、`risk-`、`dsh-desk-…`)不再被截断,`scanForSecrets` 也不再
把它们报成密钥。

## 2. 方案

`packages/dsh-inventory/lib/redact.js` 的 `SECRET_PATTERNS`:

```js
/(?<![A-Za-z0-9])sk-[A-Za-z0-9-]{16,}/g
```

负向后行断言即"前面不是字母数字"。`ctx7sk-` 由更靠前的规则先匹配,不受影响。
同一张表被 `redactString` 与 `firstSecretMatch` 共用,scan 与 redact 自动一致。

## 3. 边界

- 只改这一条正则;`ghp_` 等其余规则不动(issue 已说明其风险小得多)。
- 不改 `SECRET_KEYS`、env 块、URL/path 规则。

## 4. 验收

1. `desk-notification-service`、`task-manager-configuration`、`risk-assessment-methodology`、
   `dsh-desk-notification-helper` 脱敏后一字不变,扫描 0 命中。
2. 真 key `sk-abcdefghijklmnop1234` 在字符串开头、`=` 后、引号内仍被替换并扫描命中。
3. 包内测试除 main 基线那 11 条 Windows 既存失败外全绿。
