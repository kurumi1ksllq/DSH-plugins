# spec: 只勾选技能也会触发插件仓库克隆(#377)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

新机器上只勾选 `skill` 条目、没有勾选任何 repo 插件时,`applyItems` 同样会尝试一次
`bootstrapRepoClone`(技能与 repo 插件取自同一个仓库副本);克隆失败时给出「克隆插件仓库失败」,
而不是误导性的「仓库里没有 skills/<name>」,且每个条目只报一条结果。

## 2. 方案

`packages/dsh-inventory/lib/sync-apply.js`:

- 新增 `needsRepoClone(entry, options)`:`(plugin && source==='repo') || skill` 且 `resolveNeedsClone`。
- `needsClone` 与「克隆失败后标记已报告」的循环都改用它。

## 3. 边界

- 不改 `bootstrapRepoClone`、`copySkill` 的复制/回滚逻辑与 vault 写入。
- 不改 mcp 条目(仍「暂不支持自动安装」)。

## 4. 验收

1. 只选一个 skill、`repoRoot` 不存在、`repoUrl` 已给、git 不可用 → 恰好一条结果、错误为
   `克隆插件仓库失败…`(红:旧实现只报「仓库里没有 skills/ponytail」且没触发克隆)。
2. 已存在含 `skills/<name>` 的仓库副本时,技能安装路径行为不变(既有用例)。
3. 包内测试除与 main 基线相同的环境性失败外全绿。
