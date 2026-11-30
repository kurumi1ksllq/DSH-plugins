# spec: git 兜底读取用地址里的 ref 与 path(#368)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`fetchManifestText` 的三条传输（raw / contents API / git clone 兜底）解析同一个
(ref, path):优先取仓库地址里的 `/tree/<ref>/<path>`,地址没写时才用入参 `options.ref/path` 与默认值。

## 2. 方案

`packages/dsh-inventory/lib/sync-remote.js`:`fetchManifestText` 顶部
`ref = parsed?.ref ?? options.ref ?? 'main'`、`path = parsed?.path ?? options.path ?? DEFAULT_MANIFEST_PATH`,
clone 调用处沿用这两个变量。

## 3. 边界

- 不改 raw/API 的请求形态、`learnDefaultBranch` 的重试逻辑、路径越界(#286)检查。
- 不改入参优先级语义之外的行为：地址里有 ref 时优先于配置。

## 4. 验收

1. 地址 `parsed.ref='dev'`、`parsed.path='manifests/list.json'` + 入参 `ref:'main'` → clone 参数含 `dev`、
   读出地址指向的文件(红:旧实现克隆 main、读根目录文件)。
2. 地址不带后缀 → clone 仍用 `main` 与默认 path。
3. 包内测试除与 main 基线相同的环境性失败外全绿。
