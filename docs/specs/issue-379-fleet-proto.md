# spec: 读取舰队清单时拒绝不安全的 `__proto__` 分节(#379)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`parseFleetDocument` 解析 v2 舰队文档时,对 `machines` 的分节 id 先过 `isSafeSectionId`
(与 `flattenFleet` 同一过滤):`__proto__`/`constructor`/`prototype` 直接丢弃,绝不触发原型 setter;
`machines` 的原型保持 `Object.prototype`;全部被丢弃时返回「没有任何机器分节」错误。

## 2. 方案

`packages/dsh-inventory/lib/fleet.js` 的解析循环:写入前加 `if (!isSafeSectionId(id)) continue`。

## 3. 边界

- 只加读取侧过滤;不改 `mergeFleetDocument` 的写入侧拒绝、`flattenFleet`、版本判定与错误结构。
- 不改 `safeObject`(它只管类型)。

## 4. 验收

1. wire 文本 `{"machines":{"m1":{…},"__proto__":{…}}}` → `Object.keys` 只有 `m1`、
   `getPrototypeOf(machines) === Object.prototype`、缺失 id 不落原型、`for..in` 看不到敌对分节(红:原型被替换)。
2. 只有 `__proto__` 一篇 → `ok:false` 且错误含「没有任何机器分节」。
3. 包内测试除与 main 基线相同的环境性失败外全绿。
