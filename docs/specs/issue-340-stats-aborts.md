# spec: 快照与面板暴露 aborts 计数(#340)

> 分级 **standard**(跨两个 bundle:websearch 快照 + inventory 面板)。

## 1. 目标

被中止的搜索尝试在 `runtime.json` 里记 `aborts`(不计入 `failures`),但面板快照把它丢掉:
「调用次数」与「成功 + 失败」对不上,`aborts` 只写不读。目标:

- 快照 `providers[].stats` 带上 `aborts`(缺省 0),面板显示一格「中止 / Aborts」。
- `HANDOVER.md` 的快照字段清单同步补上。

## 2. 方案

- `packages/dsh-websearch-failover/index.js` `statsOf`:补 `aborts: Number.isFinite(entry.aborts) ? entry.aborts : 0`。
- `packages/dsh-websearch-failover/HANDOVER.md`:快照字段 `stats:{...}` 补 `aborts`。
- `packages/dsh-inventory/client/10-header.js`:中英词条 `providerAborts`(`中止` / `Aborts`)。
- `packages/dsh-inventory/client/80-websearch.js`:统计格子加 `statCell('aborts', …)`。
- 用 `node scripts/build-inventory-client.mjs` 重建 `client.js`(单一产物契约)。
- 版本:`dsh-websearch-failover@0.7.2`、`dsh-inventory@0.15.7` + 两条 CHANGELOG 条目。

## 3. 边界

- 不改 `recordResult` 的分类语义、不改 `failures` 口径、不动 `POST /stats/reset`(#337 另行处理)。
- 面板只多一格,不改排序/开关/余额等其它交互。

## 4. 验收

1. `runtime.json` 有 `{calls:1, successes:0, failures:0, aborts:1}` 时,`GET /state` 的
   `providers[].stats.aborts === 1`,且 `calls === successes + failures + aborts`。
2. `client.js` 与 `client/` 源拼装结果一致(`build:check` 绿)。
3. websearch 包内 `node --test test/mock-failover.mjs test/*.test.mjs test/test-*.mjs` 全绿;
   inventory 包内失败集合与 main 基线逐条相同(12 条 Windows 既存失败)。
