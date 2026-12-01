# spec: 明示自动续跑设置当前内核不支持(#355)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`g1MaxAutoResume` / `g1AutoResumeSwitchAction` 在当前内核无消费方，面板不得再呈现为可用的自动续跑开关。
保留 schema、默认值与 `autoResume` 载荷以兼容既有持久化设置和公开接口，但 label/hint 双语明确“不支持、不生效”。

## 2. 方案

只改 `lib/governor-core.mjs` 两个 key 的 label/hint 文案；既有 `notifyChannels (deprecated)` 同理先例。

## 3. 边界

- 不删 schema/default/ENV/设置路由/载荷（删除会破坏 settings snapshots 与 payload 契约）。
- 不改控件禁用能力与 UI 结构；本条是诚实披露，不冒充行为修复。

## 4. 验收

1. 两 key 的 zh label 含“当前内核不支持”、en 含 “not supported by this kernel”。
2. hint zh 含“不生效”、en 含 “no effect”。
3. 两 key 仍在 schema，默认仍为 3 / true（防误删契约）。
4. 改回承诺生效的旧文案即红。
