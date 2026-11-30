# spec: 非正数 timeoutMs 回退(#331)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

配置来源的 `timeoutMs`(提供方行或 `defaults.timeoutMs`)为 `0` 或负数时,不得原样传给
`setTimeout`;应按「调用方 → 提供方行 → defaults → `DEFAULT_TIMEOUT_MS`」取第一个**正数有限值**,
使请求正常发出。调用方的正数超时仍然最优先。

## 2. 方案

`packages/dsh-websearch-failover/lib/core.mjs`:

- 新增顶层 `positiveTimeout(value)`:正数有限值原样返回,否则 `undefined`。
- `search()` 的 `effectiveTimeout` 与 `probeAll()` 的 `timeoutMs` 都改为逐级 `??` 回退,
  末级 `DEFAULT_TIMEOUT_MS`(15000)。

## 3. 边界

- 不在 `loadConfig` 阶段拒绝配置(与 issue 给出的第二选项相比,回退改动面更小且不改变现有配置的可用性;
  拒绝会让已在用的 `0` 配置直接停止工作)。
- 不动余额探测的超时(#335 单独处理)、不动 `httpJson` 的签名。

## 4. 验收

1. 提供方行 `timeoutMs: 0` + `defaults.timeoutMs: 5000` → `search()` 成功命中该提供方。
2. 提供方行 `timeoutMs: -5` → 同上。
3. `defaults.timeoutMs: 0`、行内未配 → 回落到内置 15000,`search()` 成功。
4. `probeAll()` 同型配置返回 `ok: true`。
5. 包内 `node --test test/mock-failover.mjs test/*.test.mjs test/test-*.mjs` 全绿。
