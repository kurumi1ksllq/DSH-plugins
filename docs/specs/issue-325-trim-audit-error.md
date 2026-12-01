# spec: 裁剪失败要清掉自己的临时文件并留下诊断(#325)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`trimAudit` 通过 `audit.log.tmp-<pid>-<ts>` + 改名重写日志。改名失败（Windows 上文件被占用、
磁盘满、目录只读）时：删除自己的 tmp、留下可诊断的痕迹（console 警告），并且该 tmp 命名可预测，
下次打开 vault 时可被横扫。

## 2. 方案

`packages/dsh-credential-vault/lib/audit.js`：

- `trimAudit` 的 `catch` 改为：`tmp` 非空时 `rmSync(tmp, { force: true })`，并 `console.warn` 一条诊断；
  `tmp` 声明移到 `try` 外（失败点可能早于赋值，避免 catch 里再抛 ReferenceError）。
- 新增导出 `sweepAuditTmp(dir)`：按 `audit.log.tmp-` 前缀清残留，但**保守**——文件名里的 pid 仍存活
  且文件不足 10 分钟的（另一个进程正在裁剪）保留不删。
- 新增文档化测试接缝 `auditTestHooks.failRename`（导出可变对象，不改 `trimAudit(dir)` 签名），
  让「tmp 已落盘、改名失败」这条核心路径可被确定性测到。

`packages/dsh-credential-vault/lib/vault-store.js`：`createVaultStore` 打开目录时调用 `sweepAuditTmp(dir)`。

## 3. 边界

- 不改裁剪逻辑、保留行、0600 写入方式与成功路径。
- 诊断只走 `console.warn`，不抛给调用方（裁剪失败不应让写审计失败）。

## 4. 验收

1. 目录里留有 `audit.log.tmp-*`，`createVaultStore` 后被清掉（红：修复前残留）。
2. 裁剪失败（`audit.log` 是目录）时不留 tmp 且有 `audit trim failed` 警告。
3. 正常裁剪：日志保留、无 tmp 残留。
4. 包内测试除 3 条 Windows 环境性失败外全绿。
