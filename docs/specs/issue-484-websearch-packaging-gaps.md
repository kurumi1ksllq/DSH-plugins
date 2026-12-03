# issue-484 · websearch-failover 打包声明漏项（P2）

> 分级 trivial。全 bundle 审查发现：websearch-failover 的 package.json 打包声明有多项漏项，打包发布会丢文件。

## 缺陷

**D1（提示）** `dsh-websearch-failover/package.json` 存在以下打包声明问题：

1. **无 `dsh.client` 声明**：`package.json:46-51` 的 `dsh` 只有 `manifestVersion` + `bundle.patch`，无 `dsh.client`。但 `README.md:159`、`HANDOVER.md:61` 声称有 `dsh.client{platform:web,...}`。宿主 `dsh-client-modules` 仅扫描声明 `dsh.client` 的包，故 `client.js` 半区实际不会被组合加载。
2. **`files` 漏项**：`package.json:36-45` `files` 漏 `search.mjs` 与 `tools/`，而 `scripts` 的 search/probe/list/verify:installed 均指向它们；link 安装不触发 files 过滤，打包发布会丢。
3. **exports 缺 `./locale/*.json`**：同级 dsh-inventory/dsh-credential-vault 都有，本包缺。

后果：主功能不受影响（client.js 只注册 locale 字典不占 slot），但打包发布时 `search.mjs`/`tools/` 会丢失，脚本不可用；client 半区不被组合加载，与文档声称不符。

证据：`package.json:36-51`；`README.md:159`；`HANDOVER.md:61`；`scripts/` 指向 `search.mjs`/`tools/`。

## 修法

- 在 `package.json` 补充 `dsh.client` 声明（与 README/HANDOVER 一致），或修正文档移除声称。
- `files` 补充 `search.mjs` 与 `tools/`。
- `exports` 补充 `./locale/*.json`。

## 验收

| # | 验收 | 结果 |
| --- | --- | --- |
| F1 | 打包后 `search.mjs`/`tools/` 在发布包中存在 | 待做 |
| F2 | `dsh.client` 声明与文档一致 | 待做 |
| F3 | `pnpm verify` 打包检查通过 | 待做 |

## 裁剪

无裁剪。

## 边界

- 只改 `package.json` 的打包声明，不改运行时代码。
- 不改包名、行 id。
