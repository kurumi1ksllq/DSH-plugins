# spec: Windows 上经 shell 启动 pnpm(#378)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

Windows 上 `pnpm install` / `pnpm run build:inventory-client` 能真正启动(不再 ENOENT),
更新因此不再在「装依赖/重建 client」这一步被回滚;`git` 等真实可执行文件维持直接 spawn 与既有引号语义。

## 2. 方案

`packages/dsh-inventory/lib/plugin-update.js`:

- 新增导出 `resolveSpawn(file, args, platform)`:
  - 非 Windows、或 `file` 是路径/`*.exe|cmd|bat`、或不在包管理器白名单(`pnpm/npm/npx/yarn/corepack`)→
    `{file, args, shell:false}`;
  - Windows 上的裸包管理器名 → `{command: 'pnpm install …', shell:true}`(参数按需加引号)。
- `runCapture` 按该计划 spawn。

## 3. 边界

- 只改 spawn 方式;不改 `runIn` 的超时/错误文案、`runUpdate` 的回滚、`gitIn` 的行为。
- 不把任意命令塞进 shell(仅 Windows 的包管理器裸名)。

## 4. 验收

1. `resolveSpawn('pnpm',['install','--prefer-offline'],'win32')` → `shell:true`、`command` 为完整命令。
2. `resolveSpawn('git',['status','--short'],'win32')` → 直接 spawn;显式路径(`C:/tools/pnpm.cmd`)同样直接。
3. Linux 平台行为不变。
4. 本机(win32)实跑 `pnpm --version`(经计划命令)返回版本号,证明不再 ENOENT。
5. 包内测试除与 main 基线相同的环境性失败外全绿。
