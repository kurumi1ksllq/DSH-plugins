# spec: 模板占位符只认自有键(#339)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`fillTemplateVars(template, vars)` 只替换 `vars` 的**自有**键;出现在模板里的
`${constructor}`、`${toString}`、`${valueOf}`、`${__proto__}`、`${hasOwnProperty}` 等
(从 `Object.prototype` 读得到的名字)按「未知占位符」替换成空串,不得把函数源码或
`[object Object]` 拼进 URL / 请求头 / body。

## 2. 方案

`packages/dsh-websearch-failover/lib/template.mjs`:

- `const source = vars ?? {}`;取值改为 `Object.hasOwn(source, name) ? source[name] : undefined`。
- 保留 `value === undefined → ''` 与 `String(value)` 的既有语义,以及回调式替换(防 `$&` 注入,#271 F2)。

## 3. 边界

- 不改调用点(core.mjs:477、balance.mjs:191)、不改占位符正则、不改返回值类型约定。
- 不新增依赖。

## 4. 验收

1. 六个原型链名字 → 空串(拼成 `ab` 而非函数源码)。
2. `q=${query}&nope=${nosuchvar}` → `q=hello&nope=`。
3. `query` 值含 `$&` 时原样输出。
4. 包内 `node --test test/mock-failover.mjs test/*.test.mjs test/test-*.mjs` 全绿。
