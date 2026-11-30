# spec: 两个 env 键登记为「env 固定」(#349)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`resetConfigFromEnv()` 读取的两个 env（`DSH_STALL_GOVERNOR_G1A_WINDOW`、`DSH_STALL_GOVERNOR_G1A_REASONING`）
必须出现在 `ENV_BY_KEY`，使 `envOwnedKeys` 登记它们：持久化设置不能覆盖 env 固定的窗口与思考阈值。

## 2. 方案

`packages/dsh-deep-ptc-mode/lib/governor-core.mjs`:`ENV_BY_KEY` 增加
`g1aWindowSize: "DSH_STALL_GOVERNOR_G1A_WINDOW"`、`g1aReasoningMin: "DSH_STALL_GOVERNOR_G1A_REASONING"`。

## 3. 边界

- 不改 `intEnv` 读取、`applySettings` 的其余键、schema 与默认值。

## 4. 验收

1. 设这两个 env 后 `resetConfigFromEnv()`：两键在 `envOwnedKeys` 中、`CONFIG` 取到 env 值。
2. 再 `applySettings({g1aWindowSize:20, g1aReasoningMin:0})`：env 值不被覆盖（红：旧实现被持久化覆盖）。
3. 包内 deep-ptc 测试除与 main 基线相同的环境性失败外全绿。
