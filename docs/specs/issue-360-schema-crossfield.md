# spec: 周期探针长度不得超过重复窗口的一半(#360)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`repeatProbeChars` 与 `repeatWindowChars` 各自在 schema 范围内，但组合成
`window < 2 * probe` 时 `findRepeatingTail` 立即返回，字节级重复检测永久失效。
`applyRuntimeSettings` 必须在合并后夹住这个跨字段约束，而不是静默进入该状态。

## 2. 方案

`packages/dsh-deep-ptc-mode/lib/governor-settings.mjs` `applyRuntimeSettings`：逐键 clamp 之后
`merged.repeatProbeChars = min(merged.repeatProbeChars, max(16, floor(window / 2)))`。

## 3. 边界

- 不改各键自己的 min/max、不改检测器前置条件、不改其它跨字段关系。
- 窗口本身不做调整（用户选的值保留），只把探针压到窗口能支持的上限。

## 4. 验收

1. `{window:1000, probe:2000}` → `probe === 500`、`window === 1000`、且 `window >= 2*probe`
   （红：旧实现原样保存，检测器永不触发）。
2. 兼容组合（16000/2000）原样保留。
3. 包内测试与 main 基线一致。
