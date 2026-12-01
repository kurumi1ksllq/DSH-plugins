# spec: 语义指纹桶键用全文指纹(#348)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`noteAssistantStep` 的语义桶键必须是**整段 reasoning 的指纹**（对规范化全文哈希），
而不是「首个 3 词 shingle」——后者让只共享固定开头（"i will now …"）的 6 步语义完全不同的推理
攒进同一桶，G1-B 软停一个持续推进的正常回合。

## 2. 方案

`packages/dsh-deep-ptc-mode/lib/governor-core.mjs`：未命中任何既有桶时
`bucketKey = "s:" + fp`（fp 是 `reasoningFingerprint(整段)`），首次仍把 shingle 集存入
`fingerprintShingles` 供后续 Jaccard 比对。

## 3. 边界

- 不改 Jaccard 阈值（0.8）、`g1bFingerprintSteps`（6）、阶段二回退（无可分句时用前缀指纹）、
  turn 边界清零与其它 G1 判据。

## 4. 验收

1. 6 条共享开头但语义不同的推理 → 不触发 G1-B（红：旧实现第 6 步命中）。
2. 6 条真正相同的推理 → 仍触发 G1-B。
3. 包内测试与 main 基线一致。
