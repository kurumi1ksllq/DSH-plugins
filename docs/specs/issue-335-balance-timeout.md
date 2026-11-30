# spec: 非正数/溢出的探测超时回退到默认值(#335)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

余额探测(`probeBalance`)对 `timeoutMs` 采用与搜索同一套判定:只有正数且 ≤ 2^31-1 才使用,
否则回退内置 8000ms。配置写 `0`(常表示不限时)、负数或溢出值时,面板不再把健康提供方显示成
「读取失败 · timeout」。

## 2. 方案

`packages/dsh-websearch-failover/lib/balance.mjs`:`timeoutMs` 判定加 `> 0` 与上界
(`2**31-1`,Node 定时器上限)。

## 3. 边界

- 不改探测请求形态、`unknownBalance`/`timeout` 的状态语义、来源行 `timeoutMs` 的优先级
  (仍是 row → defaults → 内置)。
- 不在 `loadConfig` 拒绝配置(与 #331 同一取舍:回退比拒收更少破坏现有配置)。

## 4. 验收

1. `timeoutMs` 为 `0`/`-5`/`2^31+10`、上游 20ms 才响应 → 状态**不是** `timeout`(红:旧实现 0–1ms 即中止)。
2. `timeoutMs: 5` 且上游 40ms → 仍是 `timeout`(显式短超时照常生效)。
3. 包内 websearch 测试全绿。
