# spec: 同一步的「有过成功」不被后续失败覆盖(#347)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`stepHadSuccess` 的语义是「该步是否出现过成功的工具结果」。并行批次（同一步多条 `tool/result`）
或「读成功 + 读不存在」时，后面的失败不得把 true 改回 false；只有全失败才是 false。

## 2. 方案

`packages/dsh-deep-ptc-mode/lib/governor-core.mjs` `tool/result` 分支：
`set(step, get(step) === true || !err.error)`。

## 3. 边界

- 只改这一处写入；不改 `noteAssistantStep`/`settleLastStep`/G1 判据与阈值。

## 4. 验收

1. 同一步「成功→失败」→ true（红：旧实现被覆盖成 false）。
2. 同一步「失败→成功」→ true。
3. 同一步只有失败 → false。
