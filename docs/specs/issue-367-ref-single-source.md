# spec: 发布写入用与读取同一个 ref(#367)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

仓库地址带 `/tree/<分支>/` 后缀时(读取报错提示里推荐的做法),发布写入也落在**同一个分支**:
清单 `ref` 与 `publishManifest` 的 `ref` 都取 `transport.parsed.ref ?? state.ref`;http 模式仍用 `state.ref`。

## 2. 方案

`packages/dsh-inventory/lib/sync-service.js` `syncPublish`:计算 `effectiveRef`,
用于 `buildManifest({ref})` 与 `publishManifest({ref})`(path 已是同一写法 `parsed.path ?? state.path`)。

## 3. 边界

- 只改发布路径的 ref 来源;不改读取(`sync-remote` 的 `parsed.ref ?? ref` 本就正确)、http 发布、条件写与验证。
- 不改预览(`syncPreview` 由 #370 单独处理)。

## 4. 验收

1. `repo:'https://github.com/o/r/tree/dev'`、`ref:'main'` → PUT 体 `branch === 'dev'`,
   且 URL 不含 `ref=main`(红:写入 main)。
2. 普通 `repo:'o/r'` 的发布行为不变(既有用例)。
3. 包内测试除与 main 基线相同的环境性失败外全绿。
