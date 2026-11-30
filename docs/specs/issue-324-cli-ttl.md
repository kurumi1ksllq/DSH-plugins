# spec: CLI 导入补齐 ttlSeconds 校验(#324)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`vault-sync import`(经 `validateIncomingEntries`)对 `ttlSeconds` 采用与 HTTP API 相同的规则:
缺省或 `null` = 无凭据 TTL;其余必须是正整数秒。`0`、负数、小数、字符串整批拒绝,不得落库。

## 2. 方案

`packages/dsh-credential-vault/lib/merge.mjs` 的 `validateIncomingEntries`:在 `validateMeta` 之前加
`ttlSeconds` 正整数校验(与 `lib/api.mjs` 导入段同一条规则),错误信息点名条目与字段。

## 3. 边界

- 不改 `applyImport` 的写入、冲突/跳过判定与 CLI 输出格式。
- 不重构 API 侧的重复校验:两处规则一致由测试与注释守护,合并成单一函数会改变 API 错误结构,
  超出本 issue 范围。

## 4. 验收

1. `ttlSeconds` 为 `0`/`-5`/`1.5`/`'60'` → 抛错且信息含 `ttlSeconds`。
2. `ttlSeconds` 为 `600`/`null`/缺省 → 通过。
3. 包内测试除 3 条 Windows 既存失败(#327)外全绿。
