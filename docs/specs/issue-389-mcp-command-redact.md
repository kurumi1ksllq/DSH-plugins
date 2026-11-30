# spec: MCP 卡片的 `command` 走同一套脱敏(#389)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

同一份快照里同一条命令只有一种脱敏口径:`mcp[].command`(面板卡片实际渲染的字段)与
`rows[].config.command` 都经过 `redactCommand`,且后者补齐凭据形态:
`-H "Authorization: Bearer …"`、`--header X-Api-Key: …`、URL userinfo(`scheme://user:pass@host`)。

## 2. 方案

`packages/dsh-inventory/lib/inventory.js`:

- `buildSnapshot` 的 mcp 投影:`command: redactCommand(config.command)`。
- `redactCommand` 增加三条规则:authorization 头、常见 api-key 头、URL userinfo(与 #385 同口径:
  只替换含 `:` 的 userinfo,`ssh://git@host` 不动)。

## 3. 边界

- 不改 `redactArgs`/`redactValue` 的既有规则、不改 `summarizeConfig` 的 url 查询串规则。
- 不改 MCP 状态推导与面板渲染代码。
- 不新增依赖。

## 4. 验收

1. `command` 含 `--api-key=ctx7sk-…` 时,`mcp[0].command` 不含密钥,且与 `rows[0].config.command` 完全相同(红:原样透传)。
2. `-H "Authorization: Bearer ghp_…"`、`--header X-Api-Key:sk-…`、`https://user:secretpw@host/repo.git` 都被打码,host/path 保留(红:原样)。
3. 普通命令(无凭据形态)一字不改。
4. 包内测试除 与 main 基线逐条相同的环境性失败（不新增失败）外全绿。
