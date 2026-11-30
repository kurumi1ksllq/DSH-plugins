# spec: `syncConfigure` 等待写盘并回报真实状态(#376)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

- `syncConfigure(patch)` 返回**落盘之后**的状态(`Promise<publicState>`),不再把 Promise 当状态对象。
- 写盘失败由调用方看见:`syncConfigure` reject,`POST /sync/config` 回 500 `{ok:false}`。

## 2. 方案

`packages/dsh-inventory`:

- `lib/sync-service.js`:`syncConfigure` 改 `async`,末行 `return publicState(await writeState(next))`。
- `lib/sync-state.js`:`writeState` 的 docstring 改成「Returns a Promise of the merged state」,不再装同步。
- `index.js` `handleSyncConfig`:`await syncConfigure(patch)`;异常映射为 500。

## 3. 边界

- 不改 `writeState` 的合并/序列化队列语义、不改原子写与 0600。
- 不改 GET 分支与其它同步路由。
- 不新增依赖。

## 4. 验收

1. `DSH_HOME` 指向可用目录时,`await syncConfigure({repo:'owner/repo', token:'tkn-…'})` 的
   `hasToken === true`、`repo` 原样返回(红:旧实现 `hasToken:false`、字段全丢)。
2. `DSH_HOME` 指向普通文件时 `syncConfigure` reject(红:旧实现静默 resolve)。
3. 路由层 `handleSyncConfig` 把该异常映射为 500 `{ok:false}`——该函数是 `index.js` 内部函数、未导出,
   直接测它需要改动导出面,故本分支只由代码与注释保证(记为未覆盖),`syncConfigure` 的 reject 是
   路由 catch 的唯一触发源。
3. 既有路由/同步测试全绿(除 main 基线 11 条 Windows 既存失败)。
