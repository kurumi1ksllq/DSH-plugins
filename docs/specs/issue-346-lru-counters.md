# spec: churn / over-long 计数 Map 真正按 LRU 逐出(#346)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`churnCountBySession` 与 `overLongCountBySession` 的注释宣称是 LRU（上限 32，逐出最久未使用），
但实现按插入序逐出：仍在被反复软切的会话会被逐出，计数从 1 重来，升级文案与预算说明全部重置。

## 2. 方案

`packages/dsh-deep-ptc-mode/lib/governor-softcut.mjs`：`recordChurnCut` 与 `recordOverLongCut`
在命中已有条目时先 `delete` 再 `set`（重新插入到 Map 末尾），随后照常做有界逐出。

## 3. 边界

- 不改计数语义（turn 归零、occurrence 递增）、渲染文案、上限值。
- 不改其它有界 Map 的清理方式。

## 4. 验收

1. 填满上限后，重新计数最旧的会话，再插入新会话：最旧会话存活、次旧会话被逐出（红：修复前最旧会话被逐出）。
2. over-long 计数同口径。
3. 同 turn 重复计数累加不重置。
4. deep-ptc 包内测试与 main 基线一致。
