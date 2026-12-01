# spec: 连写时长（`sleep 1h30m`）按连写求和(#365)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`sleepSeconds` 支持 GNU coreutils 的连写时长：`1h30m`、`1m30s`、`0h30m` 与空格式
`1h 30m` 语义相同，前台暂停守卫据此拒绝长等待（含 `bash -c`、`timeout`、`;` 串联等嵌套形式）。

## 2. 方案

`packages/dsh-deep-ptc-mode/lib/sleep-lint.mjs` `sleepSeconds`：单 token 匹配失败后，
用 `matchAll(/([0-9]*\.?[0-9]+)([smhd])/gu)` 解析连写并把各组求和——只有当各段拼起来正好等于原
token 时才计入（避免把 `1x` 之类误当暂停）。

## 3. 边界

- 不改毫秒参数（`-s/-m` 形式）、`infinity`、未知单位与包装器解析。
- 不改守卫阈值与拒绝文案。

## 4. 验收

1. `sleep 1h30m` → 5400，且与 `sleep 1h 30m` 相等（红：旧实现返回 0）。
2. `bash -c "sleep 1h30m"`、`timeout 7200 sleep 1h30m`、`echo start; sleep 1h30m` 均 5400。
3. 既有形式（`sleep 60`、`sleep 1m 30s`、`sleep infinity`、未知单位）不变。
4. 包内测试与 main 基线一致。
