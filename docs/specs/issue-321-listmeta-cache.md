# spec: listMeta 缓存键不再误命中(#321)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`listMeta()` 的缓存(提示词索引/名字解析每回合都要用)在 vault 文件被改写后必须失效,
包括「改写后字节数不变」且「mtime 相同(精度不足或被 `utimes` 回放)」的情形。

## 2. 方案

`packages/dsh-credential-vault/lib/vault-store.js` 的 `vaultStamp`:

- 改为 `statSync(file, { bigint: true })`,键用 `mtimeNs:ctimeNs:ino:size`。
- 理由:`ino` 固定文件身份,ns 级 mtime/ctime 比 `mtimeMs` 更能区分改写。
- **变更点(双轴 review)**:Windows 的 change time 取自粗粒度系统时钟,两次 `utimes` 可能落在同一个
  `ctimeNs` 上(review 实测 30 轮有 2 轮四字段全等),因此 stat 键在 Windows 上只是"尽力而为"。
  真正兜底的是**进程内写入后显式清缓存**(`set`/`update`/`delete`/`applyImport`/`rotateKey` 每次
  `writeVault` 后 `metaCache = null`)——自己的写入是唯一能精确覆盖的路径。
  同尺寸 + 回放 mtime 的**外部**改写在 Windows 上仍可能命中旧值,这是平台限制,已在测试里
  `skip: win32` 并注明。

## 3. 边界

- 不改成"每次读全文算哈希"(那正是这个缓存要避免的代价);不引入 `mtimeMs` 回退。
- 不改 `stats.listMetaReads` 语义与面板。

## 4. 验收

1. (非 Windows 平台)写入 `alpha` 后把 mtime 钉成固定值 → `listMeta()` 缓存写入;
   同尺寸改名为 `alpHa` 并回放同一 mtime → 下一次 `listMeta()` 必须返回 `alpHa`。
   Windows 上该用例跳过(ctime 粒度无法构造碰撞);进程内写入的清缓存由实现保证。
2. 包内测试除 3 条 Windows 既存失败(#327)外全绿。
