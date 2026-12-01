# spec: 轮换失败后把主钥回滚，内存与磁盘一致(#320)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`rotateKey` 在磁盘上换完 `master.key` 之后才提交 vault 改名；后续步骤失败时必须：
把 `master.key.bak` 回滚成 `master.key`、清掉 `.new`/`.bak`，并保证内存 `key` 与磁盘一致——
否则本进程继续用旧钥写盘，下次启动的恢复逻辑会用暂存快照覆盖，静默丢掉这些写入。

## 2. 方案

`packages/dsh-credential-vault/lib/vault-store.js` `rotateKey(options)`：

- 换钥之后用 `try/catch` 包住 `assertVaultUnchanged` 与 vault 改名；
- 失败时执行 `rollback()`：用 `.bak` 覆盖回 `master.key`（并删掉 `.bak`）、清掉 `master.key.new`
  与 `vault.json.new`，然后抛出原始错误；
- 新增文档化的测试接缝 `options.failAfterKeySwap`（仅测试使用，生产不传），用于确定性地触发该失败点。

## 3. 边界

- 不改换钥顺序（#103 D4 的暂存-换钥设计保持不变）、不改成功路径、不改恢复逻辑。
- `rollback` 里的 `copyFileSync` 失败只做尽力而为（仍会清理暂存文件）。

## 4. 验收

1. 注入 `failAfterKeySwap` 让轮换在换钥后失败：磁盘 `master.key` 回到原内容、`.new`/`.bak` 清空、
   内存键未变、随后读写仍正常、下一次轮换成功（红：修复前磁盘是新钥、且 `.bak` 残留）。
2. 包内测试除 3 条 Windows 环境性失败外全绿。
