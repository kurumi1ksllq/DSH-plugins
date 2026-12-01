# spec: 数字 runaway 按原文长度记账、通吃任意位数(#344)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

检测器以 token 的**原文长度**记账，而不是 `String(Number(token)).length`：
前导零（`0001`）与 5 位以上数字（epoch 秒、毫秒 id）都能被识别，不再静默失明。

## 2. 方案

`packages/dsh-deep-ptc-mode/lib/governor-softcut.mjs` `detectNumberRunaway`：

- 数字正则 `\d{1,4}` → `\d+`；
- token 保存 `raw`，gap/runEnd/digitChars 全部用 `raw.length`。

## 3. 边界

- 不改 run 的判定阈值（最小跨度、digitRatio、increaseRatio）、尾部规则与截断行为。

## 4. 验收

1. 120 个四位零填充计数（`0000 0001 …`）→ 命中（红：旧实现不命中）。
2. 60 个 10 位 epoch 计数 → 命中（红：旧实现正则不匹配，从不命中）。
3. 普通短数字列表、run 之后还有正文 → 仍不命中。
4. 包内测试与 main 基线一致。
