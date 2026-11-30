# spec: 面板「启用」能打开配置行里 `enabled:false` 的提供方(#333)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`providers.json` 里自带 `enabled:false` 的行(示例文件就有两行,README/HANDOVER 承诺可一键启用):
面板点「启用」后**真的**进入调度,快照显示已启用;再点「停用」恢复到关闭。
配置里的 `enabled:false` 仍是缺省状态,只有运行时覆盖能强制打开。

## 2. 方案

- `lib/runtime.mjs`:runtime 增加 `enabled` 覆盖表(强制开),`setEnabled(true)` 写它、`setEnabled(false)` 清它;
  `normalizeRuntime` 归一它;`applyRuntime` 过滤条件改为
  「未被 disabled 且(配置不是 false 或 被强制开)」。
- `lib/core.mjs` `loadConfig`:不再在加载时丢掉 `enabled:false` 的行(否则运行时无从覆盖);
  是否启用交给 `applyRuntime`。
- `index.js` 快照:`enabled` 计算加入强制开覆盖。

## 3. 边界

- 不改 `disabled` 的语义与既有 runtime 文件兼容性(缺 `enabled` 时按空表处理)。
- 不改适配器、冷却、余额与顺序逻辑。
- `probeAll` 仍按 `config.providers` 全量探测(显式探针,不是调度)。

## 4. 验收

1. 配置 `{id:'off-in-config', enabled:false}`:基线 `applyRuntime` 不含它;`setEnabled(...,true)` 后包含(红:旧实现仍排除)。
2. 再 `setEnabled(...,false)` 后又排除。
3. `loadConfig` 返回禁用行(红:旧实现过滤掉)。
4. 包内 websearch 测试全绿。
