# spec: 凭据库包在 Windows 上的 3 条测试假红(#327)

> 分级 **trivial**（纯测试改动，按仓库版本纪律免升版）。

## 1. 目标

让 `packages/dsh-credential-vault` 的 `node --test test/*.test.mjs` 在 Windows（`core.autocrlf=true`
的 checkout）上全绿，而不是结构性假红。

## 2. 方案

- `test/audit.test.mjs` 两条 0600 断言改用包内既有的 `assertOwnerOnly()`（Windows 上只验证文件存在，
  不测 POSIX 权限位——Node 在 Windows 上 `mode` 恒为 0o666）。
- `test/pointer.test.mjs` 的源码契约正则把换行写成 `\r?\n`，CRLF checkout 下也能匹配。

## 3. 边界

- 只改测试断言，不改实现、不改版本号（纯测试改动免升版）、不加 CHANGELOG 条目。

## 4. 验收

1. `test/audit.test.mjs` 与 `test/pointer.test.mjs` 在本机（Windows）全绿。
2. 全包 `node --test test/*.test.mjs` 全绿（此前 3 条假红）。
