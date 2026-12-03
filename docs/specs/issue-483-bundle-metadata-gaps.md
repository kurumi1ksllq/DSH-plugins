# issue-483 · 多个 bundle 缺 locale/icon 显示元数据（P2）

> 分级 trivial。全 bundle 审查发现：三个 bundle 缺 Plugin Manager 显示元数据，标题/描述/图标回退默认值，不阻断加载但影响可发现性。

## 缺陷

**D1（提示）** 以下 bundle 缺 `locale/` 目录或 `icon` 导出，Plugin Manager 标题回退包名、图标回退默认 artwork：

- `dsh-deep-ptc-mode`：`package.json:76-89` 无 `./locale/*.json` 与 `./icon` 导出，无 `locale/` 目录；`assets/icon.png` 未以 `./icon` 导出。
- `dsh-ecc`：`package.json:15-24` `files` 无 `locale`/`icon`，目录无 `locale/`、无 `icon.svg`。
- `dsh-websearch-failover`：`locale/en.json`、`zh.json` 各 51 键但无 `meta.title/description`，Plugin Manager 回落 package.json。

后果：Plugin Manager 中这三个 bundle 的标题/描述/图标为默认回退值，可发现性与辨识度降低。不影响功能加载。

证据：各 bundle `package.json` 的 `exports`/`files`/`dsh.client` 字段；`ls` 各 bundle 目录确认无 `locale/`。

## 修法

- 为三个 bundle 补充 `locale/en.json`、`locale/zh.json` 的 `meta.title`/`meta.description`。
- 补充 `icon.svg` 并加入 `exports`/`files`。
- 按 `dsh-doc` skill 的 host-plugin.md 显示元数据清单补齐。

## 验收

| # | 验收 | 结果 |
| --- | --- | --- |
| F1 | 三个 bundle 在 Plugin Manager 显示自定义标题/描述/图标 | 待做 |
| F2 | `pnpm verify` 打包元数据检查通过 | 待做 |

## 裁剪

无裁剪。

## 边界

- 只补显示元数据（locale/icon），不改运行时功能代码。
- 不改各 bundle 的包名、行 id、cordis.patch.yml 的 `- id:`。
