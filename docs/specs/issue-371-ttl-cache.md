# spec: 远端 TTL 缓存真正生效且按仓库建键(#371)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

- 生产路由(`GET /inventory/sync`)按固定 TTL(30 秒)读取远端,缓存真正减少重复远端请求。
- 缓存按**当前仓库配置**建键(`transport.kind + mode + repo + ref + path`):TTL 内切换仓库/分支/路径
  不会返回上一个仓库的 rows。

## 2. 方案

- `packages/dsh-inventory/lib/sync-service.js`:计算 `cacheKey`,命中要求 key 相同;写入时一并保存 key。
- `packages/dsh-inventory/index.js`:导出 `SYNC_STATUS_TTL_MS = 30_000`,`handleSync` 传
  `options: { ttlMs: SYNC_STATUS_TTL_MS }`;`?refresh=1` 仍触发快照刷新(与本缓存无关)。

## 3. 边界

- 不改 `fetchFleet`/`fetchManifest` 的请求形态、失败记忆、`fromCache/cacheAgeMs` 字段语义。
- 不把 TTL 设成 `syncStatus` 的默认值(直接调用者保持每次真实读取),只有路由显式传。

## 4. 验收

1. 同一仓库、TTL 内两次 `syncStatus({ttlMs:60000})` → 第二次 `fromCache:true`、远端只请求 1 次。
2. TTL 内把 `repo` 换掉 → 重新请求(`fromCache` 不出现),不再返回旧仓库的 rows(红:旧实现直接命中缓存)。
3. 既有 TTL 用例(`test/t4-inv.test.mjs`)与 host-route 用例全绿。
4. 包内测试除与 main 基线相同的环境性失败外全绿。
