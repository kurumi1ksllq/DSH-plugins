# spec: 已安装的 `self` 条目同样 `skip`(#374)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

清单里 `self: true` 的条目(同步插件自身)在**已安装**分支也必须是 `skip`,不因版本不同变成
`outdated`、不因同版本变成 `current`、不因被禁用变成 `disabled`;并且从不计入 `actionable`。

## 2. 方案

`packages/dsh-inventory/lib/sync-diff.js` 的 `diffManifest`:在「present 且不是未安装」之后、
eligibility/disabled/版本比较之前,加 `if (entry.self === true) → skip` 分支(与未安装分支同一 reason)。

## 3. 边界

- 只加这一处短路;不改 eligibility 判定、`summarizeDiff` 状态分类、`local-only` 分支与排序规则。
- 不改清单格式与 `self` 字段语义。

## 4. 验收

1. 已安装 `self` + 清单版本更高 → `skip`,`actionable === 0`(红:旧实现 `outdated`)。
2. 已安装 `self` + 版本相同 → `skip`(红:`current`)。
3. 已安装 `self` + 本机禁用 → `skip`(红:`disabled`)。
4. 包内测试除 与 main 基线逐条相同的环境性失败（不新增失败）外全绿。
