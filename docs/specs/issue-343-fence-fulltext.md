# spec: 围栏奇偶判定看全文(#343)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`insideUnclosedCodeFence` 的语义是「当前尾部是否位于未闭合围栏内」，判定必须对**全文**计
``` 的奇偶，而不是只看最后 4000 字符。长代码块（写几百行）期间不得被启发式截断。

## 2. 方案

`packages/dsh-deep-ptc-mode/lib/governor-softcut.mjs` `insideUnclosedCodeFence`：
去掉 `slice(-4000)`，对全文 `match(/```/g)` 计奇偶。

## 3. 边界

- 只改判定窗口；不改三个调用点（churn / action-churn / over-long-cot）、不改精确重复与非法工具调用的截断。

## 4. 验收

1. 约 9KB 的未闭合块 → true（红：旧实现只看尾部 4KB，返回 false）。
2. 闭合块 → false。
3. 单围栏、成对围栏、无围栏的边界不变。
