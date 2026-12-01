# spec: 清空数字框回退默认值；非布尔不当开启(#359)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`applyRuntimeSettings`：数字项收到空串/空白/缺失时用 `DEFAULT_SETTINGS` 的值（而不是
`Number('') === 0` 被夹到最小值）；布尔项只认真正的 boolean，`"false"`、`0` 等非法值回退默认。

## 2. 方案

`packages/dsh-deep-ptc-mode/lib/governor-settings.mjs`：

- `clampNumber`：空串/空白/null 直接返回默认；
- `flag`：`typeof === 'boolean'` 才采纳，否则默认。

## 3. 边界

- 不改 schema 的 min/max、不改跨字段夹取（#360）、不改 governor-core 侧的 `applySettings`。

## 4. 验收

1. `minReasoningChars: ''`、`maxPoints: '   '` → 默认值（红：旧实现夹到最小值）。
2. 合法数字照常生效。
3. `enableOverLongCoT: false` 保持 false；`'false'`、`0` 回退默认（红：旧实现当作开启）。
