# issue-504 — dev-flow 的 cmd.exe 包装让 gh 参数可拼接命令（Windows）

## 来源

GitHub issue #504（[P1]）。现象与根因见 issue 正文，此处记录实现决策与验收。

## 根因（复述）

- `packages/dev-flow/lib-git-status/run.js` 在 Windows 上把 `.cmd`/`.bat` 版 `gh` 用
  `cmd.exe /d /c gh ...args` 启动。`shell: false` 只约束 Node，`cmd.exe` 自己重新解析
  命令行，`&`/`|`/`>`/`^` 是命令分隔符。
- `packages/dev-flow/lib-git-status/gh.js` 的 `repoArgs` slug 闸 `^[^/\s]+/[^/\s]+$`
  只挡 `/` 与空白，元字符全部放行。slug 来自 workspace 的 git remote（`owner/repo`）。

## 分级

standard（两处闸 + 反向验证测试，跨平台测试脚手架已在 #498 就位）。

## 实现

### 闸一：`run.js` fail-closed

- 新增 `CMD_METACHARACTERS = /[&|<>^()%!"]/` 与 `hasCmdMetacharacter(value)`。
- `runCapture` 在走 `cmd.exe` 启动器（`useCmdLauncher`）时，若 `file` 或任一 `args`
  含元字符，直接 `resolve(null)`，不 spawn。产品自身 gh/git 参数不含这些字符，只挡注入形态。

### 闸二：`gh.js` slug 闸收紧

- `repoArgs` 字符类从 `[^/\s]` 收紧为 `[\w.-]`，只放行真实 `owner/repo` 的字符。

## 测试（反向验证）

- `test/review-p1.test.mjs`：Windows 下 `gh.cmd` 桩 + `--repo me/repo&echo INJECTED`，
  断言 `runCommand` 返回 `null`（fail-closed）。去掉闸一即变红（实测 `actual: 'stub\r\n'`）。
- `test/gh-repo-arg.test.mjs`：`repoArgs('me/repo&x')` / `me|repo` / `me>repo` / `me^repo`
  全部返回 `[]`。去掉闸二即变红。

## 变更点与理由

- 未改 `gh.js` 的 spawn 调用逻辑，未改产品行为；只加拒绝路径与收紧字符类。
- `run.js` 的 fail-closed 是产品代码改动（属于 dev-flow shipped 文件），故 dev-flow 升版
  `0.9.1 → 0.9.2`，CHANGELOG 记录。

## 验收

- `packages/dev-flow` 全套测试通过（含新增两项）。
- `pnpm verify` 不再报 dev-flow 基线未升版。
