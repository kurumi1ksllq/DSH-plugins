# spec: `POST /stats/reset` 返回面板快照(#337)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`POST <API_BASE>/stats/reset` 的响应与其余四个路由同构:`{ok, generatedAt, providers[]}` 快照
(重置后),而不是裸 runtime 记录;面板的 `normalizeProviders` 因此不再抛 `bad-payload`。

## 2. 方案

`packages/dsh-websearch-failover/lib/api.mjs`:

- 路由改为 `async`:`await resetStatsFn(id)`(该函数经状态互斥串行化并落盘),然后 `return snapshot()`。
- 越界/非法 `id` 仍 400 `invalid-reset`;未接线仍 500 `unsupported`。
- 文件头注释补一句"返回快照"。

`test/test-t4web.mjs` 的 resetStats 用例:原断言(`one.stats.a === undefined`)编码了缺陷,
改为断言快照形状(`ok === true`、`providers[]`)+ 按提供方 `stats.calls` 归零 + 落盘结果;
配置文件从 `absent.json` 换成含 a/b 两个提供方的清单,快照才列得出这两家。

## 3. 边界

- 不改 `resetStats`/`writeRuntime` 语义,不改面板代码(面板本就按快照解析)。
- 不新增响应字段(不加 `reset` 之类的元数据),保持与兄弟路由完全同构。

## 4. 验收

1. `{id:'a'}` → 200,`ok === true`、`providers` 为数组、a 的 `stats.calls === 0`、b 的 `stats.calls` 不变。
2. `{}` → a 与 b 都归零。
3. runtime.json 落盘结果与响应一致。
4. 包内 `node --test test/mock-failover.mjs test/*.test.mjs test/test-*.mjs` 全绿。
