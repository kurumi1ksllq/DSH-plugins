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

- 初版用白名单 `[\w.-]`。**安全轴 review 指出这是过度收紧**（M1）：GitHub 仓库名合法携带
  CJK、重音拉丁、`~`、`+`，白名单会静默拒绝它们 → `repoArgs` 返回 `[]` → gh 退回自身
  remote 解析 → 在镜像机（`url.<mirror>.insteadOf`）上 exit 4 → PR/issue 全空，正是 #199
  修掉的症状复发。
- **裁决：改为黑名单** `[&|<>^()%!"\r\n]`。闸的语义是「不得是注入 token」，不是「必须像合法名」。
  实测：合法名（`ownch/中文仓库`、`用户/repo`、`owner/café`、`owner/repo~tilde`、
  `owner/repo+plus`）全放行，所有元字符全拦。

## review 裁决（双轴）

### 安全轴

| 发现 | 裁决 |
|---|---|
| H1「#504 号撞车、slug 闸不产生安全增量」 | **部分驳回**：已实测 GitHub #504 就是 cmd.exe 注入 issue，本地 `issue-504-view-switch-remount-state-loss.md` 是无 GitHub 对应物的遗留文件。**采纳技术结论**（两闸重叠）但保留两道闸——slug 闸挡单 token，run.js 挡多 argv 元素，互为独立防线。 |
| M1 白名单误伤合法仓库名 | **采纳**，见上，改黑名单。 |
| L1 fail-closed 无观测信号 | **暂不改**：`resolve(null)` 被当"失败可继续"是既有降级语义，加 forgeHint 属新功能，超出本 issue 范围；已在 spec 记录为后续项。 |
| L2 `^` 注释理由错（是转义不是分隔符） | **采纳**，注释已改为「`^` 是转义，能复活紧随的分隔符」。 |
| L4 `file` 参数检查冗余 | 保留（无害），已注明它挡不住恶意 PATH。 |
| fail-open 边界 | 未发现，与审查结论一致。 |

### 测试契约轴

| 发现 | 裁决 |
|---|---|
| H1 fail-closed 测试在 ubuntu CI 永不执行（假绿） | **采纳并修复**：`runCapture` 新增 `opts.platform`（默认 `process.platform`），测试传 `'win32'` + `.cmd` 桩，任何平台都执行。已做跨平台反向验证：去掉守卫 → 测试变红。 |
| H2 `onMergedLine()` 无覆盖，`return true` 变异存活 | **采纳并修复**：新增 3 个用例（feature 分支沉默 / detached 在合并线报错 / detached 不在合并线沉默）。复测该变异现被抓到（2 红，此前 0）。 |
| M1 反转后丢失「规则 3 不越界」契约 | **采纳**：补 `assert.doesNotMatch(r.out, /bump the version/)`。 |
| M2 注释与实现相反 + 无 ref 的 detached fail-open | **采纳**：注释改为与实现一致；无法判定合并线的 detached HEAD 现在 `notes.push` 一条可见跳过记录，不再静默。 |
| M3 `'main'` 硬编码、无「非 main 分支沉默」用例 | **采纳**：feature 分支用例已覆盖该风险。 |
| L1 stub 退出码决定对照 | **采纳**：桩显式 `exit /b 0` 并注释原因。 |
| L3 slug 用例缺真正含 `/` 的元字符形 | **采纳**：补 `me/repo"x`、`me/repo%pwn%`、`me/repo(`、`me/repo!`。 |
| L4 缺「不误伤」正向用例 | **采纳**：新增合法名必须通过的用例。 |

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
