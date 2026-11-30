# spec: 克隆失败时每个条目只产出一条结果(#375)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`applyItems` 遵守「一个条目一条结果」:仓库克隆失败时,repo 来源插件只出现**一条**失败记录,
`failed` 计数等于失败条目数,不随 N 翻倍。

## 2. 方案

`packages/dsh-inventory/lib/sync-apply.js`:bootstrap 失败时记录 `cloneFailed` 集合(按 `entryKeyOf`),
主循环开头 `if (cloneFailed.has(key)) continue`,不再让 `resolveSpec` 的失败重复推一行。

## 3. 边界

- 只去重「克隆失败已报告」的条目;正常失败(规格解析/安装失败)仍按原逻辑各报一条。
- 不改 `bootstrapRepoClone`、`resolveSpec`、回滚与汇总结构。

## 4. 验收

1. 仓库地址不可克隆(git 不存在)时,一个 repo 插件 → `results.length === 1`、`failed === 1`(红:两行、`failed 2`)。
2. 既有 `applyItems` 用例(缺仓库副本、pnpm 缺失、回滚)全绿。
3. 包内测试除 与 main 基线逐条相同的环境性失败（不新增失败）外全绿。
