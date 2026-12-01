# spec: web_fetch 目标键保留 query(#351)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`targetKey` 的 URL 分支保留 query（仍忽略 fragment）：`?page=1..4` 是四个不同目标，
与同文件 `read` 分支把 offset/limit 放进键的口径一致；同一地址仍是同一目标。

## 2. 方案

`packages/dsh-deep-ptc-mode/lib/governor-core.mjs`：`key = u.origin + u.pathname + u.search`。

## 3. 边界

- 不改 `read`/命令/兜底分支的键构造，不改 G2-A/G2-B 的阈值与滑窗。

## 4. 验收

1. 同一接口 `?page=1..4` → 四个不同键（红：旧实现塌成一个）。
2. 完全相同的 URL → 同一键。
3. fragment 不参与键（`/doc` 与 `/doc#x` 同键）。
4. `read` 的 offset 仍分页。
