# issue-316 — 并入 agency-agents-fork 作为第八个 bundle

grade: **standard**(新 bundle + 计数契约全量 + 脚本接线)

## 目标

把 /root/dsh-agency-agents-fork/main(933 文件/16MB,Apache-2.0)复制为 packages/dsh-agency-agents-fork,完成 verify/check-profile 接线与全部「七→八」文档计数,四件套全绿。方案已获用户确认(2026-11-29 会话)。

## 边界

- 不带 fork git 历史(复制文件);原 checkout /root/dsh-agency-agents-fork 保留不动。
- 不动 profile 接线(link 换路径是合并后的部署步骤)。
- 包名 @michengai/dsh-agency-agents-fork 不改(profile 正在用)。
- 上游 vitest/playwright 套件不接线(devDeps 裁剪 + 宿主 0.2.2-rc.5 vs 上游 devDeps 0.2.3-alpha 不匹配);以 node --test 冒烟替代。
- devDependencies 裁至空;dependencies 只留 zod。

## 验收

1. pnpm test 全绿;pnpm verify 输出 workspace ok: 8 bundles。
2. docs-contract 计数断言(CN_DIGITS 按 packages/ 实况)自动过;README 表格覆盖 8 个包。
3. packages/dsh-agency-agents-fork 的冒烟测试可反向验证(改坏实现会红)。
4. pnpm-lock.yaml 含新 importer 且 CI 的 lockfile 守卫不红。

## 裁剪

- 双轴 review 保留。
- 版本纪律:新包无 tag → check-bundle-versions 走「no release tag yet」note 分支,不拦;CHANGELOG Unreleased 仍按契约写 1.4.1 条目。

## 变更

### 变更 1(实现中):fork 内 docs/ 与配置文件的取舍

**变更点**:fork 自带的 `docs/`(交接/迭代记录)、`docs/specs/`(fork-flow 状态)与 `.npmrc`、`vitest.config.ts`、`playwright.config.ts` 不入仓;根 .gitignore 的 `providers.json` 恰好也排除 fork 的同名残留。
**理由**:fork 自己的 .gitignore 就声明「交接与迭代文档只留本机」;vitest/playwright 配置属于被裁剪的测试栈(无依赖可跑);.npmrc 为空文件。共 924 文件入仓 vs 复制 928,差 4 个 + 2 个显式排除(pnpm-workspace.yaml/pnpm-lock.yaml),全部有意。