# spec: 轮换残留的 master.key.new 不再让轮换永久失败(#319)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`rotateKey` 写暂存的 `master.key.new` 用独占写（`openSync('wx')`）；上一次轮换中断留下该文件后，
之后每一次轮换都会抛 `EEXIST`。写入前同样清理残留（与 `vault.json.new` 的 #289 补丁同口径）。

## 2. 方案

`packages/dsh-credential-vault/lib/vault-store.js` `rotateKey`：在 `writePrivateFileSync(master.key.new, …)`
之前加 `rmSync(`${masterKeyPath(dir)}.new`, { force: true })`。

## 3. 边界

- 只加一次清理；不改暂存/改名顺序、`.bak`、重加密与乐观校验逻辑。

## 4. 验收

1. 手工留下 `master.key.new` 后调用 `rotateKey()` → 成功、暂存文件被消耗、`master.key` 是新内容、
   既有凭据仍能解开（红：修复前 EEXIST）。
2. 无残留时轮换行为不变（既有用例）。
3. 包内测试除 3 条 Windows 环境性失败外全绿。
