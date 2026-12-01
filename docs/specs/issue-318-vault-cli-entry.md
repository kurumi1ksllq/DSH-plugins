# spec: 脚本「被直接执行」的判定在 Windows 上恒不成立(#318)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`vault-sync` 与 `scrub-session-secrets` 的直接执行判定要按**原生路径**比较：
`resolve(argv[1]) === fileURLToPath(import.meta.url)`，而不是 `import.meta.url === file://${resolve(argv[1])}`。
后者在 Windows 上永远不成立，脚本静默退出 0、什么都不做。

## 2. 方案

- 新增 `packages/dsh-credential-vault/lib/invoked-directly.mjs`，导出 `isInvokedDirectly({argv1, moduleUrl})`
  （两侧都是原生路径，兼容 Windows/POSIX），`bin/vault-sync.mjs` 改用它。
- `scripts/scrub-session-secrets.mjs` 用同款写法（该脚本在根目录，不依赖包内模块），并补 `fileURLToPath` 导入。

## 3. 边界

- 只改判定与导入；不改命令解析、导出/导入逻辑、退出码语义。
- 不影响被 import 的路径（判定为 false 时保持静默）。

## 4. 验收

1. 本机直接执行 `vault-sync`（无参）→ 打印 usage、退出码 2（修复前静默退出 0）。
2. 对 Windows 风格（原生路径 vs `file:///`）与 POSIX 风格的配对，`isInvokedDirectly` 均返回 true；
   不同脚本 / 非 file URL / 无参返回 false（红：修复前的表达式在 Windows 配对上返回 false）。
3. 凭据库包内测试除 3 条 Windows 环境性失败外全绿。
