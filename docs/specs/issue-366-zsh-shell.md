# spec: 命令类工具名单包含 zsh(#366)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`targetKey` 把 `zsh` 与 `bash`/`sh`/`pwsh` 同等对待（走 `normalizeCommandKey`）：
管道/分号尾段并入同一目标、`cd <dir> &&` 前缀剥离，使 zsh 会话下的 G2-A/G2-B 重复目标检测
与 bash 语义一致。`rules.mjs` 的 `SHELL_TOOLS` 早已含 `zsh`，governor 侧两处漏了。

## 2. 方案

`packages/dsh-deep-ptc-mode/lib/governor-core.mjs`：新增 `SHELL_TOOL_NAMES = new Set([...])`，
两处 `name === "pwsh" || name === "bash" || name === "sh"` 改用它。

## 3. 边界

- 不改 `normalizeCommandKey` 的归一规则、不改键格式（`name::head#digest`，工具名仍是键的一部分）。
- 不改 `toolCategory`/运行期工具策略。

## 4. 验收

1. `zsh` 下 `cmd` 与 `cmd | head` 同键、`cmd` 与 `cmd; echo done` 同键（红：旧实现走通用分支，三者不同键）。
2. `bash` 的口径不变。
3. 不同参数仍是不同键（防过修）。
