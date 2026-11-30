# spec: 条目的 kind 取所在数组的语义(#382)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`parseManifest` 解析后,每条 `kind` 等于它所在数组的语义(`plugins`→`plugin`、`mcp`→`mcp`、
`skills`→`skill`):行内缺省不再产生 `unknown`;行内写了与数组矛盾的 kind 也不改变归属
(清单是手改的仓库文件,数组本身已经说明了类型)。

## 2. 方案

`packages/dsh-inventory/lib/manifest.js`:三个数组各自 `normalizeEntry(row, 'plugin'|'mcp'|'skill')`,
`normalizeEntry` 直接用传入的 kind(不再读 `row.kind`)。

## 3. 边界

- 不改 `manifestVersion` 校验、`list()` 的 name 过滤、其余字段归一。
- 不改 `entryKey`/`entriesOf`/`diffManifest` 的逻辑(它们本就按 kind 工作,只是拿到了正确输入)。

## 4. 验收

1. 三行清单(均不写 kind)解析出的 key 是 `plugin:…`/`mcp:…`/`skill:…`(红:`unknown:…`)。
2. `plugins` 里写 `kind:"skill"` 仍归为 `plugin`。
3. 本机已装同样三项时 `diffManifest` 不再出现重复 key,且无 `missing`(红:6 行、3 个 `unknown:* missing`)。
4. 包内测试除与 main 基线相同的环境性失败外全绿。
