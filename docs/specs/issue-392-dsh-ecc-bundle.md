# issue-392:把 dsh-ecc 登记为 DSH-plugins 第九个 bundle

## 目标

把已 fork 的 `gongyijie85/dsh-ecc`（fork 至 `kurumi1ksllq/dsh-ecc`）作为 DSH-plugins
仓库的第九个独立 bundle 落地，使其与现有八个 bundle 一样可被 DSH profile `link:` 安装、
被 `pnpm verify` / `pnpm test` 覆盖、在根 README 与 CHANGELOG 中登记。

## 背景

- `dsh-ecc` 是一个 DSH 技能提供 bundle（`dsh-ecc-skills` v0.6.3，MIT），把 274 个
  ECC（affaan-m/ECC，227k-star operator system）单文件技能移植为 DSH skill provider，
  挂到宿主 `ctx.skills` registry 的 HOST 层，每个 agent preset 的 scope chain 都会合并这些技能。
- fork 已完成：`https://github.com/kurumi1ksllq/dsh-ecc`。
- 仓库现有八个 bundle，登记位置有四处：`scripts/verify-packages.mjs` 的 `EXPECTED`、
  `scripts/check-profile.mjs` 的 `SHIPPED`、根 `README.md` 的 bundle 表与安装示例、
  根 `CHANGELOG.md` 的 Unreleased 段。

## 边界

- 只落地 bundle 本身，不改 dsh-ecc 的上游代码逻辑（`lib/index.js`、`skills/` 原样带入）。
  `dsh.plugin.json` 的 `engines.dsh` 由上游 `>=0.1.0-rc.6 <0.3.0` 对齐为 `^0.2.0`（满足仓库
  版本纪律 P1-9，见 §变更）；`id` 由上游 `gongyijie85/dsh-ecc` 改为 fork 后的
  `kurumi1ksllq/dsh-ecc`（指向实际发布源）。
- 不做 dsh-ecc 与其它 bundle 的功能整合，不新增跨 bundle 依赖。
- 不改根 `package.json` 的 `dsh.bundle` 声明（否则会变成第十个 bundle）；`description` 的
  bundle 计数同步（eight → nine）属仓库 `test/docs-contract.test.mjs` 强制要求，见 §变更。
- 不改各包的包名、行 id、`cordis.patch.yml` 里的 `- id:`（DSH 靠这些识别插件）。

## 验收标准

1. `packages/dsh-ecc/` 存在，`package.json` 声明 `dsh.bundle.patch` 且指向存在的
   `cordis.patch.yml`，`main` 指向存在的 `lib/index.js`。
2. `packages/dsh-ecc/package.json` 有 `test` script（满足 check-bundle-versions 的 P1-8），
   且 `engines.dsh` 声明 DSH 运行时范围（P1-9）。
3. `scripts/verify-packages.mjs` 的 `EXPECTED` 与 `scripts/check-profile.mjs` 的 `SHIPPED`
   都登记了 `dsh-ecc`。
4. 根 `README.md` 的 bundle 表、安装示例、bundle 计数更新为九个。
5. 根 `CHANGELOG.md` 的 Unreleased 段新增 dsh-ecc 条目。
6. `pnpm verify` 全绿；`pnpm test` 全绿（含新增的 dsh-ecc 测试）。
7. 分支、PR、CI、双轴 review 按 dev-flow 推进，合并前向用户确认。

## 裁剪

无。standard 档，走完整 issue → 分支 → TDD → PR → CI → 双轴 review → merge。

## 变更

1. **`dsh.plugin.json` 的 `engines.dsh` 由 `>=0.1.0-rc.6 <0.3.0` 改为 `^0.2.0`**。
   理由：仓库 `scripts/check-bundle-versions.mjs` 的 P1-9 要求每个 bundle 的 `engines.dsh`
   必须容纳 `^0.2.0`（`satisfiesRuntime` 校验），上游范围不满足，无法过 `pnpm verify`。
   同时清理 `dshReleases` 中 0.1.x 的 `compatible` 死值（engines 阶段已拒绝 0.1.x）。
   dsh-ecc 的 README/CHANGELOG 兼容范围表述同步更新为 `^0.2.0`。

2. **根 `package.json` 的 `description` 由 "eight" 改为 "nine"**。
   理由：仓库 `test/docs-contract.test.mjs` 的「the root package.json description states the
   bundle count actually present」契约强制要求 description 计数与 `packages/` 实况一致；
   新增 dsh-ecc 后 bundle 数为九，不改则 CI 红。未触碰 `dsh.bundle` 声明。

3. **`packages/dsh-ecc/` 的 README 徽章与 GitHub 安装命令由上游 `gongyijie85/dsh-ecc`
   改为 fork 后的 `kurumi1ksllq/dsh-ecc`**。
   理由：本 bundle 的发布源是 fork，安装命令与徽章应指向实际可得的仓库，避免用户装到上游
   而非本 fork。

4. **`packages/dsh-ecc/package.json` 的 `files` 补 `scripts`**。
   理由：包 `private: false`、走 npm 发布路径，`files` 未含 `scripts/` 则发布后
   `npm test` / `npm run verify` 找不到脚本而失败。

5. **`scripts/verify-provider.mjs` 增 `dsh.plugin.json` skills 清单交叉校验**。
   理由：原测试只校验版本号与发现集，未交叉校验 `contributes.skills` 注册清单，
   skills/ 与 manifest 漂移检测不到。补断言后可反向验证。
