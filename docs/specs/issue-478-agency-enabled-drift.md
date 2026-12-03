# issue-478 · agency 启用行为与提示词漂移（P1）

> 分级 standard。全 bundle 审查发现：agency 的启用逻辑与系统提示词文本自相矛盾，模型会被误导。

## 缺陷

**D1（重要）** `dsh-agency-agents-fork/src/index.ts:672-674` 逻辑：`enabled` 配置默认 `[]`（空列表）视为「全部启用」（注释明确「空列表视为全部启用，否则 331 位专家要在设置页逐个勾选」）。但 `src/index.ts:1587` 的 `agency:experts` 提示词段写「ALL are disabled by default, and the user enables some in the Agency settings tab」。

后果：模型读到提示词后以为专家默认全部禁用、需用户在设置页逐个启用，实际默认全部启用。模型行为与实际状态背离。

**D2（低）** Remote `getEnabled`（`lib/remote.js:444-453`）与 `getCatalog().enabled` 对「启用」定义不一致，跨接口语义漂移。

证据：`src/index.ts:672-676,1587`；`lib/remote.js:444-453`。已亲自复核确认。

## 修法

- 将 `src/index.ts:1587` 的提示词文本改为与实际启用逻辑一致：默认全部启用，用户可在设置页禁用个别专家。
- 统一 Remote `getEnabled` 与 `getCatalog().enabled` 的「启用」定义。

## 验收

| # | 验收 | 结果 |
| --- | --- | --- |
| F1 | 提示词文本与 enabled 默认逻辑一致（空列表=全部启用） | 待做 |
| F2 | Remote getEnabled 与 getCatalog().enabled 定义统一 | 待做 |
| F3 | 既有测试不回归 | 待做 |

## 裁剪

无裁剪。

## 边界

- 只改提示词文本与 Remote 启用定义，不改启用逻辑本身。
- 不改 331 名册数据。
