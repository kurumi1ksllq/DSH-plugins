# issue-481 · websearch-failover tool-web 禁用疑点（P1）

> 分级 standard。全 bundle 审查发现：tool-web 行被 web-app 禁用且 websearch-failover 未重启用，模型侧搜索工具承载行存疑。

## 缺陷

**D1（重要）** `tool-web` 行被 `dsh-web-app/cordis.patch.yml:610-611` 置 `disabled:true`，而 `dsh-websearch-failover` 覆盖的是 `web` 行（`searchProvider: websearch-failover`），未重启用 `tool-web`。

后果：websearch-failover 接管了 `web` 行的 searchProvider，但模型侧实际调用的搜索工具可能承载于 `tool-web` 行。若 `tool-web` 被禁用，模型侧搜索工具是否仍可用未坐实，存在潜在缺口——web_search 的 provider 路由与模型可调用的搜索工具可能不在同一行，导致配置生效但工具不可调。

证据：`dsh-web-app/cordis.patch.yml:610-611`；`dsh-websearch-failover/cordis.patch.yml:22-26`（覆盖 web 行）；`plugin_manager list_bundles`（websearch-failover overrides=["web"]）。

## 修法

- 核实 `tool-web` 行与 `web` 行在 web_search 调用链中的关系：模型调用的搜索工具实际承载于哪一行。
- 若搜索工具承载于 `tool-web`，需在 websearch-failover 的覆盖中重启用 `tool-web`，或调整覆盖策略使搜索工具可用。
- 若搜索工具承载于 `web` 行本身，则确认当前配置无缺口，关闭本 issue。

## 验收

| # | 验收 | 结果 |
| --- | --- | --- |
| F1 | 明确模型侧 web_search 工具的实际承载行 | 待做 |
| F2 | 若承载于 tool-web，重启用后模型可正常调用搜索工具 | 待做 |
| F3 | 真实网络下 web_search 端到端调用验证 | 待做 |

## 裁剪

无裁剪。

## 边界

- 只核实与调整 websearch-failover / tool-web 的行覆盖，不改搜索 provider 实现。
- 不改宿主 base 的 web 行定义。
