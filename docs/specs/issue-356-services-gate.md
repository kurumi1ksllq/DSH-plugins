# spec: mode=off 时两个治理服务拒绝受理(#356)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`stallGovernor.denyToolCategory` / `rejectStep` 在 `CONFIG.mode === "off"` 时返回
`{accepted:false, reason:"governor-disabled…"}`，而不是 `accepted:true` + 日志——
off 下没有任何钩子会消费这个拦截，受理即撒谎。与 soft-cut 的能力门同一口径。

## 2. 方案

`packages/dsh-deep-ptc-mode/lib/governor-apply.mjs`：两个服务入口开头加
`if (CONFIG.mode === "off") return {accepted:false, …}`（rejectStep 额外带 `pending:false`）。

## 3. 边界

- 不改服务入参校验、幂等键、事件发射、日志；不改 #354 的「钩子总是装配」。
- 非 off 档位行为不变。

## 4. 验收

1. off 装配后两个服务 → `accepted:false`、reason 含 `governor-disabled`（红：旧实现 accepted:true）。
2. g1g2 装配后两个服务照常受理。
