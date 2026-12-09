# issue-516 统计数字反映筛选后数量而非总量

分级:trivial(客户端 1 处统计口径修正,接口不变)

## 问题(来源 UI 审查)
`packages/dsh-inventory/client/95-panel.js`:
- `95-panel.js:345-359` `packages`/`mcp`/`skills` 已按 `listed()`(隐藏官方)和 `matches(q, …)`(搜索)过滤。
- `95-panel.js:458-474` `stats` 用 `packages.length`/`mcp.length`/`skills.length` 统计,即筛选后的数量。

触发:输入搜索词或隐藏官方包后,「统计」与导航 rail 的 overview 计数同步缩水,用户无法得知真实总量。

## 修法
统计使用过滤前的总量。**优先用服务端已返回的 `data.counts`**（`packages/dsh-inventory/lib/inventory.js:260-270` 已给出 `{packages, mcp, skills, …}` 的过滤前计数），客户端不必重算，避免与服务端口径漂移；仅当 `counts` 缺失时回落到 `allPackages.length`、`(data?.mcp ?? []).length`、`(data?.skills ?? []).length`。导航 rail 计数保持同一口径。

## 验收
- 搜索或隐藏官方时,统计显示真实总量(或明确标注筛选后),不随筛选缩水。
- 反向验证:把统计改回用筛选后长度,断言统计随筛选缩水(变红)。

## 变更点
仅客户端统计口径,无接口变更。
