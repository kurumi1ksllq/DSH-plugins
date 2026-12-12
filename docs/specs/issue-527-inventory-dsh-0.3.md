# issue 527 — dsh-inventory 适配 DSH 0.3.0-rc.1

## 现象

运行中的 DSH 版本为 `0.3.0-rc.1`。`plugin_manager` 的 `list_bundles` 对
`link:E:\Project-hub\DSH-plugins\packages\dsh-inventory` 返回：

```
error.code: incompatible-version
runtimeVersion: 0.3.0-rc.1
requirements: { "engines.dsh": "^0.2.0" }
rows: []
```

`rows: []` 说明整个 bundle 被跳过：Inventory 页、`inventory-gate` 的 MCP 挂载、
`prompt-inject` 行全部没有加载。

## 根因

`packages/dsh-inventory/package.json` 的 `engines.dsh` 停在 `^0.2.0`。
按 `dsh-doc` 的 `references/dsh-version.md`，`engines.dsh` 存在时**它单独决定**
兼容性，下界必须写成运行版本原文（含 prerelease 后缀）；`^0.2.0` 不接受
`0.3.0-rc.1`，因此被拒。

## 核查：是否只是声明过期

按 `dsh-upgrade-plugin` 的分类，先确认没有「changed surface」：

| inventory 使用的面 | 0.3.0-rc.1 实况 |
| --- | --- |
| loader 行 `insert` + `dsh.bundle.patch` | 保留，`cordis.patch.yml` 语法未变 |
| `dsh.client`（platform / immediately / inject） | 保留，`references/ui-plugin.md` 仍是同一结构 |
| `@deepseek-ai/dsh-mcp-client` | 包仍在（0.3.0-rc.1），peer 面未改名 |
| client inject 的 3 个模块 | `dsh-client-ui-layout` / `dsh-client-ui-sidebar` / `dsh-client-locale` 都在 bundle 行里 |
| `ctx.effect / on / emit / get / inject / plugin / logger` | cordis 核心，未变 |
| `ctx.skills / systemPrompt / tools / webServer / workingDirectory` | 对应行（skill、system-prompt、tools、webserver、working-directory）都在 |

安装包内没有 `docs/upgrade-guide/`（`upgrading.md` 要求的版本迁移指南），
因此按该指南的兜底要求，改为逐面核对上表 + 运行 `plugin_manager` 的兼容判定。
结论：**stale declaration**，不是 changed surface。

## 变更

1. `packages/dsh-inventory/package.json`
   - `engines.dsh`: `^0.2.0` → `^0.3.0-rc.1`
   - `version`: `0.15.43` → `0.15.44`（版本纪律：非测试文件变更必须升版）
2. 新增 `packages/dsh-inventory/test/dsh-version-contract.test.mjs`
   - 断言 `engines.dsh` 接受 `0.3.0-rc.1`，且不再接受 `0.2.x`
   - 反向验证：把 `engines.dsh` 改回 `^0.2.0`，该测试变红
3. 根 `CHANGELOG.md` 增 `dsh-inventory 0.15.44` 条目（规则 4）

## 非目标

- 不改其余 8 个 bundle 的 `engines.dsh`（同样停在 `^0.2.0`，但不在本 issue 范围）
- 不重启 DSH 进程
- 不改 inventory 的功能代码

## 验收

- `pnpm --filter dsh-inventory run test` 不新增失败（基线已有 10 项 Windows 环境失败：
  chmod 权限位、skill-catalog CLI、git 可执行文件探测）
- `pnpm verify` 绿
- `plugin_manager list_bundles` 中 dsh-inventory 不再带 `incompatible-version`，
  `rows` 展开为 3 行
