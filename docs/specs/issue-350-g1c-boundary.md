# spec: G1-C 的步数上限是闭区间(#350)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`单个回合最多执行步数 = N` 时，第 N 步放行、第 N+1 步才拦截（步号 1 基）。
现状是 `>=` 把第 N 步也拦下，实际上限只有 N-1。

## 2. 方案

`packages/dsh-deep-ptc-mode/lib/governor-core.mjs` `evaluateG1`：
`state.stepInTurn + 1 > CONFIG.g1cMaxStepsPerTurn` 才命中 G1-C。

## 3. 边界

- 只改比较符与注释；不改 `nextStep` 的取值、其它 G1 判据与拦截文案。

## 4. 验收

1. `stepInTurn = max-1`（下一步是第 max 步）→ 不命中（红：旧实现命中）。
2. `stepInTurn = max` → 命中 G1-C，`nextStep = max+1`。
3. 把上限调到 10：第 9、10 步放行，第 11 步拦截。
4. 包内测试与 main 基线一致。
