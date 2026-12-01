# spec: 预设注册失败时回滚，并保留旧签名以触发重试(#363)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

- `presetLifecycle.refresh`：`register(新定义)` 抛错时，把**上一次成功注册的定义**重新注册回去，
  使 `deep-ptc` 不从名册消失；回滚本身失败才上报。
- `index.mjs` 的 `detect()`：刷新失败时**不推进** `previous` 签名，让 30 秒轮询 / `loader/volatile-update`
  在下一轮自动重试（原来失败后签名已变，永不重试）。

## 2. 方案

- `lib/lifecycle.mjs`：记住 `registered`（上次成功的定义）；`register` 失败 → 用旧定义回滚，再 rethrow。
- `lib/index.mjs`：`const ok = await refreshed().then(()=>true, ()=>false); if (ok) { previous = current; safeMode = false; }`。

## 3. 边界

- 不改串行化队列、`disposed` 语义、`onError` 通道；不改注册器实现或预设文档来源。
- 首次注册即失败时无可回滚对象（不伪造）。

## 4. 验收

1. 注册 v2 失败 → 调用序列 `v1, v2, v1`（红：旧实现无第三次调用，预设凭空消失）。
2. 正常换版 → `v1, v2`，旧定义被 release。
3. 首次注册失败 → 只有一次调用，不回滚。
