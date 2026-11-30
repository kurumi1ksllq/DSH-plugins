# spec: asar 数据区起点按 4 字节对齐(#338)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`tools/asar-get.cjs` 从 asar 读文件时,数据起点为 `16 + align4(headerSize)`(JSON 头之后的填充),
而不是 `16 + headerSize`;头部长度不是 4 的倍数时(本机真实 app.asar 即如此)不再整体错位。

## 2. 方案

`packages/dsh-websearch-failover/tools/asar-get.cjs`:`base = 16 + Math.ceil(headerSize / 4) * 4`。

## 3. 边界

- 只改数据基址;不改 header 解析、路径遍历、`--list`、退出码与错误文案。
- 不改 `tools/asar-files.mjs`(它不读数据区;其未使用的 `base` 变量保留,留给后续清理)。

## 4. 验收

1. 构造一个 header JSON 长度非 4 倍数的单文件 asar,`asar-get.cjs` 读出的内容与写入完全一致
   (红:旧实现从头少 1–3 字节,尾部也被截断)。
2. 对齐头长度的 asar 行为不变(构造逻辑天然覆盖:`base` 公式在整除时等于旧值)。
3. 包内测试全绿(websearch 57 条)。
