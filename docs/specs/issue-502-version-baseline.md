# issue 502：版本纪律基线红——3 个 bundle 未升版 + 6 个 tag 缺 CHANGELOG

> 分级：standard（跨 6 个文件、含脚本逻辑变更、>30 行）。

## 背景

`main` 上 `pnpm verify` 与仓库级测试恒红，每个 PR 的 CI 都跟着红，与 PR 本身的改动无关。用户报的现象是「3 个包未升版 + 多个 tag 缺 CHANGELOG」，实测把范围查全了（见下）。

实测口径：`node scripts/check-bundle-versions.mjs`（POSIX 路径 = CI 口径）+ `node --test test/*.test.mjs`，HEAD `d6bc2de`。

### 实测到的失败清单

| # | 失败项 | 平台 | 本 issue 处理 |
|---|---|---|---|
| 1 | 规则 3：`dev-flow` / `dsh-ecc-skills` / `dsh-task-graph` 改动后未升版 | 全平台 | 是 |
| 2 | 规则 4：6 个 tag 无 CHANGELOG 条目 | 全平台 | 是 |
| 3 | `docs-contract`：Unreleased 条目计数写 84、实际 87 | 全平台 | 是 |
| 4 | `docs-contract`：deep-ptc 两个 README 仍写 `1.19.28`，包已是 `1.19.29` | 全平台 | 是（见变更点） |
| 5 | `flow-state`：`.flow/392.json` 用了非法枚举 `in_progress` | 全平台 | 是（见变更点） |
| 6 | `check-bundle-versions-rule3`：6 条测试 `spawnSync ls ENOENT` | 仅 Windows | 是（脚本可移植性） |
| 7 | `copy-drift`：`ERR_UNSUPPORTED_ESM_URL_SCHEME`（`e:` 协议） | 仅 Windows | 否 |
| 8 | `docs-contract`：`ci.yml must run pnpm install` —— 工作区是 CRLF，正则按 `\n` 锚定 | 仅本机工作区 | 否 |
| 9 | `skill-surface-scripts`：5 条，测试脚手架写死 POSIX（`execFileSync('bash', …)` 落到 WSL 启动器；PATH 用 `:` 而不是 `path.delimiter`） | 仅 Windows | 否 |

第 8 条不是内容缺陷：`git ls-files --eol` 显示 `i/lf w/crlf`，`.gitattributes` 要求 `eol=lf`，是这份 checkout 的历史遗留（先于 .gitattributes 检出）。CI 上是 LF，不红。**重写工作区行尾属于环境操作，不在本 PR 内做**，只记录。

## 目标

1. 四个 bundle 升版：`dev-flow` 0.9.0→0.9.1、`dsh-ecc-skills` 0.6.4→0.6.5、`dsh-task-graph` 0.1.0→0.1.1、`dsh-deep-ptc-mode` 1.19.29→1.19.30；`dsh-ecc` 的 `dsh.plugin.json` 版本同步（`verify-provider.mjs` 硬校验两者相等）。
2. 补齐 10 条 CHANGELOG 条目：6 个已发布但漏记的 tag + 4 个新版本（不写新版本，合并后打 tag 会立刻再红）。
3. 修 `check-bundle-versions.mjs` 的可移植性，让本地能复现 CI 的同一结论。
4. 修掉第 4、5 两条同属「基线红」的陈旧文档/状态，使 CI 真正转绿。

## 边界

- 不改任何产品逻辑；只动版本号、CHANGELOG、README 版本字样、非法枚举、以及检查脚本自身。
- 不新建 tag：按 FLOW，tag 在合并后于 main 上打。
- 不重排 CHANGELOG 结构：新条目追加到 Unreleased 段末尾，并更新该段条目计数。
- 不动 `dsh-inventory` 的 11 条 Windows 环境性失败（权限位 / POSIX shell / git 探测），与本次改动无关。
- 不动第 7、8、9 条（Windows 独占 / 工作区行尾），只在结论文档里登记。

## 验收

1. `node scripts/check-bundle-versions.mjs` 退出 0；在 Windows 与 Linux 上得到同一结论（不再误报 `mis-tagged`）。
2. `node --test test/*.test.mjs`：`check-bundle-versions*.test.mjs` 与 `flow-state.test.mjs` 全绿；`docs-contract.test.mjs` 除第 8 条外全绿（第 8 条由本机工作区 CRLF 造成，CI 是 LF 检出，不红）；整体在本机只剩第 7、8、9 条 Windows 独占失败，与基线逐条比对无新增。CI（Linux）上该套件应全绿。
3. `pnpm verify` 退出 0（三段：verify-packages / check-profile / check-bundle-versions）。
4. `pnpm test` 与基线逐条一致（根 `test` 脚本是 `pnpm -r --if-present run test && node --test test/*.test.mjs`，根套件也算在内）：`dsh-inventory` 11 条 + 根套件 7 条，全部为环境性，无新增。
5. 新写的 CHANGELOG 条目与对应提交内容一致，不臆造改动或验证结论。

## 裁剪

不裁剪：standard 档走完整 TDD + 双轴 review。

## 已知未覆盖（本 PR 不处理，已立跟踪）

- **#504**：`lib-git-status/run.js` 的 `cmd.exe /d /c` 包装让 gh 参数可拼接命令（Windows）。本 PR 只删掉 CHANGELOG 里「不引入 shell 注入面」这句错误表述，不改产品代码。
- **#505**：`dsh-inventory` 0.15.37 / 0.15.38 / 0.15.39 三个已合并版本没有 tag。规则 4 只做 tag → CHANGELOG 的单向检查，「有版本、没 tag」任何规则都不拦，故不在本 PR 范围内。
- vault 0.6.20 的导出鉴权是「同源 `GET /export-token` 取令牌」的第二因子，未配置令牌时按设计放行。CHANGELOG 条目已按实际行为改写，不再宣称鉴权完备。

## 变更点

**变更 1（范围扩大，理由）**：原计划只修用户点名的 3 个包 + 6 个 tag。实测发现 `docs-contract` 的 deep-ptc README 版本断言与 `flow-state` 的 `.flow/392.json` 枚举越界同样是**全平台**红——只修前两项，CI 仍然红，用户目标（PR 不再恒红）不达成。两项改动都很小（README 版本字样 2 文件共 5 处；`392.json` 恢复为 `3f984a1` 记录的合并完成态，而不是只改一个枚举值），风险低于保留红。

**变更 2（实现口径，理由）**：`check-bundle-versions.mjs` 不去扩展规则，只把「取目录」与「拼 git 路径」两处换成跨平台写法：`ls -1` → `readdirSync`，`path.relative()` 结果按 `sep` 归一成 POSIX。Linux 行为不变（`sep` 为 `/` 时是恒等变换），Windows 上从崩溃 / 全量误报变成与 CI 一致。

**变更 3（连带第 4 个 bundle 升版，理由）**：`dsh-deep-ptc-mode` 的 `README.md` / `README.zh.md` 在 `files` 里（属发布物），改它的版本字样就触发规则 3，故包版本一并从 1.19.29 推进到 1.19.30，并补该版本的 CHANGELOG 条目。原文只写 9 条条目，实际 10 条。

## TDD 计划（红 → 绿，全部用既有契约测试）

| ticket | 红 | 绿 |
|---|---|---|
| 1. 脚本可移植性 | `check-bundle-versions-rule3.test.mjs` 6 条 `spawnSync ls ENOENT`（已实测红，基线日志 `.tmp/repotest-baseline.log`） | 同文件 10 条全绿 |
| 2. 升版 + CHANGELOG | `check-bundle-versions` 9 条 + `docs-contract` 2 条（条目缺失 / 计数不符） | 两者退出 0 |
| 3. README 版本 + 枚举 | `docs-contract`「deep-ptc READMEs state the version」+ `flow-state`「stays inside the published enums」 | 两条转绿 |

反向验证（两条独立的因，分开验）：

- 去掉 `rel` 的 POSIX 归一 → 基线解析全失败，`check-bundle-versions-rule3.test.mjs` **3 条红**（实测：`a test-only change without a bump passes`、`bumping without tagging passes with a note`、`a mis-tagged release is not used as the baseline`）；恢复后 10/10 绿。
- 把 `readdirSync` 换回 `ls -1` → 同文件 **6 条红**（基线日志 `.tmp/repotest-baseline.log` 已记录 `spawnSync ls ENOENT`）。

这两条守卫本身是**平台受限**的：Linux 上存在 `ls`，且 `sep === '/'` 使归一成为恒等变换——它们在 CI 上永远不会咬人，只能靠 Windows 本地手动跑。不要把它当成 CI 守护。
