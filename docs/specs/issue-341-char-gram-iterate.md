# spec: 字符轨逐个候选校验(#341)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

字符轨与词轨一致：对频次降序的候选**逐个**校验（频次 ≥ NGram_MIN_COUNT、覆盖率双口径、
上下文稳定），第一个不合格的候选只跳过、不 return null——最高频的散布术语不再遮住
排在后面的真循环短语。

## 2. 方案

`packages/dsh-deep-ptc-mode/lib/governor-softcut.mjs`：

- 新增 `pickHighestNonStopwordGramExcept(gramCount, seen)`：排除已拒绝的 gram 后取最高频；
- 字符轨循环迭代（上限 `NGram_CHAR_CANDIDATE_LIMIT = 40`，因为被拒术语的子串会吃预算）。

## 3. 边界

- 不改词轨、不改阈值（MIN_COUNT/COVERAGE/CONTEXT）、不改锚点渲染与截断行为。
- 判定语义：字符轨找到合格 gram 即返回；整窗没有任何合格 gram 时仍 `null`。

## 4. 验收

1. 散布高频术语 + 尾部密集真循环 → 产出判定（红：旧实现第一个候选失败即 null，整窗失效）。
2. 纯密集循环 → 判定不变。
3. 只有散布术语（无密集循环）→ 不得把散布术语本身选为切断短语。
