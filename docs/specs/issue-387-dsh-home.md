# spec: 空 `HOME` 视同未设置(#387)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`dshHome(env)` 对 `DSH_HOME`、`HOME`、`USERPROFILE` 使用同一口径:**空字符串等于未设置**。
空 `HOME` 时继续走 `USERPROFILE` / `os.homedir()`,绝不返回相对路径 `.dsh`。

## 2. 方案

`packages/dsh-inventory/lib/dsh-home.js`:新增本地 `pick(value)`(非空字符串才返回),
`DSH_HOME` 与 `HOME`/`USERPROFILE` 都经它过滤。`vault.js`、`sync-state.js` 通过重新导出复用同一实现,
无需各自修改。

## 3. 边界

- 不改 `homedir()` 兜底与 `.dsh` 后缀;不改各调用方的路径拼装。
- 不改 `DSH_HOME` 优先于 `HOME` 的既有顺序。

## 4. 验收

1. `dshHome({HOME:'', USERPROFILE:'C:/Users/u'})` → `<USERPROFILE>/.dsh`(不再是 `.dsh`)。
2. `vaultHome`/`stateHome` 同输入返回同值。
3. `HOME` 与 `USERPROFILE` 都为空时回落到 `os.homedir()`;在该调用可解析的平台上结果以 `.dsh` 结尾,
   绝不等于相对路径 `.dsh`。若宿主环境连 `os.homedir()` 都解析不了(实测 Windows 把两个 env 都清空时
   `uv_os_homedir` 抛 ENOENT),调用会**抛错**而不是静默写进 cwd——这同样满足「不落到相对路径」的目标;
   注:现有单测注入的是 env 对象,`homedir()` 仍读进程真实环境,因此这条是靠实现保证、不是靠该用例证明。
4. 既有 `DSH_HOME` 覆盖用例不变;包内测试除 11 条 Windows 既存失败外全绿。
