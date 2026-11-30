# spec: listMeta 缓存键不再误命中(#321)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`listMeta()` 的缓存(提示词索引/名字解析每回合都要用)在 vault 文件被改写后必须失效,
包括「改写后字节数不变」且「mtime 相同(精度不足或被 `utimes` 回放)」的情形。

## 2. 方案

`packages/dsh-credential-vault/lib/vault-store.js` 的 `vaultStamp`:

- 改为 `statSync(file, { bigint: true })`,键用 `mtimeNs:ctimeNs:ino:size`。
- 理由:`ctime` 无法从用户态设置(任何写入都会更新它),`ino` 固定文件身份;两者补上
  `(mtimeMs, size)` 无法区分的"同尺寸改写"。

## 3. 边界

- 不改成"每次读全文算哈希"(那正是这个缓存要避免的代价);不引入 `mtimeMs` 回退。
- 不改 `stats.listMetaReads` 语义与面板。

## 4. 验收

1. 写入 `alpha` 后把 mtime 钉成固定值 → `listMeta()` 缓存写入;
   同尺寸改名为 `alpHa` 并回放同一 mtime → 下一次 `listMeta()` 必须返回 `alpHa`。
2. 包内测试除 3 条 Windows 既存失败(#327)外全绿。
