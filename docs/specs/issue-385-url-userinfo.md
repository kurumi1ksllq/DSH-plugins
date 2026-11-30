# spec: URL 里的 `用户名:口令` 必须脱敏(#385)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

发布前的脱敏(`redactForTransport`)与扫描(`scanForSecrets`)对 **URL userinfo** 采用同一规则:
`scheme://user:pass@host/…` 中的 `user:pass` 替换为 `<REDACTED>`,scheme、host、path 保留;
扫描侧对同一批值报出命中,不再出现「扫描说没有、发布却带口令」的两种口径。

## 2. 方案

`packages/dsh-inventory/lib/redact.js` 的 `SECRET_PATTERNS`(redactString 与 firstSecretMatch 共用)
增加一条:

```js
/(?<=[a-z][a-z0-9+.-]*:\/\/)[^\/\s"'`<>@?#]+(?=@)/gi
```

- 后行断言保 scheme,先行断言保 `@`,命中段正好是 userinfo,替换成 `<REDACTED>`。
- **userinfo 必须含 `:`**(review 裁决):`ssh://git@github.com/o/r.git` 这类只有用户名的克隆地址不是凭据,
  抹掉用户名会让发布清单里的仓库地址失效;`redis://:onlypass@cache` 的「只有口令」形态仍命中。
- 排除 `?`/`#`:查询串里的 `@`(`https://host?x=a@b`)不是 userinfo,不能误伤。
- 因为两条路径共用 `SECRET_PATTERNS`,scan 与 redact 天然一致,不需要第二份规则。

## 3. 边界

- 只加字符规则,不改 `isSecretKey`、不改 `redactPaths` 的 URL 屏蔽与还原、不改 env 块规则。
- `lib/inventory.js` 的 `summarizeConfig` 自 #274 F2 起已对 `config.url` 做 userinfo 处理(词表与本次不同):
  本 issue 补齐的是**其余字段**(`args`/`baseURL`/`repoUrl` 等)与**扫描侧**;不合并两处实现,避免改动
  面板摘要的既有口径。两处边界差异(`summarizeConfig` 连只有用户名的 URL 也替换)记为已知现状。
- 口令里自带 `@` 的极端 URL(未百分号编码)不在覆盖范围:那不是合法 URL,浏览器本身也会截断。
- 不新增依赖。

## 4. 验收

1. `{url:'http://alice:SuperSecret123@proxy.internal:8080/v1', args:['--endpoint','https://bob:hunter2pass@api.example.com/x'], baseURL:'https://carol:p4ssw0rd@llm.example.com/v1'}`
   三个值脱敏后都是 `scheme://<REDACTED>@host/…`,原口令不出现。
2. 无 userinfo 的 URL 一字不改。
3. `https://host/v1?from=alice@example.com` 不被误伤,扫描 0 命中。
4. `scanForSecrets` 对第 1 条报 3 个命中(路径 `url`、`args[1]`、`baseURL`),预览不含口令。
