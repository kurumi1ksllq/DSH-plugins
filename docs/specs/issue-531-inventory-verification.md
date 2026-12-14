# issue 531 — 非单测运行期验收（t10 / verifier）

执行时间：2026-12-14 06:19–06:30 +08:00。执行者：verifier。
分支 `issue-531-inventory-full-refactor`，HEAD `45fd1a4`；工作树含 t3–t9 的未提交改动（t11 统一提交）。

## 0. 结论

**通过。相对已核可基线，新增红 = 0。**

- 四类非单测路径全部执行：真实采集器 payload（`.tmp/fixtures/inventory-full.json`）+ 真实 `apply()` 与真实路由（smoke）+ 真实 `client.js` 在 headless Chromium 中逐视图渲染与逐项操作 + 全量测试。
- 唯一无法执行的面是「运行中 DSH 实例」：宿主对**所有路径**返回 401（含 `/`），本会话无会话凭证，因此既取不到 live snapshot，也取不到运行中的 bundle 做 sha256、进不去真实 GUI。**合并为 1 条未覆盖项**，见 §7。
- `pnpm verify` 仅有 1 条红，属**版本类**（`dsh-inventory` 已改动但版本仍 0.16.2），按任务归 t11 升版消除，不判本次不通过。

## 1. 环境与 fixture

| 项 | 值 |
| --- | --- |
| 仓库 | `E:\Project-hub\DSH-plugins` |
| 分支 / HEAD | `issue-531-inventory-full-refactor` / `45fd1a4`（工作树脏，t3–t9 未提交） |
| 唯一验收 fixture | `.tmp/fixtures/inventory-full.json` |
| fixture sha256 | `b452d9804096a5dd82a327a9916700c000234080b18dde3c94da82df8c05282d`（79,898 B） |
| 来源 | `.tmp/live.json` 的字节级复制；由 `.tmp/capture-live.mjs` 调 `getSnapshot()`（真实采集器 + 真实 profile `C:\Users\admin\.dsh\profiles\desktop`）生成，点时 `2026-12-14T04:04:15+08:00` |
| 形状 | `rows 25 / packages 30 / mcp 6 / skills 34 / workspaces 1 / edges 24 / warnings 18`；`counts={"packages":30,"orphanPackages":0,"rows":25,"mcp":6,"mcpConnected":0,"skills":34,"shadowedSkills":4,"tools":0,"edges":24}` |
| 未混用 | 未使用 `.tmp/fixtures/live.json`、`t5-inventory.json`、`.tmp/live-fixture.json`、`.tmp/snap-head.json`、`.tmp/snap-next.json` |

**fixture 新鲜度（必做 6）：未变动。**
host 侧最新源码文件为 `packages/dsh-inventory/lib/shared/mcp-client.js @ 2026-12-14 04:01:42`，早于快照时刻 `04:04:15`；t9 只改 client 分片与测试。故未重新生成，sha256 未变。

派生 fixture（均由脚本从唯一 fixture 派生，未手改；用途见 §4）：

| 文件 | sha256 | 派生内容 |
| --- | --- | --- |
| `.tmp/fixtures/verify-workspaces.json` | `528c258c9ec13f9575f5a746b6da8ce4869ef67d0053f6bd2683313684fc9ce0` | `workspaceRegistryAvailable:true` + 给默认工作区声明 1 台 MCP（`codegraph`），用于列表→详情 |
| `.tmp/fixtures/verify-empty.json` | `0c10ab3a8c621af6ef156a17c46202d0fbaa5c406c05918a66c0d45a2d5c52cf` | `packages/mcp/skills` 清空，用于「真空」空态 |
| `.tmp/fixtures/verify-official.json` | `cdda882e13077396463e5dcb00b8d28fb0a5bf204f24815a0d38f7990189884d` | packages 只留 1 条官方（`@deepseek-ai/*`），用于「官方条目已隐藏」空态 |
| `.tmp/fixtures/verify-hidden-skills.json` | `539ecae9001cd9d9e9bf69e515a5ce0fa8498eb57edab31ec86bee72d39c6516` | 技能只留 3 条，用于「全部隐藏」空态 |

## 2. 必做项

### 2.1 构建一致性

```bash
node scripts/build-inventory-client.mjs --check
```

结果：**exit 0**，`client.js is up to date with 18 parts`。

### 2.2 host 真实路径（smoke：真实 apply + 真实路由）

```bash
node packages/dsh-inventory/scripts/smoke.mjs --snapshot=.tmp/fixtures/inventory-full.json
```

结果：**exit 1，12 PASS / 5 FAIL**，与已核可基线**逐条一致**（日志 `.tmp/logs/t10-smoke.log`）。

| 检查 | 结果 | 归类 |
| --- | --- | --- |
| orphan packages are really absent | PASS `orphans=[]` | |
| package facts match disk | PASS | |
| HTTP 200 | PASS `status=200` | 真实路由返回 |
| orphan detection works | PASS | |
| deferred tools computed | FAIL `deferred=0/8` | **基线固有**（离线捕获无活工具注册表） |
| bsk_* attributed to plugin | PASS | |
| tool_search attributed | FAIL `owner=undefined` | **基线固有** |
| enabled mcp servers all live | FAIL 6 个 `no-tools` | **基线固有** |
| skills scanned | PASS `skills=34` | |
| shadowed stubs detected | PASS `shadowed=4` | |
| session evidence present | FAIL `sessionEdges=0` | **基线固有** |
| cold build under 3s | PASS `1294→1310ms` | |
| agent-plane tools included | PASS `tools=8` | |
| global-plane mcp tools included | PASS | |
| tool planes reported | FAIL 只有 agent 平面 | **基线固有** |
| no secret in payload | PASS | |
| assign round-trip writes then removes | PASS `add=200 declared=["codegraph"] remove=200 left=0` | **真实 apply + 真实工作区写路径** |

**新增红：0**（5 条红与基线同名、同原因，且 `counts` 与基线一致：`mcp 6 / skills 34 / edges 91`）。

**为什么未走 HTTP 入口**：宿主会话门禁（详见 §7）。实测（端口取自本会话信息，**不写死**）：

| 请求 | 结果 |
| --- | --- |
| `http://127.0.0.1:<PORT>/inventory/snapshot` | **401**，body `unauthorized`，响应头**无** `WWW-Authenticate` |
| `http://127.0.0.1:<PORT>/` | **401** |
| `http://127.0.0.1:<PORT>/definitely-not-a-route-xyz` | **404** ← 反证：路由注册正常，鉴权在外层 |
| `http://127.0.0.1:38996/inventory/snapshot`（旧值） | `000`（连接被拒，旧端口已失效） |

### 2.3 client 真实渲染与逐项操作（headless）

全部经 `scripts/ui-harness.mjs`（真实 `client.js` + headless Edge over CDP，未触碰任何前台窗口），**exit 0、零 warning**。

| 视图 | 截图 | 关键事实 |
| --- | --- | --- |
| 总览 | `.tmp/shots/verify/overview.png` | 6 段、`classes 35`、`scroll h 2733`、工具栏 `stamp` |
| 工作区 | `.tmp/shots/verify/workspaces.png` | 列表 1 行（`打开 default-workspace`） |
| 同步 | `.tmp/shots/verify/sync.png` | 保存配置 / 读取清单 / 安装选中(0) disabled / 全选 / 发布 / 预览 |
| Web 搜索提供方 | `.tmp/shots/verify/providers.png` | 3 家、优先级 1/2/3、首行上移 disabled、末行下移 disabled |
| 提示词注入 | `.tmp/shots/verify/prompt.png` | textarea 落地 54 字符、保存提示词 |
| 凭据保险库 | `.tmp/shots/verify/credentials.png` | 2 条凭据、导出/导入/轮换/刷新 |
| 插件更新槽（`--mount plugin-update`） | `.tmp/shots/verify/plugin-update.png` | 槽内文本 `更新到 0.10.0`、按钮 enabled |

### 2.4 真实 DSH 面板

**未验证**，与 §2.2 同一原因（会话鉴权 401）。未伪报，未触碰用户浏览器 profile。

### 2.5 全量

```bash
pnpm --filter dsh-inventory run test
pnpm verify
```

- 包内测试：**764 tests / 762 pass / 0 fail / 2 skip**，exit 0（日志 `.tmp/logs/t10-tests.log`）。
- `pnpm verify`：**exit 1，仅 1 条红** —— `packages/dsh-inventory (dsh-inventory): shipped files changed since dsh-inventory@0.16.2 but the version is still 0.16.2`。其余 8 个 bundle 与 profile 链接均 `ok`。归类：**版本类，t11 升 0.17.0 后应绿**。

## 3. 逐项操作

### 3.1 三段展开 / 折叠（总览）

`.inv-section-head` 的 `aria-expanded` 与 `.inv-section-body` 存在性同步；三次点击后状态可完全还原。

```json
initial  : 插件包 true/body  MCP true/body  技能 false/no-body
toggled  : 插件包 false/no   MCP false/no   技能 true/body
restored : 插件包 true/body  MCP true/body  技能 false/no-body
```

截图：`.tmp/shots/verify/sections-toggled.png`（技能展开态）。

### 3.2 MCP 与技能开关（拦截 fetch 记录请求）

点击后发出真实 POST，body 与契约一致：

```json
{"kind":"mcp","name":"blender","enabled":false}
{"kind":"skill","name":"apple-design","enabled":false}
```

随后按 `?refresh` 重新取快照，开关回到快照真值（stub 未改 fixture，属预期）。整页文本中 `undefined` / `NaN` 计数均为 **0**。

### 3.3「显示已隐藏」只在技能面（R11）

以 `--hide-skill office` 预置隐藏集，统计 `[data-action="hiddenSkills"]`：

| 面 | 计数 | 可见 |
| --- | --- | --- |
| 总览（技能段） | 1（`显示已隐藏 1`） | 1 |
| 工作区 / 同步 / 提供方 / 提示词 / 凭据 | 0 | 0 |
| 插件更新槽 | 0（页内另有 1 个属同页隐藏面板） | 0 |

### 3.4 搜索与三种空态（R10）

| 成因 | fixture / 操作 | 段 | `data-empty` | 文案 |
| --- | --- | --- | --- | --- |
| 搜索无匹配 | 总览输入 `zzzz-no-match` | 插件包 / MCP / 技能 | `search` | `没有匹配项。`（×3） |
| 全部被隐藏 | `verify-hidden-skills` + 隐藏全部 3 条 | 技能 | `hidden` | `技能都隐藏了。技能段的「显示已隐藏」可以把它们放出来。` |
| 真的没有 | `verify-empty` | 插件包 / MCP / 技能 | `none` | `profile 没有声明插件。` / `没有配置 MCP 服务器。` / `没有发现技能。` |
| 官方被过滤 | `verify-official` | 插件包 | `hidden` | `官方条目已隐藏。` |

四组文案互不相同，`reason` 与分支一一对应。截图：`empty-{search,hidden,none,official}.png`。

### 3.5 工作区列表 → 详情 → 返回（R12）

`verify-workspaces.json` + `--view 工作区`：

- 列表：1 行，`aria-label=打开 default-workspace`。
- 点入详情：出现 `工作区列表` 返回按钮；段头 `MCP 服务器` / `技能`；列表查询词被清空（`""`）。
- 折叠态跨进出保持：详情内 `MCP 服务器` `true → false`，返回后再进入仍为 `false`。
- 返回：列表 1 行、查询词 `""`。

截图：`.tmp/shots/verify/ws-detail.png`。

### 3.6 同步表单与 busy 并发（R8 / C8）

拦截 `POST /inventory/sync/config` 并挂起：

```json
during            : 保存配置 disabled=true，posts=1，读取清单 disabled=true，安装选中 disabled=true
afterSecondClick  : posts=1（disabled 期间再点不发第二次请求）
afterRelease      : disabled=false，posts=1，notice=「配置已保存」
```

### 3.7 凭据导出 / 导入

- 点「导出」：出现 2 个 password 输入（口令 / 再输一遍）+ `导出并下载` / `取消`。
- 点「导入」：出现 textarea（`粘贴 .dsvault 文件的 JSON 内容`）+ `导入` / `取消`。
- 列表 2 条凭据不受影响。

截图：`.tmp/shots/verify/credentials-interaction.png`。

### 3.8 提供方排序、冷却与边界

- 行序 `1 Tavily / 2 Exa / 3 Firecrawl`；上移在首行 disabled，下移在末行 disabled。
- 点第二行「下移」发出 `POST /websearch-failover/api/order`，body `{"order":["exa","tavily","firecrawl"]}`；界面随后按服务端状态重排（stub 未改序，属预期）。
- 展开行含 `冷却中—`、密钥与调用统计（成功 120 / 失败 8 / 中止 0）。

截图：`.tmp/shots/verify/providers-rows.png`、`providers-interaction.png`。

### 3.9 提示词保存 disabled 逻辑（C3 重试机制的同一 load 路径）

- 初态 `保存提示词` enabled（`status === 'ready'`）。
- 点保存后立即进入 `保存中…` 且 **disabled=true**（挂起 POST）。
- 释放后出现 `已保存，新的模型请求将使用更新后的提示词。`，按钮回到 `保存提示词`。

### 3.10 并发刷新与失败重试（R1 / R2 / C1 / C2）

- 连点刷新两次 → 挂起请求数 **2**。
- 先放「新」响应（`pkg-new`）→ 界面显示新数据；再放「旧」响应（`pkg-old`）→ 界面**仍为新数据**，`pkg-old` 未出现 ⇒ 旧响应被序号守卫丢弃。
- 令下一次 `?refresh=1` 返 500 → 出现 `role=alert`：`刷新失败，显示的还是上一次的数据 (HTTP 500)` + `重试`；点重试后错误条消失、数据重新落地。

截图：`.tmp/shots/verify/refresh-error.png`。

## 4. 正确性轴 R1–R14 逐条

来源：`docs/specs/issue-531-review-correctness.md` §9（该文件把这份清单编号为 R1–R14）。

| # | 行为 | t10 处置 |
| --- | --- | --- |
| R1 | 已有数据时刷新失败要有错误面 + 重试 | **本次浏览器执行**（§3.10）：alert 文案含 `HTTP 500`，重试真的再取数 |
| R2 | 并发快照请求保留后发那次 | **本次浏览器执行**（§3.10）：逆序释放后仍是 `pkg-new` |
| R3 | 提示词读取失败可重试 | **未在浏览器复现**：常驻宿主只在挂载时 GET，页面内无法回到 error 初态（需在首帧前注入失败）。由 t9 单测 `issue-531-t9-review-fixes.test.mjs`（C3 用例）覆盖；§3.9 已验同一按钮的 disabled/文案链路 |
| R4 | 凭据手动刷新文案是「读取」不是「保存」 | **未单独执行**：需把 GET 挂起后读段内相位文案；t9 单测已断言 `credentialLoading ≠ credentialSaving`。本次 §3.7 未覆盖该相位 |
| R5 | `disabledReason` 五个取值逐条显示 | **未在浏览器逐值执行**：现有 fixture 的 34 条技能 `disabledReason` 全为 `null`，构造五值需五份派生 fixture。t9 单测逐值断言（含 `unreadable ≠ 项目级技能`） |
| R6 | `globalToggle.*===false` 时开关有可见原因 | **未执行**：真实 fixture 的 `globalToggle={mcp:true,skill:true,via:"patch"}`，需派生 false fixture。t9 单测覆盖 |
| R7 | 读失败语气与 alert 顺序契约 | **未执行**：需同时构造「段级读失败 + shell 写失败」。t9 单测覆盖，§3.10 已验单条 alert 的文案与 role |
| R8 | sync 多异步动作的 busy 归属 | **本次浏览器执行**（§3.6） |
| R9 | manager 行的 `/inventory/global` 与 `/inventory/workspace` 写路径 | **本次执行**：`.tmp/verify/r9-global.mjs` 用 tmp profile patch 跑真实路由 —— `off → 200 / via=patch / live=false / changed=true`，patch 写入 `disabled: true`；重复请求 `changed=false`；`enabled:true` 后 `disabled` 移除；未知名字 `404 没有全局 MCP 服务器 nope`；写入路径就是传入的 tmp patch（真实 profile 未被触碰）。workspace 侧由 smoke 的 `assign round-trip add=200 remove=200 left=0`（manager 行）覆盖 |
| R10 | 空态三因 + 官方隐藏 | **本次执行**（§3.4，四组 fixture） |
| R11 | 「显示已隐藏」只在技能面 | **本次执行**（§3.3，渲染断言） |
| R12 | 七个视图来回切换 / 详情折叠跨进出 | **本次执行**（§3.5 + 六视图渲染 §2.3）；`#509` 既有单测继续守住单挂载 |
| R13 | 快照 payload 字段集不漂移 | **本次执行**：`.tmp/verify/r13-fields.mjs` 以白名单断言顶层 23 键 + 8 类实体键 + counts 9 键，exit 0；首次运行即抓出两个我漏掉的可选键（`packages[].spec`、`rows[].config`），已显式加白 |
| R14 | host 警告只有中文（原样透传） | **本次执行**（§3.10）：首条 `warnings[0].message` 的文本在页面上原样出现 |

## 5. 相对基线的红/绿对比

| 项 | 基线（已核可） | 本次 | 判定 |
| --- | --- | --- | --- |
| `build --check` | 绿 | 绿 | 无变化 |
| harness 渲染 | exit 0、零 warning | exit 0、零 warning（6 视图 + 更新槽 + 12 次操作态） | 无变化 |
| smoke | 12 PASS / 5 FAIL | 12 PASS / 5 FAIL，同名同因 | **新增红 0** |
| 包内测试 | 753 / 751 / 0 / 2（t8 时点） | 764 / 762 / 0 / 2 | 只增不减，0 失败 |
| `pnpm verify` | 仅版本类红 | 仅版本类红（同一句） | 无变化 |

## 6. 最小复现

```bash
cd E:/Project-hub/DSH-plugins

# 1 构建一致性
node scripts/build-inventory-client.mjs --check

# 2 真实 apply + 真实路由（注意等号形式）
node packages/dsh-inventory/scripts/smoke.mjs --snapshot=.tmp/fixtures/inventory-full.json

# 3 逐视图渲染（--view 只认 rail 的中文 aria-label）
node scripts/ui-harness.mjs --fixture .tmp/fixtures/inventory-full.json --view 总览 --measure --json --out .tmp/shots/verify/overview.png

# 4 逐项操作（eval 版 harness，仅 .tmp 内，未改仓库脚本）
node .tmp/verify-harness.mjs --fixture .tmp/fixtures/inventory-full.json --view 总览 --eval-file .tmp/verify/s9-refresh.js --out .tmp/shots/verify/refresh-error.png

# 5 写路径 / 字段集
node .tmp/verify/r9-global.mjs
node .tmp/verify/r13-fields.mjs

# 6 全量
pnpm --filter dsh-inventory run test
pnpm verify
```

## 7. 未覆盖项（合并 1 条）

**宿主会话鉴权封死 → 运行中实例的一切读取都不可执行。** 同源覆盖 spec §5 A2 的 live snapshot 与 §5 A4 的 bundle sha256 比对 + 真实 GUI 点击。

- 证据：`/` 与 `/inventory/snapshot` 均 **401**（body `unauthorized`，无 `WWW-Authenticate`）；未注册路径 `/definitely-not-a-route-xyz` **404**（反证路由已注册、鉴权在外层）；旧端口 `38996` 已 `000`（连接被拒）。
- 端口：由宿主启动时分配，**不是常量**。本轮会话信息为 `33852`，脚本与文档一律从会话信息取，不写死。
- 旁证：`scripts/ui-harness.mjs:97-99` 的注释在本次重构之前就记录了同一现象（live route needs the GUI's session token）。
- 影响：真实 GUI 的视觉/交互与「线上 bundle 是否已是新构建」未验证；按用户铁律不重启 DSH，故也不以重启换取该面。
- 已用的替代：同一采集器 + 同一 profile 产出的完整 payload（§1），真实 `apply()` 与真实路由（§2.2），真实 `client.js` 在 headless Chromium 中的渲染与操作（§2.3、§3）。

其余三项次要限制（不影响判定）：

1. `pnpm verify` 的版本类红由 t11 升 0.17.0 消除；本报告不视为失败。
2. 派生 fixture（§1 表）是为构造空态/工作区可列出状态而裁剪的产物，已单独命名并记哈希，**未冒充**唯一全量 fixture。
3. R3–R7 未在浏览器逐条执行（原因见 §4），由 t9 的 11 条单测覆盖；这是**执行方式**的取舍，不是行为未验证。

## 8. 证据清单

- 截图目录：`.tmp/shots/verify/`（24 张，含 6 视图 + 更新槽 + 12 个操作态 + 空态四组 + 详情）
- 日志：`.tmp/logs/t10-*.log`（smoke、7 次视图渲染、12 次操作、tests、verify）
- 脚本：`.tmp/verify-harness.mjs`（上游 `scripts/ui-harness.mjs` 的副本 + `--eval-file` 钩子，**未修改仓库脚本**）、`.tmp/verify/*.js`（12 个场景）、`.tmp/verify/r9-global.mjs`、`.tmp/verify/r13-fields.mjs`、`.tmp/verify/make-fixtures.mjs`
- fixture 与派生 fixture 的 sha256 见 §1；唯一全量 fixture 的 provenance 另见 `.tmp/fixtures/inventory-full.provenance.json`
