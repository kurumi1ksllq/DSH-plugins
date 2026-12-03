# issue-477 · task-graph 与 task-dispatcher systemPrompt order 21000 撞号（P1）

> 分级 standard。全 bundle 审查发现：两个 bundle 的 systemPrompt 段落同占 order 21000，当前 latent（task-graph 未安装），安装后需解决。

## 缺陷

**D1（重要）** `dsh-task-dispatcher/index.js:27` `CONTEXT_ORDER = 21000`（context 通道，name `dsh:auto-delegation-discipline`）与 `dsh-task-graph/lib/discipline.mjs:10` `ROUTING_SECTION_ORDER = 21000`（section 通道，name `dsh:task-graph-routing`）同占 21000。

修正说明：宿主 `dsh-system-prompt` 的 section 与 context 是两套独立集合各自排序（asar 源码 `:52-58/:78-83`），两者分属不同集合，各自集合内 order 唯一，不构成同集合内撞号。但两套集合合并到最终提示词的显示顺序未验证，安装 task-graph 后需实测合并行为。

补充：dev-flow 契约测试已把 21000 定义为委派纪律专属位（`dev-flow/test/contract.test.mjs:86-87`）。

证据：`dsh-task-dispatcher/index.js:27,40`；`dsh-task-graph/lib/discipline.mjs:9-10`；`index.js:29`。

## 修法

- 将 `dsh-task-graph/lib/discipline.mjs:10` 的 `ROUTING_SECTION_ORDER` 从 21000 迁出，落 21050–21100 空档（如 21080），避开 task-dispatcher 的 21000 与 dev-flow 的 21050、skill-surface 的 21100。
- 安装 task-graph 后实测合并显示顺序，确认无相邻冲突。

## 验收

| # | 验收 | 结果 |
| --- | --- | --- |
| F1 | task-graph routing section order 不再与 task-dispatcher 同占 21000 | 待做 |
| F2 | 安装 task-graph 后，两段在组装提示词中的显示顺序无冲突 | 待做 |
| F3 | 既有 task-dispatcher 委派纪律注入不受影响 | 待做 |

## 裁剪

无裁剪。

## 边界

- 只改 `dsh-task-graph` 的 order 常量，不改 task-dispatcher。
- 不改其它 bundle 的 order。
