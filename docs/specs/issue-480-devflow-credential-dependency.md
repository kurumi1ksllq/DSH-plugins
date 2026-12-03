# issue-480 · dev-flow 契约强耦合 credential 工具但未声明依赖（P1）

> 分级 standard。全 bundle 审查发现：dev-flow 的流程契约硬引用 credential 工具，但未声明对 credential-vault 的依赖，禁用 vault 后静默失效。

## 缺陷

**D1（重要）** `dev-flow/lib/contract.mjs:57` 与 `FLOW.md:64` 的流程契约硬引用 `credential` 工具与 `DSH_CRED_*` 变量，引导模型在流程中调用 credential 工具。但 dev-flow 未声明对 `dsh-credential-vault` 的依赖。

后果：若用户禁用或移除 dsh-credential-vault，dev-flow 契约仍指示模型调用不存在的 `credential` 工具，模型会尝试调用一个未注册的工具，静默失效或报错，流程契约的完整性被破坏。

证据：`dev-flow/lib/contract.mjs:57`；`dev-flow/FLOW.md:64`；`dev-flow/cordis.patch.yml`（无 credential-vault 依赖声明）。

## 修法

- 在 dev-flow 的契约文本中将 credential 引用降级为条件性（如「若 credential 工具可用，则…」），避免硬依赖。
- 或在 dev-flow 的 cordis.patch.yml / 文档中显式声明对 credential-vault 的可选依赖，并说明禁用后的行为。

## 验收

| # | 验收 | 结果 |
| --- | --- | --- |
| F1 | 禁用 credential-vault 后，dev-flow 契约不指示调用不存在的工具 | 待做 |
| F2 | credential-vault 可用时，契约的 credential 引用正常生效 | 待做 |
| F3 | 既有 dev-flow 契约测试不回归 | 待做 |

## 裁剪

无裁剪。

## 边界

- 只改 dev-flow 契约文本与依赖声明，不改 credential-vault。
- 不改 dev-flow 的核心流程链路。
