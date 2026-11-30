# spec: diff 行保留 `spec`,git 来源可安装(#373)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`diffManifest` 产出的行保留条目的 `spec`(与 `source` 一样来自清单),让 `resolveSpec` 的 git 分支
真正生效:勾选一个 `source:'git'` 的插件后,安装流程走到依赖写入/安装,而不是报「来源无法解析：git」。

## 2. 方案

`packages/dsh-inventory/lib/sync-diff.js` 的 `row()`:补 `spec: entry.spec`。
清单侧 `normalizeEntry` 已保留 `spec`(#382 之后同样保留)。

## 3. 边界

- 只加一个字段;不改 `resolveSpec` 的分支、`applyItems` 的安装/回滚流程、面板渲染。
- 不把 `spec` 用于非 git 来源的判断。

## 4. 验收

1. `diffManifest` 对 `source:'git', spec:'github:o/r'` 的行,`row.spec === 'github:o/r'`(红:undefined)。
2. 把该行交给 `applyItems`(空 profile + 假 pnpm):失败信息不是「来源无法解析」,而是安装阶段错误(红:来源无法解析)。
3. 包内测试除与 main 基线相同的环境性失败外全绿。
