# spec: 状态写入的临时文件按次唯一(#332)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`writeState` 每次落盘使用**唯一**的暂存文件名:

- 两个进程写同一份 state 时不再共用 `${statePath}.tmp`(互踩会写坏/丢失冷却记录);
- 该路径上残留的旧对象(崩溃复制留下的文件、目录)不再让后续每次写入静默失败。

## 2. 方案

`packages/dsh-websearch-failover/lib/core.mjs`:

- 新增导出 `stateTempName(statePath)` → `${statePath}.${process.pid}.${randomUUID()}.tmp`
  (同目录:rename 只在同一文件系统内原子)。
- `writeState` 改用该函数;仍保留「best-effort,写失败不影响搜索」的语义。

## 3. 边界

- 不改 state 文件格式、合并写(`writeStateChanges`)的 read-merge-write 语义与互斥。
- 不改 `runtime.json` 的写入。注意(review 提示):runtime 的临时名只是 `${runtimePath}.${pid}.tmp`，同一进程
  并发写仍共用一个暂存名——与 state 侧同一类风险，本次按 issue 口径只修 state；后续可按同法补 uuid 与失败清理。
- 清理策略:成功时 rename 后暂存文件即消失;失败路径显式 `unlinkSync` 暂存文件(review 指出唯一名会让
  失败一次留一个孤儿,旧实现的固定名最多留一个且会被下次覆盖——必须显式清理才不劣化)。

## 4. 验收

1. 在 `${statePath}.tmp` 处放一个目录,`writeStateChanges` 仍能把变更落到 state.json。
2. `stateTempName()` 连续两次结果不同、同目录、带 pid、后缀 `.tmp`。
3. 正常写入后目录里没有残留 `*.tmp`。
4. 包内 `node --test test/mock-failover.mjs test/*.test.mjs test/test-*.mjs` 全绿。
