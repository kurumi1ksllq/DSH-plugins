# spec: 审计裁剪 budget=0 时只留受保护行(#323)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`trimAudit` 在「受保护行(reveal)已占满上限」时(`budget = AUDIT_MAX_LINES - protectedLines.length = 0`)
必须把普通行全部丢弃,让日志真正回到上限;`budget > 0` 时仍保留最近的 `budget` 条普通行。

## 2. 方案

`packages/dsh-credential-vault/lib/audit.js`:

- 把 `ordinary.slice(-budget)` 改为 `budget === 0 ? [] : ordinary.slice(-budget)`。
  (`slice(-0)` 等于 `slice(0)`,即整个数组 —— 这就是缺陷根因。)
- 注释里写明这个陷阱,避免回归。

## 3. 边界

- 不改 `AUDIT_MAX_LINES`、`TRIM_CHECK_EVERY`、「reveal 行永不裁剪」的既定取舍与临时文件/0600 写法。
- 不改 appends 侧的触发频率。

## 4. 验收

1. 2000 条 reveal + 10 条普通行 → `trimAudit` 后恰好 2000 行,且不含普通行。
2. 1999 条 reveal + 100 条普通行 → 裁剪后 2000 行,唯一空位给最新那条普通行。
3. 包内测试除 3 条 Windows 既存失败(#327)外全绿。
