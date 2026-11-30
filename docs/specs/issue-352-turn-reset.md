# spec: turn 边界清零步成功台账(#352)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`stepHadSuccess` 以 turn 内步号为键，新 turn 会复用同一个裸数字；`turn/start` 的清理清单里
必须有它，跨 turn 的旧结果不得冒充新步的成功证据（否则零产出步被漏记、G1-A 计数少一步）。

## 2. 方案

`packages/dsh-deep-ptc-mode/lib/governor-core.mjs`：`turn/start` 分支增加
`state.stepHadSuccess.clear()`（与 `fingerprintSteps`/`recentSteps` 等 per-turn 账目同口径）。

## 3. 边界

- 只加一行清理；不改步结算、`consecutiveZero` 的递增逻辑与其余 per-turn 账目。

## 4. 验收

1. 上一 turn 末步未结算时留下 `stepHadSuccess` 条目；`turn/start` 后该 Map 为空
   （红：旧实现条目残留）。
2. 既有深模式测试与 main 基线一致。
