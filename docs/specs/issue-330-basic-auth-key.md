# spec: basic-auth 提供方不再被索要 API key(#330)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`auth.type: 'basic'` 的提供方(SearXNG 等)不需要 API key:`search()`/`probeAll()` 不得因缺 key 抛
`KEY_MISSING`、不得把它写成 86400s auth 冷却;面板 `keyPresent` 不得再报「未配置密钥」。

## 2. 方案

- `lib/core.mjs`:新增导出 `providerNeedsKey(provider)`(`auth.type === 'basic'` 时为 false);
  search/probeAll 改为 `const key = providerNeedsKey(provider) ? resolveKey(provider) : ''`。
- `index.js`:`keyPresent()` 对 basic-auth 提供方按 `auth.usernameEnv`/`passwordEnv` 是否解析得到值判定
  (review 裁决:无条件 true 会把「basic 凭据没配」也报成健康;与适配器「两者都为空才抛错」保持一致)。
- basic-auth 分支自身对「usernameEnv/passwordEnv 缺失」的严格报错保持不变。

## 3. 边界

- 不改其余 auth.type(header/bearer)与无 auth 条的既有行为(filter/bearer 仍需要 key)。
- 不改余额探测(`keyOf` 对 basic 仍返回 '')。
- 不改 `resolveKey` 本身的判定顺序。

## 4. 验收

1. 只有 `auth:{basic,...}`、无任何 key 字段 + env 就位 → `search()` 命中该提供方,请求带 `Basic` 头,
   state 文件不产生冷却记录。
2. `probeAll()` 同型配置 `ok: true`。
3. 面板 `GET /state`:`keyPresent` 在 env 就位时为 true、两者都缺时为 false。
4. 包内 `node --test test/mock-failover.mjs test/*.test.mjs test/test-*.mjs` 全绿。
