# spec: CASCADING 只在前置连词紧邻 transition 时抑制切割(#345)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`wantsSoftCut` 的连词级联豁免（"…, and now i will…"）只在连词**直接引导**最后一次 transition 时生效；
尾窗里无关位置的英文连词不得压制末尾真正的中文转折。

## 2. 方案

`packages/dsh-deep-ptc-mode/lib/governor-softcut.mjs`：

- 记录 `transitionStart`（最后一次 transition 的起点）；
- 用 `CASCADING_LEAD_RE` 对 `tail[transitionStart-24, transitionStart)` 做**末尾锚定**匹配；
- 原 `CASCADING_PATTERNS` 保留为词表来源与导出（行为上的判别改由 LEAD_RE 承担）。

## 3. 边界

- 不改 `TRANSITION_PATTERNS`、`SOFT_CUT_MIN_FOLLOW_CHARS`、investigative 闸与 gap 闸。

## 4. 验收

1. 尾窗中段有 `, and now …`、末尾是中文「现在开始修改…」→ 仍切（红：旧实现整窗命中即放弃，不切）。
2. 连词紧邻 transition（`因此…，and now 开始修改…`）→ 不切。
3. 无连词的普通 transition → 切。
