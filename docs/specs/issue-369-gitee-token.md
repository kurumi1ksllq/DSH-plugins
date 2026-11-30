# spec: gitee 仓库探测带上 token(#369)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

仓库探测(`learnDefaultBranch` 的 repo API 一跳)使用与其它读取**同一个 token**:
gitee 用 `?access_token=`,github 仍用 Authorization 头。让「双 404 + 仓库读得到」成立为
「还没发布」，首次发布不被误判为「凭据为空或已过期」。

## 2. 方案

`packages/dsh-inventory/lib/sync-remote.js` `fetchManifestText`:探测 URL =
`profile.repoApiUrl(o, r)` + (`profile.tokenInQuery && token` 时拼 `?access_token=…`)。

## 3. 边界

- 不改 raw/contents 的鉴权(gitee 的 query token 本就由 `apiUrlWithAuth` 提供)、
  clone 路径、`repoAccess` 判定逻辑与超时。
- github 的探测 URL 保持不变(不加 query)。

## 4. 验收

1. gitee 私有库:探测 URL 含 `access_token=<token>`(红:旧实现不带，私有库 404 → denied → 误报过期)。
2. github:探测 URL 不含 `access_token`。
3. 包内测试除与 main 基线相同的环境性失败外全绿。
