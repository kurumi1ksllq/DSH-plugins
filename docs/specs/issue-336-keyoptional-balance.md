# spec: `keyOptional` 提供方仍可探测余额(#336)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

空 key 且 `keyOptional: true` 的提供方(无密钥的本地实例)照常请求自己的余额接口,
面板不再显示「未配置密钥」;没有 keyOptional 的提供方仍按 `key-missing` 处理。

## 2. 方案

`packages/dsh-websearch-failover/lib/balance.mjs`:`probeBalance` 的 key 检查改为
`key.length === 0 && provider?.keyOptional !== true` 才返回 `key-missing`。

## 3. 边界

- 不改模板替换(`${key}` 填空串)、余额解析、冷却与搜索路径。
- 不改 `resolveKey` 对 keyOptional 的处理(它本就返回空串)。

## 4. 验收

1. `keyOptional: true` + 空 key + 自定义 balance 接口 → 请求确实发出,状态/详情都不是 `key-missing`
   (红:旧实现直接返回 key-missing,一次请求都没有)。
2. `keyOptional: false` + 空 key → 仍是 `key-missing` 且不请求。
3. 包内 websearch 测试全绿。
