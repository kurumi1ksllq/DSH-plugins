# spec: 去掉发布时重复的 `repoUrl` 键(#367 review)

> 分级 **standard**(代码瑕疵清理,不改行为)。

## 1. 目标

`syncPublish` 调用 `buildManifest` 时对象字面量里 `repoUrl` 出现两次(后者覆盖前者)。
删除重复键,保留一个;行为不变。

## 2. 方案

`packages/dsh-inventory/lib/sync-service.js` 的 `buildManifest` 参数:删除末尾重复的 `repoUrl: state.repoUrl`。

## 3. 边界

- 只删一行;不动 `repo`/`ref`/`annotations`/`now` 与发布流程。

## 4. 验收

1. 发布用例(含 #367 的 ref 用例)保持绿。
2. 包内测试除与 main 基线相同的环境性失败外全绿。
