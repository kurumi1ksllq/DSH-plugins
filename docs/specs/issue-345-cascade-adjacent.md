# spec: CASCADING 只在前置连词紧邻 transition 时抑制切割(#345)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`wantsSoftCut` 的连词级联豁免（"…, and now i will…"）只在连词**直接引导**最后一次 transition 时生效；
尾窗里无关位置的英文连词不得压制末尾真正的中文转折。

## 2. 方案

`packages/dsh-deep-ptc-mode/lib/governor-softcut.mjs`：

- 记录 `transitionStart`（最后一次 transition 的起点）；
- 用 `CASCADING_LEAD_RE` 对 `tail[transitionStart-24, transitionStart)` 做**末尾锚定**匹配；
- 原 `CASCADING_PATTERNS` 在邻近性判别接管后**零调用者**，连同导出一起删除
  （已核对：`package.json` 的 `exports` 无该子路径、`lib/governor.js` 不转出、仓库内无其它消费方——
  不构成对外契约破坏）。

## 3. 边界

- 不改 `TRANSITION_PATTERNS`、`SOFT_CUT_MIN_FOLLOW_CHARS`、investigative 闸与 gap 闸。

## 4. 验收

1. 尾窗中段有 `, and now …`、末尾是中文「现在开始修改…」→ 仍切（红：旧实现整窗命中即放弃，不切）。
2. 连词紧邻 transition（`因此…，and now 开始修改…`）→ 不切。
3. 无连词的普通 transition → 切。
4. 英文侧三种级联形态（`so next let's…`、`and now i will…`、`but then i will…`、`so let me…`）仍不切
   （review F2：英文 transition 模式把 `next/let me` 吃进自身匹配，锚点必须跳过前导分隔符，否则豁免永不生效）。
5. 顿号分隔（`…、and now。现在开始…`）与逗号同效（review F4）。
