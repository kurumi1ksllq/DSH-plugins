# spec: 所有注入模型的通知文案跟随 copyLocale(#358)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

默认 `zh` 下结论锚点不再写死英文；切到 `en` 后 G1 软停通知、硬拦 `reason` 与收尾要求都使用英文，
不得反向要求「用中文总结」。结论锚点、规则说明、前缀和收尾指令均随运行期 `copyLocale` 变化。

## 2. 方案

- `lib/governor-copy.mjs`：新增 `anchorSoftCut` / `anchorSettled` 两个 zh/en 位点；英文
  `softStopTail` 改为 “in the language of this conversation”。
- `lib/governor-anchor.mjs`：`renderAnchor(points, softCut, locale)` 从字典取标题，默认 zh。
- `lib/governor-apply.mjs`：软停 notice 与硬拦 reason 的规则说明按 locale 生成中英文；
  结论锚点调用传入当前 locale。

## 3. 边界

- 不改 G1/G2 判据、阈值、冻结码、autoResume 载荷；不改设置 schema 或既有其它文案位点。
- `ruleText` 留在调用点，不新增配置或依赖。

## 4. 验收

1. `renderAnchor` 在 zh/en 下分别产出中文/英文标题，默认 zh（旧实现下英文参数被忽略 → 红）。
2. 英文模式下 G1 首次命中为软停，通知含英文收尾指令，不含中文规则说明；再次命中为硬拦，
   reason 同样英文。
3. 中文模式保持现有收尾行为。
4. 包内测试与 main 基线一致；版本、README、CHANGELOG 齐全。
