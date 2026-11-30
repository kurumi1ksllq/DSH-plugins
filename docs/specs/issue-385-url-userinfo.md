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
- 排除 `?`/`#`:查询串里的 `@`(`https://host?x=a@b`)不是 userinfo,不能误伤。
- 因为两条路径共用 `SECRET_PATTERNS`,scan 与 redact 天然一致,不需要第二份规则。

## 3. 边界

- 只加字符规则,不改 `isSecretKey`、不改 `redactPaths` 的 URL 屏蔽与还原、不改 env 块规则。
- 口令里自带 `@` 的极端 URL(未百分号编码)不在覆盖范围:那不是合法 URL,浏览器本身也会截断。
- 不新增依赖。

## 4. 验收

1. `{url:'http://alice:SuperSecret123@proxy.internal:8080/v1', args:['--endpoint','https://bob:hunter2pass@api.example.com/x'], baseURL:'https://carol:p4ssw0rd@llm.example.com/v1'}`
   三个值脱敏后都是 `scheme://<REDACTED>@host/…`,原口令不出现。
2. 无 userinfo 的 URL 一字不改。
3. `https://host/v1?from=alice@example.com` 不被误伤,扫描 0 命中。
4. `scanForSecrets` 对第 1 条报 3 个命中(路径 `url`、`args[1]`、`baseURL`),预览不含口令。
