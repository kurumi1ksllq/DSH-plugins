# issue-516 统计数字反映筛选后数量而非总量

分级:trivial(客户端 1 处统计口径修正,接口不变)

## 问题(来源 UI 审查)
`packages/dsh-inventory/client/95-panel.js`:
- `95-panel.js:345-359` `packages`/`mcp`/`skills` 已按 `listed()`(隐藏官方)和 `matches(q, …)`(搜索)过滤。
- `95-panel.js:458-474` `stats` 用 `packages.length`/`mcp.length`/`skills.length` 统计,即筛选后的数量。

触发:输入搜索词或隐藏官方包后,「统计」与导航 rail 的 overview 计数同步缩水,用户无法得知真实总量。

## 修法
统计使用过滤前的总量:`allPackages.length`、`(data?.mcp ?? []).length`、`(data?.skills ?? []).length`(或明确标注"筛选后"),让用户看到真实安装量。导航 rail 计数可保留筛选后口径或同步改为总量,保持口径一致。

## 验收
- 搜索或隐藏官方时,统计显示真实总量(或明确标注筛选后),不随筛选缩水。
- 反向验证:把统计改回用筛选后长度,断言统计随筛选缩水(变红)。

## 变更点
仅客户端统计口径,无接口变更。
