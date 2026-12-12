# issue 527 — dsh-inventory 适配 DSH 0.3.0-rc.1

grade: standard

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

## 边界

界内：

- `dsh-inventory` 的 `engines.dsh` 与 `version`。
- `scripts/check-bundle-versions.mjs` 规则 1：不改它，`pnpm verify` 会因
  「声明比门禁的硬编码更准确」而红，inventory 的改动无法落地。
- 上述门禁的测试（`test/check-bundle-versions-engines.test.mjs`、
  `test/semver-range.test.mjs`）。

界外（本次不动）：

- 其余 8 个 bundle 的 `engines.dsh`。它们同样被 0.3.0-rc.1 拒绝，但每个包的迁移
  要各自核对 surface，属于独立工作。门禁为它们保留 `LEGACY_DSH_LINE` 迁移 note，
  不阻断、也不假装已迁移。
- 本 issue **不建**后续 issue 号：是否推进其余 8 个包由用户决定；未决定前
  `LEGACY_DSH_LINE` 的 note 就是唯一的可见提示，删除条件写在常量注释里。
- 不重启 DSH 进程。

## 变更

1. `packages/dsh-inventory/package.json`
   - `engines.dsh`: `^0.2.0` → `^0.3.0-rc.1`
   - `version`: `0.15.43` → `0.15.44`（版本纪律：非测试文件变更必须升版）
2. `scripts/check-bundle-versions.mjs` 规则 1
   - 变更点：`EXPECTED_DSH_RANGE = '^0.2.0'`（单值硬编码）→
     `DSH_TARGET_VERSION = '0.3.0-rc.1'` + `LEGACY_DSH_LINE`
   - 理由：原规则要求每个包声明 0.2 线，会把「声明更准确」判红。改成
     「声明必须接受目标运行时」，旧线降级为迁移 note。
   - 关键：判定改用 `scripts/lib/semver-range.mjs` 的真 SemVer 语义。中间一版用
     小版本行正则，`^0.3.1` / `^0.3.0-rc.2` 会被放行——那正是本 issue 的失效模式，
     已被双轴 review 指出并修掉。
3. 新增 `scripts/lib/semver-range.mjs`：`^ ~ >= <= > < =`、空格 AND、`||` OR、
   prerelease 规则（`0.3.1-rc.1` 不在 `^0.3.0-rc.1` 内）。
4. 新增 `packages/dsh-inventory/test/dsh-version-contract.test.mjs`（2 项）：
   声明必须是 `^<target>`，且不再落在 0.2 线。
5. 新增 `test/check-bundle-versions-engines.test.mjs`（7 项）：目标线通过、旧线给
   note、区间写法的旧线也认、下界高于目标的 5 种写法全部报错、非 SemVer 文本报错、
   缺 `engines.dsh` 报错。
6. 新增 `test/semver-range.test.mjs`（8 项）：caret 上下界、0.x caret、prerelease
   排除、区间两端、OR、通配符的 npm 语义、非法文本。
7. 根 `CHANGELOG.md` 增 `dsh-inventory 0.15.44` 条目（规则 4），内含门禁变更说明。

## 验收

- `pnpm --filter dsh-inventory run test` 不新增失败。基线（改动前实测）为
  713 tests / 702 pass / **11 fail**，失败清单：

  1. `#290 atomicWrite 把已存在文件的权限位纠正为指定 mode`
  2. `#290 writeState 覆盖已存在的状态文件时把权限收紧到 0600`
  3. `the CLI hides every unkept skill and reports a machine-readable summary`
  4. `an unmatched keep name exits 2 and names it`
  5. `a keep file carries the same list as --keep`
  6. `--restore puts every skill back in the model catalog`
  7. `an empty keep list refuses to run instead of hiding every skill`
  8. `a bare -- forwarded by the package manager is ignored`
  9. `visibleAfter reports the live catalog size, not the number of files scanned`
  10. `bootstrapRepoClone clones into a fresh (nested) repo root`
  11. `bootstrapRepoClone surfaces clone stderr and cleans the slate for retry`

  成因：Windows 上 `chmod` 权限位不生效（1-2）、skill-catalog CLI 依赖的宿主环境
  （3-9）、`git` 可执行文件探测（10-11）。改动后失败清单必须逐条相同。
- `pnpm verify` 绿，且 `bundles ok: 9 checked`；8 个未迁移包各有一条 legacy note，
  inventory 无 note。
- 门禁行为验收：`^0.3.0-rc.1` 与 `^0.2.0` 均绿（后者带 note）；`^0.3.1`、
  `^0.3.0-rc.2`、`^0.1.0`、`latest`、缺 `engines.dsh` 全部报错。
  反向验证：把 `DSH_TARGET_VERSION` 改回 `0.2.0`，`test/check-bundle-versions-engines.test.mjs`
  的首例变红；把 `satisfies` 换成小版本行正则，`^0.3.1` 用例变红。
- 根 `test/` 不新增失败：基线为 117 pass / 6 fail（`copy-drift` 1 项 +
  `skill-surface-scripts` 5 项，`git stash` 后在干净树上同样失败）。
- `plugin_manager list_bundles` 中 dsh-inventory 不再带 `incompatible-version`，
  `rows` 展开为 inventory / inventory-gate / prompt-inject 三行。
