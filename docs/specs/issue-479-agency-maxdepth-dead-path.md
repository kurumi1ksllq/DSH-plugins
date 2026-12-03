# issue-479 · agency maxDepth 默认配置下原生 Agent Team 模式死路径（P1）

> 分级 standard。全 bundle 审查发现：默认 maxDepth=3 使原生 Agent Team 模式永不触发，提示词宣传的「原生队友」路径在默认配置下失效。

## 缺陷

**D1（重要）** `dsh-agency-agents-fork/src/team-engine.ts:140-142` 的 `detectTeamEngine` 在 maxDepth 非 undefined 时恒返回 `mode:'subagent'`。而 `cordis.patch.yml:11` 默认 `maxDepth: 3`（非 undefined），因此原生 Agent Team 模式在默认配置下**永不触发**。

后果：提示词宣传的「原生队友」路径在默认配置下是死路径，用户按提示词预期使用原生队友模式时实际走的是 subagent 模式，行为与预期不符。

证据：`src/team-engine.ts:140-142`；`cordis.patch.yml:11`；`src/index.ts` 提示词中「原生队友」相关表述。

## 修法

- 修正 `detectTeamEngine` 的判定逻辑，使原生 Agent Team 模式在合适条件下可触发（如 maxDepth 满足某阈值时允许 team 模式）。
- 或移除提示词中「原生队友」的宣称，与实际可触发的模式一致。
- 明确 maxDepth 与 team 模式的触发关系，避免默认配置下死路径。

## 验收

| # | 验收 | 结果 |
| --- | --- | --- |
| F1 | 默认 maxDepth=3 下，team 模式的触发条件明确且可验证 | 待做 |
| F2 | 提示词宣称与实际可触发模式一致 | 待做 |
| F3 | 既有 subagent 下派链路不回归 | 待做 |

## 裁剪

无裁剪。

## 边界

- 只改 `detectTeamEngine` 判定与提示词表述，不改 maxDepth 下派能力本身。
- 不改 subagent/fork 的下派链路。
