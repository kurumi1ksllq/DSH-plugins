# spec: 钩子里的 next() 只调一次(#353)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`tools/pre-execute` 与 `agent/pre-step` 两个 waterfall 钩子里，`next()` 最多调用一次：
body 抛错时 catch 不得再调一次，否则 cordis 抛 `next() called multiple times`，
把原始错误替换成与该错误无关的文案（pre-execute → 整批工具失败，pre-step → 整回合 error）。
fail-open 必须真的放行。

## 2. 方案

`packages/dsh-deep-ptc-mode/lib/governor-apply.mjs`：新增 `memoizeNext(next)`，两个钩子在入口
包一次；所有 `next()` 调用改用它；catch 里 `return nextOnce().catch(() => undefined)`
（已转发过就吞掉，未转发过才真正转发）。

## 3. 边界

- 不改钩子的判定逻辑、返回载荷、日志；不改 `tools/post-execute`（本就是正确写法）。
- 不改 cordis 语义，只保证每个 listener 一次调用。

## 4. 验收

1. `next()` 成功后读取其返回值抛错（真实形态）→ 钩子不抛、`next` 只被调一次（红：旧实现第二次调用被 cordis 拒绝）。
2. pre-step 同形状 → 回归护栏（该分支只在软停路径触发，本用例在旧实现下亦绿，已注明）。
