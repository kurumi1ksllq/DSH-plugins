# issue-487 · inventory prompt-inject state 被覆盖致重复注入（P2）

> 分级 trivial。全 bundle 审查发现：inventory 的 prompt-inject 段文本被外部 state 文件覆盖，导致与 dsh-context 段重复注入。

## 缺陷

**D1（提示）** `~/.dsh/prompt-inject/state.json`（2026-12-01）把 `dsh-inventory` 的 prompt-inject 段文本覆盖为 `dsh-context` 的 `promptPrefix`，导致该段与 dsh-context 段重复注入、默认令牌 `DSH-INJECT-7F3A-2026` 不可见。

后果：系统提示词中 prompt-inject 段与 dsh-context 段内容重复，增加提示词冗余；默认注入令牌不可见，影响 prompt-inject 的默认行为。

证据：`~/.dsh/prompt-inject/state.json`（覆盖内容）；`dsh-inventory/lib-prompt-inject.js`（DEFAULT_TEXT 与 state 读取逻辑）；实测系统提示词中两段重复。

## 修法

- 删除或修正 `~/.dsh/prompt-inject/state.json`，使其回落 `DEFAULT_TEXT`。
- 或在 prompt-inject 的 state 读取逻辑中增加与 dsh-context 的去重/冲突检测。

## 验收

| # | 验收 | 结果 |
| --- | --- | --- |
| F1 | 修正后系统提示词中 prompt-inject 段与 dsh-context 段不重复 | 待做 |
| F2 | 默认令牌 `DSH-INJECT-7F3A-2026` 可见 | 待做 |

## 裁剪

无裁剪。

## 边界

- 只处理 state 文件与去重逻辑，不改 prompt-inject 的核心注入机制。
- `~/.dsh/` 下的 state 文件属用户配置，修改前说明。
