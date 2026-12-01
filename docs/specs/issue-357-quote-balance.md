# spec: 失衡引号不再无限屏蔽其后句末标点(#357)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`maskQuotedSentenceStops` 只在「确实存在配对闭引号」时才把开引号入栈：
- CJK/成对引号（`“ ‘ 「 『`）没有后续闭引号（流式未吐、或漏写）→ 当普通字符，不屏蔽后续停顿；
- 引号内的尾随撇号（`files'`）不再被当成新开引号，真正的闭引号仍能正确弹出。

## 2. 方案

`packages/dsh-deep-ptc-mode/lib/governor-anchor.mjs`：

- 开引号分支：`text.indexOf(close, i + 1) !== -1` 才 push；
- 撇号判定：`isWordApostrophe || isTrailingApostrophe`（去掉「栈空才认尾随撇号」的限制）。

## 3. 边界

- 不改 ASCII `"` / `'` 的 `hasLaterPartner` 口径、不改 `splitSentences`/`extractConclusions`/锚点渲染。

## 变更点（review 跟进）

初版只用「后面存在闭引号」判断是否入栈，两个开引号共用一个闭引号、或嵌套顺序错乱时仍会无限屏蔽。
改为**先做一次配对校验**（按出现顺序压栈/弹栈，出现匹配不上的闭引号或栈未清空即判失衡）：
失衡则整段不屏蔽、原样返回（安全方向：宁可少屏蔽，也不让结论锚点静默失效）。
边界因此扩展为四态：未闭合 / 成对 / 撇号 / 多开共用一闭与嵌套错乱。

## 4. 验收

1. 未闭合的 `“` 之后 `。` 仍能断句、`hasExplicitConclusion` 仍能命中（红：旧实现整段并成一句、锚点静默失效）。
2. 成对引号内的 `。` 仍被屏蔽（不误断）。
3. 引号内 `files'` 不影响闭引号配对。
