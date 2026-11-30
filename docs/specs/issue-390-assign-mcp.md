# spec: MCP 重名检查只看自有键(#390)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`assignMcp`/`removeMcp` 判断「这个工作区有没有声明过 `name`」时,只看 `doc.servers` 的**自有**键。
`constructor`/`toString`/`valueOf`/`hasOwnProperty` 等合法服务器名可以正常声明、删除;
从未声明过的名字不会被原型链上的成员误判为「已经声明」。

## 2. 方案

`packages/dsh-inventory/lib/assign.js`:

- `assignMcp`:`doc.servers[name] !== undefined` → `Object.hasOwn(doc.servers, name)`。
- `removeMcp`:`current.servers[name] === undefined` → `!Object.hasOwn(current.servers, name)`。

## 3. 边界

- 不改 `readDeclaration` 的解析/校验、不改落盘格式与空声明文件的删除规则。
- 不改 `assignSkill` 等其它函数。

## 4. 验收

1. 空工作区用 `constructor`/`toString`/`valueOf`/`hasOwnProperty` 声明 → 成功,文件里是自有键,能再删掉。
2. 从未声明的工作区删除 `toString` → 返回失败,且不创建声明文件。
3. 包内测试除 11 条 Windows 既存失败外全绿(含既有 assign 用例)。
