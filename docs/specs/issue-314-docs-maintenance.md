# issue-314 — docs: 文档/README 维护 + CHANGELOG 归档 + .flow 卡片清理

grade: **standard**(动 docs 契约测试,跨多文件)

## 目标

文档体检(2026-11-29)后修正契约未覆盖的过时点;CHANGELOG Unreleased 整体归档;清理任务板僵尸卡片。契约覆盖内的事实(docs-contract 32/32 绿)不动。

## 边界

- 只改:根 README.md、AGENTS.md、CHANGELOG.md、docs/prompt-injection-inventory.md、docs/update-checkout.md、docs/update-scheme.md、docs/specs/.flow/*.json(16 张卡)、test/docs-contract.test.mjs(归档配套)。
- 不动:任何 packages/ 下文件(版本纪律:纯仓库级文档不升包版本)、CI workflow、流程契约文本。

## 验收

1. pnpm test 全绿(含改后的 docs-contract)。
2. pnpm verify 全绿(check-bundle-versions 不拦:无包文件改动)。
3. 新校准块通过现有契约(日期真实、sha 为 HEAD 祖先)。
4. 16 张 .flow 卡片 stage=done 且 merge.authorized=true,各卡补 PR 号留证。
5. CHANGELOG Unreleased 段归零(仅保留说明行),History 段顶部接 114 条;单一 Unreleased、无重复 ### 标题两条契约继续成立。

## 裁剪

- 双轴 review 保留(动了契约测试,standard 不裁)。
- TDD:tickets 红绿循环见 .flow;CHANGELOG 归档的红测试 = 「Unreleased 必须归零/≤说明行」先红后绿。
- 破坏性操作:无(.flow 卡片只改 stage 字段,不删文件)。

## 变更

### 变更 1(#314 实现中):.flow 卡片清理的证据口径

**变更点**:原计划「各卡补 PR 号留证」改为「PR 号映射写进本 spec,不改 .flow 文件 schema」。
**理由**:`normalizeFlowState`(`packages/dev-flow/lib-git-status/flow-state.js`)只认文档化的字段,新增 `pr` 字段会被静默丢弃,等于假留证;而改 schema 要动包代码 + 升版,与「只维护文档」的边界冲突。状态文件只改 stage/merge/review/ci/tickets 这几个既有字段。

### 变更 2(#314 实现中):校准块的计数口径

**变更点**:校准块不写裸数字(`6 条 link`),改枚举包名 + 「以 `profile ok` 行为准」。
**理由**:`test/docs-contract.test.mjs` 要求 update 文档里的裸计数等于 `packages/` 数量(7);而本机 profile 实测只加载 6 个(缺 `dsh-task-dispatcher`)。写裸数字要么撒谎要么改契约,枚举包名两者都不牺牲,且事实更清楚。

## .flow 卡片 → 合并 PR 对照

全部经 `gh pr view --json body` 的 `Closes #n` 与 `gh issue list --state all` 双重核对。

| 卡片 | 合并 PR |
|---|---|
| #145 | #193 |
| #157 | #166 |
| #177 | #190 |
| #178 | #191 |
| #182 | #189 |
| #185 | #192 |
| #201 | #202 |
| #207 | #208 |
| #210 | #212 |
| #211 | #213 |
| #214 | #215 |
| #216 | #217 |
| #220 | #224 |
| #221 | #222 |
| #222 | #222 |
| #226 | #229 |

`#222` 与 `#226` 两张卡对应的编号本身是已 MERGED 的 PR(`gh issue view` 报 MERGED),不是 issue。