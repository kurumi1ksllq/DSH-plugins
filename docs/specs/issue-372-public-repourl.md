# spec: `publicState` 导出 `repoUrl`(#372)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

面板可见状态(`publicState`)包含 `repoUrl`,使「插件仓库地址」能显示、能原样保存;
保存其它字段时不会把已存地址写成空串(清空的机制是:字段缺失→面板显示空串→下一次保存把空串回传)。
`token` 仍是唯一不导出的秘密。

## 2. 方案

`packages/dsh-inventory/lib/sync-state.js` 的 `publicState()` 增加 `repoUrl: state.repoUrl ?? ''`
(与 `STATE_DEFAULTS.repoUrl` 的缺省一致)。

## 3. 边界

- 只加一个字段;不改 `STATE_DEFAULTS`、`readState` 归一、`writeState` 合并语义与 token 隐藏。
- 不改面板与发布链路(`syncPreview`/`syncPublish` 已读取 `state.repoUrl`)。

## 4. 验收

1. 写入 `repoUrl` 后 `publicState(readState()).repoUrl` 原样返回(红:旧实现 `undefined`)。
2. 保存 `ref` 时把面板显示值原样回传,地址不丢。
3. `publicState` 仍不含 `token`,`hasToken` 语义不变。
4. 包内测试除 main 基线 与 main 基线逐条相同的环境性失败（不新增失败）外全绿。
