# Issue #498 — dev-flow gh 测试脚手架 Windows 不兼容致 14 项假红

## 背景

#487 关闭后遗留：dev-flow 的 gh 相关测试在 Windows 上恒红，根因是**测试脚手架跨平台不兼容**，
非 gh 鉴权问题（gh 已登录为 kurumi1ksllq）。

本地实测复现 14 项失败：
- gh-repo-arg：9 项
- pr-checks：4 项
- issue-276-followup：1 项（`超过 maxChanges`，因 `execSync("printf 'x' > f")` 在 Windows cmd 下不成立）

## 根因（已实测确认）

### 根因 1：`withPath` 用冒号作 PATH 分隔符
`gh-repo-arg.test.mjs` 与 `pr-checks.test.mjs` 的 `withPath` 写
`process.env.PATH = dir + ':' + previous`。Windows 的 PATH 分隔符是分号，前置目录不生效，
spawn 落到真 gh。

### 根因 2：假 gh 是 POSIX shell 脚本，Windows spawn 无法执行
`stubGh`/`fakeGhDir` 写入 `#!/bin/sh` 脚本并 chmod 0755。Windows 上 Node `spawn` 无法执行。

**实测硬限制（决定修法边界）**：
- `spawn(绝对路径.gh.cmd, …, { shell: false })` → **EINVAL**。产品代码 `run.js` 固定
  `shell: false`，`.cmd`/`.bat` 桩在 `shell: false` 下无法被 spawn。
- `node.exe` 复制为 `gh.exe` + `NODE_OPTIONS=--require` 桩脚本 → 参数被 node 自己消费
  （`gh --version` 输出 node 版本，桩脚本无机会接管）。
- 结论：**不改产品代码，Windows 上无法用桩模拟 gh**。

### 根因 3：issue-276-followup 用 POSIX shell 内联命令
`execSync("printf 'x' > 'f'")` 在 Windows cmd 下 `printf` 不可用，创建文件失败。

## 修法（含边界调整）

### 变更点（spec 调整，需记录理由）

**原 #498 边界**：只改测试脚手架，不改产品代码（gh.js spawn 逻辑）。

**调整后边界**：改产品代码 `run.js`，在 Windows 上 spawn 遇 `.cmd`/`.bat` 桩抛 EINVAL 时，
回退用 `cmd.exe /d /c` 包装。

**理由**：实测证明不改产品代码在 Windows 上无解（见根因 2 硬限制）。`cmd.exe /d /c` 回退
只影响 Windows 且仅在 spawn 直接失败时触发，Linux/CI 路径不变（`shell: false` 正常 spawn），
产品行为不变。这是让测试桩在 Windows 可执行的最小产品侧改动。

### 具体改动

1. **`packages/dev-flow/lib-git-status/run.js`**：
   - `runCapture` 的 spawn 包裹 try/catch。`spawn` 抛 EINVAL 且 `process.platform === 'win32'` 时，
     回退 `spawn('cmd.exe', ['/d', '/c', file, ...args], { cwd, shell: false, windowsHide: true })`。
   - 只在 Windows + EINVAL 时回退，其他平台/错误保持原行为（resolve null）。

2. **`packages/dev-flow/test/gh-repo-arg.test.mjs`**：
   - `withPath` 改用 `path.delimiter`。
   - `stubGh` 跨平台化：Windows 写 `gh.cmd`（`@echo off` + `node <stub.mjs> %*`），Unix 写
     `gh`（`#!/bin/sh` + `exec node <stub.mjs> "$@"`）。桩逻辑迁到临时 `gh-stub.mjs`，
     通过 `GH_STUB_*` 环境变量传数据（issues/prs/merged/checks/argvFile/checksArgvFile）。

3. **`packages/dev-flow/test/pr-checks.test.mjs`**：
   - `withPath` 改用 `path.delimiter`。
   - `fakeGhDir` 跨平台化：同上，Windows `gh.cmd` / Unix `gh`，桩逻辑迁到临时 `gh-stub.mjs`，
     通过 `GH_STUB_BODY`/`GH_STUB_CODE` 传数据。

4. **`packages/dev-flow/test/issue-276-followup.test.mjs`**：
   - `printf 'x' > f` 改为跨平台写文件（`writeFileSync` 或 `execFileSync` node 写）。

## 验收

- Windows 上 dev-flow gh 相关 14 项测试转绿。
- Linux CI 不回归（`shell: false` 路径不变，桩在 Unix 仍用 `#!/bin/sh`）。
- 产品行为不变：`run.js` 回退只在 Windows + EINVAL 触发。

## 边界

- 改产品代码仅限 `run.js` 的 Windows EINVAL 回退，不改 gh.js 的 spawn 调用逻辑、不改参数数组。
- 不改测试断言语义。
- 不改 `shell: false` 的安全设计（回退仍 `shell: false`，仅换可执行文件为 cmd.exe）。
