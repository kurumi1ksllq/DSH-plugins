# spec: #389 review 收尾——命令脱敏按「名字语义」覆盖(#389 follow-up)

> 分级 **standard**(已合并改动的 review 跟进,不新开 issue)。

## 1. 目标

第一版把凭据头写死成四个名字(`x-api-key`/`x-auth-token`/`x-access-token`/`api-key`),
且完全没覆盖 env 前缀形态(`API_KEY=… node server.js`,MCP stdio 启动最常见的写法)。
本跟进让命令串脱敏按**名字语义**命中,并与 `redactValue`/`redactArgs` 的口径一致。

## 2. 方案

`packages/dsh-inventory/lib/inventory.js` `redactCommand`:

- 头规则改为「头名含 key/token/secret/passw/credential/api-key」即脱敏值(保留头名),
  覆盖 `X-Gitlab-Private-Token`、`X-Gitea-Token` 等。
- 新增 env 前缀规则:`NAME=value`(NAME 含上述语义)整值脱敏,支持引号值。
- 顺带修既有 `--flag value` 规则缺左边界的问题:`ctx7sk-SECRET123` 的 `-SECRET123`
  曾被当成 flag,把**下一个词**替换掉。

## 3. 边界

- 只动 `redactCommand`;不改 `redactValue`/`redactArgs`/`summarizeConfig` 的 url 规则。
- 不改面板渲染、`buildSnapshot` 的字段形状。
- 不新增依赖。

## 4. 验收

1. 四种自定义凭据头(`X-Gitlab-Private-Token`/`X-Gitea-Token`/`X-Any-Api-Key`/`Private-Token`)被打码。
2. `API_KEY=… node server.js`、`GITHUB_TOKEN="…" node s.js` 的值被打码、命令本体保留。
3. 普通 flag 与「含 key 字样的普通文字」不被误伤。
4. 原 #389 三条用例仍绿;包内其余测试除 11 条 Windows 既存失败外全绿。

## 变更点(review 跟进)

- 同时收紧 #375 的测试断言(只匹配 `克隆插件仓库失败`,去掉过宽析取项)。
- #374 的 `entry.self !== true &&` 死条件在 self 短路后删除。
- 六个 wave-4 测试文件补文件末尾换行。
- #372 CHANGELOG 的「无条件写回」措辞改为精确描述。
