# spec: 字符轨逐个候选校验(#341)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

字符轨与词轨一致：对频次降序的候选**逐个**校验（频次 ≥ NGram_MIN_COUNT、覆盖率双口径、
上下文稳定），第一个不合格的候选只跳过、不 return null——最高频的散布术语不再遮住
排在后面的真循环短语。

## 2. 方案

`packages/dsh-deep-ptc-mode/lib/governor-softcut.mjs`：

- 新增 `pickHighestNonStopwordGramExcept(gramCount, seen)`（原 `pickHighestNonStopwordGram` 删除）；
- 字符轨循环迭代（上限 `NGram_CHAR_CANDIDATE_LIMIT = 40`）；
- **密度闸（#341 review）**：迭代放宽后，"合法编号清单"（同一句话只有序号在变）会以
  `coverage≈0.13、上下文稳定=1.0` 通过全部旧门槛。真实循环是**背靠背**重复——span/occurrence
  ≈ gram 自身；清单/散布术语相距数倍于 gram。要求
  `charGramSpanLength(norm, gram) / count ≤ gram.length × NGram_DENSITY_MAX_PER_OCCURRENCE(4)`。

## 3. 边界

- 不改词轨、不改 MIN_COUNT/COVERAGE_RATIO/CONTEXT_MIN_RATIO 的 schema、不改锚点渲染。
- 判定语义：字符轨找到合格 gram 即返回；整窗没有任何合格 gram 时仍 `null`。

## 4. 验收

1. 散布高频术语 + 尾部密集真循环 → 命中且 maxGram 是循环短语（收紧后断言具体 gram）。
2. 纯密集循环 → 判定不变。
3. 只有散布术语 → 不把术语（或其前缀）选为切断短语（可反向验证：旧断言恒真，实测旧实现 maxGram 即 TERM 前缀）。
4. **编号清单（70 步"检查磁盘空间是否足够…"）→ null**（新增防线；迭代放宽后此前必命中）。
5. 包内测试与 main 基线一致。
