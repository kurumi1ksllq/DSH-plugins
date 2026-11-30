# spec: 预览清单复用 transport 解析(#370)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`syncPreview` 的 `repo` 字段与发布(`syncPublish`)同源:`resolveTransport(state)` 成功时取
http 的 URL 或 gitee/github 的 slug;配置无法解析时预览仍生成(保持旧的「无仓库预览」形态),
但额外带 `previewError` 让面板说明原因,而不是给一份空 repo 的清单。

## 2. 方案

`packages/dsh-inventory/lib/sync-service.js`:预览先 `resolveTransport(state)`,
`repo` 按与发布相同的表达式计算;`transport.error` 存在时附带 `previewError`(不改变 manifest/text 结构)。

## 3. 边界

- 不改 `buildManifest`/`prepareManifestText`/redaction、发布路径与条件。
- 不改变「没有配置仓库也能预览」的既有行为(既有用例仍绿)。

## 4. 验收

1. `mode:'gitee'` + `https://gitee.com/o/r` → `manifest.repo === 'o/r'`(红:空串)。
2. `mode:'http'` + URL → `manifest.repo` 就是该 URL。
3. 不可解析的 repo → 出现 `previewError`,`counts` 照常。
4. 包内测试除与 main 基线相同的环境性失败外全绿。
