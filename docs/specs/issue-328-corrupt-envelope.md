# spec: CLI 导出/导入如实传递损坏条目数(#328)

> 分级 **standard**。issue 原文即验收口径;实施前先核实了现状。

## 0. 事实核对(先于修改)

issue 称「`api.mjs:68` 的 `sealEnvelope` payload 漏 `corruptCount`」——实测**不成立**:
该文件自 #64 起就封了 `corruptCount`,API 导入也按 `payload.corruptCount ?? 0` 回报。
真正漏字段的是 **CLI 导出** `bin/vault-sync.mjs`(`{sourceVaultVersion, entries}`),CLI 导入也不读该计数。
因此本 issue 按「CLI 与 API 对齐」实施,API 侧不改。

## 1. 目标

- CLI 导出的信封带 `corruptCount`(= `exportEntries()` 跳过并计数的损坏条目数)。
- CLI 导入把它写进导入摘要(日志与审计 reason),不再默认报 0。

## 2. 方案

`packages/dsh-credential-vault/bin/vault-sync.mjs`:导出 payload 补 `corruptCount: corrupt`;
导入在 `openEnvelope` 后读取该值(非正整数按 0),摘要追加 `, N corrupt`。

## 3. 边界

- 不改信封格式/字段语义、不改 API 导出与导入。
- 不改合并/冲突判定;损坏条目仍不进 `entries`,只是计数如实传递。

## 4. 验收

1. 1 条健康 + 1 条损坏:导出信封 `corruptCount === 1`、`entries.length === 1`。
2. 同一文件 CLI 导入新库:摘要含 `1 corrupt`。
3. 包内测试除 3 条 Windows 既存失败(#327)外全绿。
