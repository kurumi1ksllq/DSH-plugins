# issue 531 — 正确性轴 review（t8 / bug-review）

- 分支：`issue-531-inventory-full-refactor`（HEAD `45fd1a4` + t5/t6 未提交改动）
- 审查对象：host `index.js` + `lib/**`（8 域入口 + 2 shared）与 client `client/`（18 分片构建成 `client.js`）
- 只读审查：**未改任何业务代码**；探针脚本与日志只落在 `.tmp/review-531/`（未入库）
- 记录位置：本文件（按队长 2026-12-14 指令独立成文，避免与设计轴并发覆写同一 spec）
- 格式：每条 finding 含 `id` / `severity` / 位置 / 问题 / 必须怎么改，与 t7 同构

## 0. 结论摘要

| 级别 | 条数 | 出口 |
| --- | --- | --- |
| blocker | 0 | — |
| high | 3 | C1 / C2 / C3，t9 必须修 |
| medium | 5 | C4–C8，t9 逐条裁决（接受则改，不接受须写理由） |
| low | 8 | C9–C16，可与 t9 一并收，也可留债（需写进 PR） |

**判定**：本次重构的行为冻结是可信的（同一 stub ctx 的 payload 逐字节一致、快照消费面零契约漂移、`#509` 单挂载仍在、locale/样式表零新增死键）。但 spec §5.C 的三条验收里，「错误态可重试」与「busy key 与请求一一对应、快速连点不会用旧响应覆盖新状态」**当前不成立**——三条 high 全部集中在 shell 的 `load()` 状态机与提示词宿主上，且都是**既有**缺陷（`main@97c0d67` 同一段代码），不是本次重构引入。t9 若只修「重构引入」的问题，spec §5.C 无法勾选；建议按本报告的修法把它们一并关掉，并在 PR 里注明「既有缺陷，本次收口」。

三条判定的核心证据（可复跑）：

- 刷新失败静默：`.tmp/review-531/probe-state.mjs` → `A data kept: true | error text shown: false | retry shown: false`
- 旧响应覆盖新响应：同脚本 → `B final shows pkg-old (STALE overwrote newer): true | pkg-new still there: false`
- 提示词读取失败无重试：同脚本 → `C load-error text shown: true | retry button: false | dismiss: true | ... | prompt fetches: 1 -> 1`

---

## 1. 状态机（loading / ready / error）

### C1 · ✔ resolved(t9) · high · 既有 · `client/20-shell/20-panel.js:59-78`、`:334-367`、`client/30-views/10-overview.js:55`

**问题**：`load()` 每次进入都 `setStatus('loading')`，失败则 `setStatus('error')` + `setMessage(...)`；但整份 client 只有**两处**渲染 `status`：

- `status === 'loading' && data === null` → 骨架屏（`:334`）
- `status === 'error' && data === null` → 错误条 + 重试（`:353`）

于是「已有数据时刷新失败」= 数据仍在（正确）、spinner 停下（正确）、**屏幕上没有任何错误提示**，`message` 这个 state 从此再无读者。更糟的是 `status` 卡在 `'error'` 直到下一次成功：任何以 `status==='loading'` 驱动的反馈（刷新按钮 spinner，`10-overview.js:55` / `20-workspaces.js:445` / `30-sync.js:458`）在失败后不再可信。

**必须怎么改**：在 `data !== null` 的主渲染路径上补一个常驻 `Notice`（tone=danger，`dismiss` 给 `t('retry')`，`onClick: () => load(true)`），条件 `status === 'error'`；或把 `status` 拆成 `phase`（首载/刷新）与 `lastError` 两份状态。断言要能反向验证：已有数据 → 刷新失败 → 出现 `role=alert` 且文案含 `HTTP 500`，点重试重新发起 `?refresh=1`。

### C3 · ✔ resolved(t9) · high · 既有 · `client/30-views/60-prompt.js:15-68`、`client/90-locale/10-locale.js:282`

**问题**：提示词宿主的读取只在挂载 effect 里做一次（`:15-27`），失败置 `status='load-error'`。UI 只给了一个「关闭」按钮（`:103-114`），**没有重试**；关掉之后 `status='idle'`，编辑框空着、可编辑，但内容已丢。由于该组件是 shell 的常驻宿主（`20-panel.js:466-471`），切视图不会重挂载——**整场会话再也没有第二次 GET**（探针：`prompt fetches: 1 -> 1`）。而 locale 文案恰恰写着「读取当前注入文本失败，**请稍后重试**」，指了一个不存在的操作。

**必须怎么改**：把读取抽成 `reload()`（useCallback），`load-error` 的 `Notice.dismiss` 用 `{ label: t('retry'), kind: 'primary', onClick: reload }`；或在空编辑器上给一个显式「重新读取」按钮（会覆盖用户已输入内容时先确认）。回归断言：GET 失败 → 点重试 → 第二次 GET 发生且内容落地。

### C7 · ✔ resolved(t9) · medium · 既有 · `client/30-views/40-vault.js:304-316`、`:439-457`

**问题**：`reload()` 用 `setPhase(current => current === 'loading' ? 'loading' : 'busy')`，而 `phase==='busy'` 在状态区映射成 `t('credentialSaving')`（「正在保存…」，`:455-457`）。于是点凭据页的「刷新」（`:596`）→ 页面显示**正在保存**。读操作被画成写操作，用户会以为自己在写盘。

**必须怎么改**：`reload()` 单独用 `'reloading'` 相位（或加 `phaseKind: 'read' | 'write'`），状态区把它映射到 `t('credentialLoading')`；`run()` 的内部 reload 保持 `busy` 以免闪烁。断言：点刷新 → 文案是「正在读取凭据…」，不是「正在保存…」。

### 已验证正确（无需修，留证）

- **刷新不清空已有数据**：探针 A `data kept: true`；实现上 `setData` 只在成功分支执行（`:70`）。
- **首载失败可重试**：`20-panel.js:353-367` 的错误条带 `dismiss.kind='primary'` → `t('retry')`；`test/client.test.mjs:312` 已钉住。
- **空态三因不串**（本次实测，见 §附 A）：技能段三种成因分别渲染「没有匹配项。」/「技能都隐藏了。…」/「没有发现技能。」；包段「官方条目已隐藏。」也与「profile 没有声明插件。」分开。原因参数化在 `10-design/20-primitives.js:325-328`，四个调用点都显式给了 `reason`/`none`（`10-overview.js:409/428/456`、`20-workspaces.js:403/421`）。

---

## 2. 视图切换（7 个视图、常驻挂载）

### 已验证正确

- **单挂载点仍在**：`#509` 四条源码断言 + 「每个视图下四个宿主都在树里且非空」的渲染断言全绿（`test/issue-509-view-switch-remount.test.mjs`）。`20-panel.js:444-471` 里四个 `persistentHost` 仍是唯一渲染点，隐藏走 `inv-hidden` 类 + `hidden` 属性而不是 `return null`。
- **详情折叠态跨进出保持**：`detailOpen` 在 shell（`:48`、`:415`），探针 `probe-ws2.mjs` → 折叠 MCP 段 → 返回列表 → 再进入，`aria-expanded=false` 保持。
- **进入详情清空列表查询**是显式设计（`20-panel.js:379-383` + 视图头注释），探针确认 `proj` → `""`。

### C15 · ✔ resolved(t9) · low · 部分新引入 · `client/30-views/20-workspaces.js:109`、`client/20-shell/20-panel.js:379-383`

**问题**：详情页有**三个**折叠：MCP 段、技能段、以及「已全局生效的技能」折叠。前两个走 shell 的 `detailOpen`（跨进出保持），第三个是组件内 `useState`（`:109`），离开详情即丢；同一个工作区反复进出时，第三个折叠每次回到关闭。另外返回列表后列表查询词不会恢复——这一点注释已声明是有意为之（`:6-9`），但「清空」与「恢复」是两种合理选择，当前没有任何测试把选择钉住。

**必须怎么改**：把 `showGlobalSkills` 并进 `detailOpen`（加一个 `globalSkills` 键），与兄弟折叠同源；或至少在 PR 里写明「第三个折叠是会话内局部状态」并补一条测试钉住，避免以后被当成 bug 反复改。列表查询词若维持现状，补一条「进入详情 → 返回 → 查询为空」的断言。

---

## 3. 竞态（busy key 与请求一一对应）

### C2 · ✔ resolved(t9) · high · 既有 · `client/20-shell/20-panel.js:59-78`、`:313-331`

**问题**：shell 的 `load()` 没有请求序号、没有 AbortController、也没有比对「这次响应是否仍是最新一次请求」。刷新图标**从不禁用**（只换成 spinner，`:329`），所以两次 `load(true)` 并发是**用户可达**的：先发的响应后到，就会用旧快照覆盖新快照。实测（`probe-state.mjs`）：第二次响应写入 `pkg-new` 之后，第一次的 `pkg-old` 落地，界面停在 `pkg-old`。危险场景是「写入后 `load(true)`（`runGlobalAction`/`runWorkspaceAction`/`runVaultAction` 都这么收尾）+ 用户手动点刷新」：旧响应会把刚写入的状态画回去，看起来像开关失败。

**必须怎么改**：`const seq = React.useRef(0)`；`load` 开头 `const mine = ++seq.current`，成功/失败分支都先 `if (mine !== seq.current) return`；或直接 `AbortController` 取消上一次。回归断言：两次并发、逆序 resolve，界面必须保留**后发**那次的数据（把序号判断删掉即变红）。

### C8 · ✔ resolved(t9) · medium · 新引入的收敛（t6）· `client/30-views/30-sync.js:43`、`:224`、`:305-310`、`:131-170`

**问题（回答队长第 2 问，结论是「今天安全、机制不安全」）**：

- **可达性**：本面板里所有可能再发请求的控件都被 `pending = busy !== ''` 统一禁用（`:308/309/330/339/340`），所以「A 在跑时 B 被禁用」成立，**真实浏览器里无法并发**；我演示出的双提交（`probe-busy.mjs`：`D posts after second click (double submit): 2`）需要对一个 `disabled` 按钮直接调 `onClick`，**当前 UI 到不了**。
- **机制缺陷**：`busy` 是**单槽字符串**，多写者：`load()` 自己会 `setBusy('load')`，而它是在 `save`/`runApply` 的同一异步链里被 `await` 的（`:122`、`:162`）。于是 POST 还在飞时，嵌套的 `load()` 完成会先 `setBusy('')` 把**外层请求的 tag 清掉**：按钮文案从「安装中…」回退成「安装选中 (N)」（探针里 POST 飞行中 `save disabled = false`）。任何将来绕过 `pending` 的入口（键盘快捷键、程序化调用、新增的卡片内按钮）都会立刻重现「旧完成覆盖新 busy」。
- 另外 `selection` 相关按钮不检查 `pending`（`:334-338` 只查 `installable.length`），请求飞行中仍可改选。

**必须怎么改**：把 `busy` 从单槽换成**在飞集合**（`Set<tag>` 或 `Map<tag, count>`），`pending = set.size > 0`；嵌套 `load()` 用独立 tag（`'reload'`）且不覆盖外层的 `'install'/'publish'`；按钮文案取自己的 tag 是否在集合里。回归断言：POST 挂起 + 让内层/上一次 GET 完成 → `save` 仍 `disabled`，且只发生一次 POST。

### 已验证正确

- 工作区动作 / 全局开关 / 仓库动作三处：`wsBusy`、`globalBusy`、`vaultBusy` 与各自的行键一一对应，且**所有**同类开关在 `*Blocked` 时禁用（`10-overview.js:136-137`、`20-workspaces.js:119`），UI 上无法制造并发；行内 spinner 只画给命中的那一行（`:245`/`:342-343`、`20-workspaces.js:203/308`）。
- 卸载：四个宿主在面板关闭时才卸载，`Promise.then` 里的 `setState` 在 React 18+ 不再告警、不会崩；`Providers`/`CredentialVault` 的挂载读取有 `cancelled` 守卫（`50-providers.js:248-263`、`40-vault.js:319-335`）。用户触发的请求没有 abort（低风险，见 C13）。

---

## 4. 契约漂移（payload 字段全量比对）

方法：取三份真实/桩快照（`.tmp/live.json` 真实 profile 采集 79,898 B、`.tmp/live-fixture.json`、`.tmp/snap-next.json` 桩 ctx 105,123 B）建立 host 字段全集，再对 `client/**/*.js` 做字段读取扫描（脚本见 §附 B，命令 `node .tmp/review-531/top.mjs` 与 `node .tmp/review-531/table.mjs`）。

### 4.1 客户端读取、host 不返回

**0 条**。`top.mjs` 对 23 个顶层字段逐一匹配 `data?.X` / `data.X`；`table.mjs` 的逆向扫描只命中 `30-sync/50-providers/60-prompt` 里**另一条路由**的局部变量 `data`（`data.state`、`data.ok`、`data.text` 等 13 处），不是 snapshot 契约。即：**没有任何客户端读不到的字段**，快照消费面没有漂移。

### 4.2 host 返回、客户端从不读（记录在案）

顶层 12 个（`node .tmp/review-531/top.mjs`）：`profile` · `rows` · `tools` · `edges` · `toolPlanes` · `agentPlaneAgents` · `skillDeps` · `defaultWorkspaceId` · `sharedSkills` · `sharedSkillCount` · `vault` · `buildCount`。

条目级 16 个（`node .tmp/review-531/table.mjs`，下表按来源归并）：

| 字段 | host 发射点 | 客户端 |
| --- | --- | --- |
| `mcp[].disabledReason` | `lib/snapshot-service.js:223` | 未读（只用了 `toggleable`）→ 见 C5 |
| `skills[].disabledReason` | `lib/snapshot-service.js:234` | 未读 → 见 C5 |
| `skills[].modelInvocable` / `userInvocable` | `lib/snapshot-service.js:172-173` | 未读 |
| `skills[].bodyBytes` | `lib/snapshot-service.js:175` | 未读 |
| `skills[].deps.refs` | `lib/skill-deps.js:194` | 未读（用了 `deps.assets`/`missing`/`edges`） |
| `workspaces[].counts.projectSkills` / `sharedSkills` | `lib/workspaces.js:266` | 未读（客户端自己从 `installed ∪ workspace.skills` 重算）→ 见 C13 |
| `workspaces[].mcp.file` | `lib/workspaces.js:158/162/166` | 未读 |
| `counts.mcpConnected` / `shadowedSkills` / `orphanPackages` / `tools` | `lib/inventory.js:263-270` | 未读（只用了 `packages`/`mcp`/`skills`） |
| `edges[].evidence.sources` | `lib/inventory.js:204` 链 | 未读（用了 `count`/`sample`） |
| `globalToggle.via` | `lib/snapshot-service.js:210` | 未读 |
| `rows[].config` | `lib/inventory.js:161` | 未读 |

### C9 · low · 既有 · 上表

**问题**：这些字段要么是 host 内部/其它消费者（`scripts/smoke.mjs`、gate、测试）在用，要么是「同一事实的两份表示」。其中两类值得 t9 关注：①`disabledReason`（驱动 C5 的显示缺口）；②`workspaces[].counts.{projectSkills,sharedSkills}` 与客户端重算的 `workspaceSkillSummary()` 是**同一数字的两份实现**（`20-workspaces.js:25-29`），host 改口径时面板不会跟着变。payload 形状冻结，**不建议删字段**。

**必须怎么改**：不改 payload。C5 里把 `disabledReason` 用起来；`workspaces[].counts` 的二选一在视图注释里写明「客户端为准，host 字段仅供外部消费者」，并加一条以 host 数字为输入的对照断言（同一 fixture 下两边相等），把漂移变成红灯。

### C10 · ✔ resolved(t9) · low · 既有（spec 文字漂移）· `docs/specs/issue-531-inventory-full-refactor.md:24`、`index.js:125-150`、`lib/sync-routes.js:45/61/79/90`、`lib/http-routes.js:172-179`

**问题**：spec §2.1 写「更新两条路由不做 origin 校验、其余八条校验」。代码实测是**三档**：

| 路由 | origin 校验位置 | 顺序 |
| --- | --- | --- |
| `/inventory/snapshot` | 无（`guard:false`） | — |
| `/inventory/sync`、`/inventory/sync/preview` | **完全不校验**（GET，处理器里没有 `isForbiddenOrigin`） | — |
| `/inventory/workspace`、`/global`、`/vault`、`/sync/config`、`/sync/apply` | 处理器内（`workspace-assign.js:147`、`global-toggle.js:199`、`vault-routes.js:24`、`sync-routes.js:67/92`） | 方法检查**之后** |
| `/inventory/plugin-update`、`/plugin-update/apply` | 包装层（`guardedFirst`） | 方法检查**之前** |

`main@97c0d67` 与当前实现逐行一致（`git show 97c0d67:packages/dsh-inventory/lib/sync-routes.js`），所以**不是本次引入**；但 spec 的措辞会让 t9/t11 误以为有两条路由被校验过，也可能让 t11 的 PR「顺手补上」而破坏行为冻结。

**必须怎么改**：只改 spec 文字（把「更新两条不校验」改成上表的三档描述 + 「保持现状」），不动代码。若确认 `/inventory/sync*` 两条 GET 的裸奔是有意的（只读、无 token），在 spec 里写明理由；不是的话另开 issue，不要塞进 #531。

---

## 5. 显示逻辑（徽标 / 开关可操作性 / 计数）

### C5 · ✔ resolved(t9) · medium · 既有 + 本次把「原因」收进徽标 · `client/30-views/10-overview.js:213/233/265/306`、`lib/snapshot-service.js:223/234`、`test/client.test.mjs:1098`

**问题**：host 明确给出「为什么不可切换」的代码：MCP → `'no-writable-patch'`；技能 → `'vaulted' | 'runtime' | 'unreadable' | 'project-scope'`（注释还写着「so the panel never has to guess one」）。客户端一个都没读，只画两条通用徽标：「该条目无法持久化开关」/「项目级技能」。后果是**误标**：`global:true` 但文件不可读（`disabledReason:'unreadable'`）的技能会被标成「项目级技能」——一个完全错误的归因。实测（`probe-reason.mjs`）：`G row text has 项目级技能 (wrong for an unreadable GLOBAL skill): true`。另外 `client.test.mjs:1098` 的用例名写着「…and the reason」，但它只断言了通用徽标文本（`:1114/1122`），所以这条测试名本身在夸大覆盖。

**必须怎么改**：给 `disabledReason` 五个取值各一条 locale 键（zh/en 同增），`10-overview.js` 的徽标按 `item.disabledReason` 选文案（未知值回落现有通用句），`vaulted` 仍不画开关；把 `client.test.mjs:1098` 的断言改成逐 `disabledReason` 断言文案，并补 `unreadable` 用例——这样「归因错了」会变红。

### C6 · ✔ resolved(t9) · medium · 既有 · `client/30-views/10-overview.js:128-129/214/240/266/337`、`test/client.test.mjs:1130`

**问题**：当 host 报告 `globalToggle.mcp === false`（或 `skill === false`）时，**整段开关全部 disabled**（`switchable = !rowLocked && !globalMcpLocked`），但屏幕上没有任何解释：没有徽标、段 hint 里也只有 `mcpHint` + `globalHint`（「已启用的排在前面」——排序说明，与禁用无关）。实测 `probe-reason.mjs`：`G2 switch disabled: true | any reason badge for the lock: false`。`client.test.mjs:1130` 只断言「disabled」，没断言「有原因」。

**必须怎么改**：`Section` 的 `hint`（或段头 notice）在 `globalToggle.mcp === false` / `skill === false` 时替换成一句可操作的原因（例如「本机没有可写的 patch，全局开关不可用」——host 的 `globalToggle.via === null` 正是这个含义，`snapshot-service.js:207-211`）；断言：能力为 false → 段头出现该句，且开关 disabled。

### 已验证正确

- 徽标语义：`已加载`/`未安装`(orphan)/`无自身加载行`/`未激活` 的互斥分支与 host 的 `loaded`/`orphan`/`rowless`/`fiberPhase` 对齐（`10-overview.js:184-193`）；MCP `status` 四态 → 四种文案 + tone（`:202-231`）；`仅注册` 只在 `enabled !== true` 时出现（`:232`），与 host「未启用即不挂载」一致。
- 计数：段头 `count` 是**过滤后**条数（`Section` 的 `count` 来自 `packages.length`/`mcp.length`/`skills.length`），统计卡与导航轨是**预过滤** host 计数（`30-model.js:84-102`，`#516` 已钉住）；两套口径各自与它描述的列表一致，不是缺陷。工作区卡「MCP N / 技能 X/Y」与详情页取自同一集合（`20-workspaces.js:25-29/75`），实测一致。

---

## 6. locale 完整性

### 已验证正确

- **zh/en 键集合完全一致**：332 / 332，`onlyZh=0 onlyEn=0`；仓库级 `node --test test/locale-contract.test.mjs` → `tests 7 / pass 7 / fail 0`。
- **`mcpHint` 已覆盖两类行**：`client/90-locale/10-locale.js:26`（zh）与 `:365`（en）都同时写出 `@deepseek-ai/dsh-mcp-client` 与 `@deepseek-ai/dsh-mcp-manager/server`，并由 `test/issue-531-config-views.test.mjs:313-321` 钉住。
- **无硬编码用户文案**：非 locale 分片里 CJK 字符串字面量只剩 1 处，且是注释里的引号（`10-styles.js:1122`）。

### C11 · ✔ resolved(t9) · low · 既有（本次零新增）· `test/client.test.mjs:1981-1991`

**问题**：spec §5.C 写「无未使用键」，实际有 **24 个**字典键没有任何读取点，靠 `KNOWN_DEAD` 白名单豁免（该白名单与 `main@97c0d67` 完全一致，逐键比对过；测试只允许名单**收缩**）：`tab declaresBundle enabled runtimeSnap config noConfig noSkillRefs clickExpand clickCollapse wsCount wsDeclaredCount wsEnabledCount globalToggling toggleSuccess syncSaveFailed syncLoading syncManifestMeta syncGeneratedAt syncViaRaw syncViaApi syncViaGit syncSelectable syncInstallFailed syncPublishFailed`。这不是回归，但验收条款与代码事实不一致。

**必须怎么改**：二选一，写进 PR——①按名单删掉 24 个键与它们对应的白名单项（纯字典改动，测试会立刻验证）；②把 spec §5.C 改成「无**新增**未使用键，历史名单只收缩」。建议 ①，成本一条命令（删键 + 删名单行），收益是验收条款名副其实。

### C16 · low · 既有（仅记录）· `lib/snapshot-service.js:279` 等

**问题**：`warnings[].message` 是 host 端中文硬编码（如「技能引用缺失：A → B」），客户端原样渲染（`10-design/20-primitives.js:425`），因此英文界面里这些行仍是中文。属 host 侧 i18n 缺失，不在本次范围。

**必须怎么改**：不动；若要修，正确做法是 host 只回 `code`+参数、客户端翻译（会改 payload 形状，超出 #531 冻结边界）。PR 里记一句已知限制即可。

---

## 7. 死代码与重复实现

### 已验证正确

- **样式键零死键**：`S` 82 个键全部有引用（`node .tmp/review-531/dead.mjs`）。
- **CSS 类零死类**：`STYLES` 里 41 个 `.inv-*` 类全部被某个分片的 `className` 使用。
- 分片无孤儿：`scripts/client-parts.mjs` 的「未被收录即报错」规则保证 18 个分片全部进入构建（`--check` 输出 `18 parts`）。

### C12 · ✔ resolved(t9) · low · 新引入（t4 移交给视图的 ctx 面）· `client/20-shell/20-panel.js:378`、`:409-410`、`:420`

**问题**：`viewCtx.state` 里有 5 个键没有任何视图读取：`showList`、`scrolled`、`workspaceList`、`globalNotice`、`setGlobalNotice`；同时 `globalBlocked` / `vaultBlocked` 由 shell 派生后又**没有**被使用——`10-overview.js:136-137` 自己从 `globalBusy`/`vaultBusy` 重算了一遍。这是「同一派生两份」的死面，容易让后续视图以为该用 shell 的版本。

**必须怎么改**：删掉 5 个死键；`globalBlocked`/`vaultBlocked` 二选一——建议保留 shell 的派生、删掉视图里的重算，让「什么时候算 blocked」只有一处定义。

### C13 · ✔ resolved(t9) · low · 既有 · 多处

**问题（同一逻辑两份实现）**：

1. `50-providers.js:235-245`（`reload`）与 `:247-263`（挂载 effect）把「GET state → normalize → ready/error」写了两遍；`40-vault.js:304-316` 与 `:318-335` 同理（`list`+`audit` 的 `Promise.all` 两遍）。挂载那份多一个 `cancelled` 守卫，可重载那份没有——两份行为并不等价。
2. `10-overview.js:70-87` 的统计卡里 `snapshotTotals(ctx.data)` 被调用 **4 次**（每个 stat cell 一次），纯函数但每次重建对象；同一文件里 `const totals` 概念在 shell（`:375`）已经算过一次。
3. 刷新图标 + 「生成于」印章的声明写了 **3 份**：`10-overview.js:48-63`、`20-workspaces.js:439-452`（`workspaceToolbar` 已复用）、`30-sync.js:457-464`。
4. `installStyles` 有两个调用点：`99-boot/10-apply.js` 的 `ctx.effect(installStyles, ...)` 与 `20-shell/20-panel.js:208` 的 `React.useEffect(() => installStyles(), [])`。因为前者先执行、`installStyles` 幂等（`10-styles.js:1282-1292` 发现已有节点就返回 no-op 清理），面板那次**永远不会真正安装**，只会拿到一个空清理函数。

**必须怎么改**：①把挂载读取改成调用同一个 `reload()`（用 `cancelled` ref 或让 `reload` 返回 Promise 并在 effect 里忽略结果），两个视图各删一份；②`const totals = snapshotTotals(ctx.data)` 提到数组前；③抽 `snapshotChrome(ctx)` 返回 `[refreshAction, stampAction]` 给三个视图用；④删掉面板 effect（boot 已装），或反过来只留面板那次并让 boot 依赖面板——建议前者，注释写明「样式由 boot 安装，面板不重复」。

### C14 · low · 既有 · `lib/**` 14 处

**问题**：14 个 `export` 只被自身文件引用（含测试/bin/scripts 全量搜索）：`decode-session.js:ZSTD_MAGIC`、`host-env.js:pathFromBaseUrl`、`http-routes.js:wrapHandler`、`plugin-update.js:BUILD_COMMAND/writeLastOutcome`、`shared/mcp-client.js:MCP_CLIENT_MODULE/MCP_SERVER_MODULES`、`sync-apply.js:defaultRepoRoot/runPnpmInstall`、`sync-diff.js:STATUSES`、`sync-publish.js:MANIFEST_COMMIT_MESSAGE/API_BASE`、`sync-remote.js:DEFAULT_MANIFEST_PATH/HOSTS`。其中 `MCP_CLIENT_MODULE` 是 spec §8 明确要求保留的历史名，`MCP_SERVER_MODULES` 只被同文件谓词消费。

**必须怎么改**：拼「按域收口」时它们都是噪声面。除 `MCP_CLIENT_MODULE`（spec 点名保留）外，逐个去掉 `export`（改成模块内 `const`/`function`），或在该行注明「为测试/外部保留」。不改行为，一次机械改动。

---

## 8. t12 专项复核（MCP 两类行）

| 复核项 | 结论 | 证据 |
| --- | --- | --- |
| 真实 profile 下必须产出 6 条 | **成立** | profile `~/.dsh/profiles/desktop/cordis.patch.yml:161-228` 恰有 6 条 `@deepseek-ai/dsh-mcp-manager/server`（codegraph/rea/forma/qwen-image/davinci-resolve/blender），无 `dsh-mcp-client` 行、无 `servers:` 字典；`node packages/dsh-inventory/scripts/preview.mjs` → `counts.mcp: 6`、`rows: 25`、6 个 `entryId`；`.tmp/live.json`（真实采集）`mcp` 长度 6 |
| 条目形状与旧 `mcp-client` 行一致 | **成立** | `node --test packages/dsh-inventory/test/issue-531-mcp-manager-rows.test.mjs` → 2/2 通过；该用例逐键比对 `Object.keys` 与除 `entryId/server` 外全部字段 |
| 未知模块 id 不得被误判 | **成立** | 同文件第 2 条（`@deepseek-ai/dsh-tool-search`、`dsh-inventory` 行即便带 `config.serverName` 也不进 `mcp`）；谓词只在 `lib/shared/mcp-client.js:24` 一处定义，5 个消费点全部走它（`inventory.js:165`、`snapshot-service.js:285`、`mcp-declaration.js:58`、`global-toggle.js:36`、`scripts/preview.mjs:57`） |
| 全局开关不得与 `config.enabled: z.never()` 冲突 | **静态成立** | manager 行 schema 见 `.tmp/asar/.../@deepseek-ai/dsh-mcp-manager/src/server-row.ts:47-53`（`enabled: z.never()`，注释说明只能用行的 `disabled`）。host 代码里没有任何写 `config.enabled` 的路径：`writePatchEnabled` 只产出顶层 `- id:` + `disabled:`（`lib/global-patch.js:119/139-149`），manager 分支走 `manager.setPluginEnabled(entry.id, enabled)`（`lib/global-toggle.js:91-118`，host API 自有写盘）。`declarationFromConfig` 覆盖 `stdio` 与 `streamable-http` 两种 transport，与 `ServerEntrySchema`（`entry.ts` 的 `z.union(['stdio','streamable-http'])`）一致，6 条真实行全是 `stdio`+`command`，可复制 |
| **已知未覆盖（必须重述，不得当成已修）** | 未覆盖 | manager 行自身的 `servers:` 字典声明形态（每键一台、**没有独立 loader 行**）**本票不采集**：这类安装的 MCP 段仍会漏报。本机未使用该形态（profile 里无 `servers:`），代码里也没有对应分支。 |

补充一条**未被执行**的验证：真实 `/inventory/global` 对 manager 行的写盘没有跑（会改用户 live profile，审查只读）。静态链路已核：`findMcpEntry` → `pluginManager`（存在则 manager 分支，否则写 patch 覆盖）→ `invalidateSnapshot` → 回读 loader 算 `live`。风险点在于 `manager.setPluginEnabled` 对「profile patch insert 的 manager 行」是否真的落盘为 `disabled`——这属 host 侧 API，本次未做运行期取证，列入 §11 给 t10。

---

## 9. 回归面 → 交给 t10 的未覆盖验证点

按「重构触及但无对应用例」排列，每条给出**断言什么**与**怎么变红**：

| # | 行为 | 现状 | t10 要补的验证 |
| --- | --- | --- | --- |
| R1 | 已有数据时刷新失败要有错误面 + 重试（C1） | 无测试 | 数据在 + `refresh=1` 返 500 → 出现 `role=alert`、含 `HTTP 500`、点重试再发 `?refresh=1`；删掉错误条即红 |
| R2 | 并发快照请求保留后发那次（C2） | 无测试 | 两次并发、逆序 resolve → 界面保留 `pkg-new`；删序号守卫即红 |
| R3 | 提示词读取失败可重试（C3） | 无测试 | GET 500 → 点重试 → 第二次 GET 且文本落地；删重试即红 |
| R4 | 凭据手动刷新文案是「读取」不是「保存」（C7） | 无测试 | 点刷新（GET 挂起）→ 段内文案 = `credentialLoading`，≠ `credentialSaving` |
| R5 | `disabledReason` 五个取值逐条显示（C5） | 只有通用徽标断言 | 每个 reason 一条断言（含 `unreadable` ≠「项目级技能」） |
| R6 | `globalToggle.* === false` 时开关有可见原因（C6） | 只断言 disabled | 段头出现原因句 + 开关 disabled |
| R7 | 读失败的语气与 alert 顺序契约（C4） | 无测试 | 段级读失败 + shell 写失败同时存在时，`[role=alert]` 的第一个必须是写失败那条（或显式规定读失败为 `role=status`） |
| R8 | sync 多异步动作的 busy 归属（C8） | 无测试 | POST 挂起 + 旧 GET 完成 → 保存仍 disabled、POST 只发一次 |
| R9 | manager 行的 `/inventory/global` 与 `/inventory/workspace` 写路径 | 只有 smoke 跑通 assign | host-route 用例：loader 行是 `@deepseek-ai/dsh-mcp-manager/server` → `POST /inventory/global` 200 且响应 `via/ live` 符合预期；`POST /inventory/workspace` add/remove 往返成功（不写真实 profile，用 tmp patch） |
| R10 | 空态三因（搜索/隐藏/真空）与官方隐藏 | 无测试（本次仅探针） | 四组 fixture → 四句不同文案；把 `reason` 判断改错即红 |
| R11 | 「显示已隐藏」只在技能面 | 本次探针 + t5 源码断言 | 渲染断言：6 个非技能视图的工具栏里 `[data-action=hiddenSkills]` 计数为 0（详见 §附 A 的 H5） |
| R12 | 七个视图来回切换 | `#509` 已覆盖宿主存在性 | 补「详情折叠态跨进出保持」（已有探针）与「进入详情后列表查询为空」 |
| R13 | 快照 payload 未被客户端多读/少读 | 无契约测试 | 用真实快照 + 一份「已知字段集」断言 `Object.keys` 不漂移（新字段必须显式加白） |
| R14 | host 警告只有中文（C16） | 无 | 若接受现状，加一条「warnings 原样透传」的注释型断言；否则另开 issue |

---

## 10. 对队长三问的裁定

### 第 1 问：providers 读取失败用 `tone=warning` 而非 `danger` —— 正当选择还是掩盖断言脆弱？

**裁定：语义上正当，但实现上是用「语气」给「配色」打补丁，且与 vault 不一致；建议 t9 解耦，而不是维持。**

- **正当的部分**：`Notice` 把 `tone` 直接映射成 `role`（`20-primitives.js:358`：`isDanger ? 'alert' : 'status'`）。读失败是用户没主动触发的后台读取，`role=alert` 是「断言式」通告，用于用户刚刚请求的操作失败——用 `status` 更符合 ARIA 的用法，且该段的恢复入口（重试/刷新按钮）就在段内。
- **脆弱的部分**：这个语义被**测试顺序**绑住了。实测（`probe-alert.mjs`）：段级 danger 条在 DFS 里**排在 shell 的写失败条之前**（`["操作失败 (vault-down)关闭", "全局开关失败: toggle-down关闭"]`），因为常驻宿主在 `pageChildren` 里先于 `notices`（`20-panel.js:517-527`）。所以 `#508` 那类 `findNode(role=alert)` 的断言会抓到段级条 —— 现在的 warning 选择**确实**是在回避这个耦合。
- **不一致的证据**：vault 的读失败用的是 `danger`（`40-vault.js:441-452`），providers 用 `warning`（`50-providers.js:383-392`）。同类事件（live 段读取失败）两种语气、两种 role，用户和读屏器都得不到一致规则。
- **不改显示语义也不抢 alert 的正解**：给 `Notice` 加一个显式 `role` 覆盖（默认沿用现状），读失败用 `tone:'danger', role:'status'`，写失败保持默认 `alert`；同时把 `#508` 类断言从「第一个 alert」改成「第一个 alert 且文本匹配 `/boom|磁盘满/`」，或按 `data-tone="danger"` + `data-variant` 定位。这样配色与语气各自独立，测试也不再靠顺序。

### 第 2 问：`pending = busy !== ''` 在多个异步动作下是否安全？

**答**：**当前 UI 下安全，机制不安全**。所有会再发请求的控件都被 `pending` 统一禁用（含「读取清单/预览/发布/安装选中/保存」），所以真实点击无法并发；我复现出的双提交需要对 `disabled` 按钮直接调 `onClick`（`probe-busy.mjs` → `posts after second click: 2`）。真正的缺陷是 `busy` 单槽 + `load()` 在 `save`/`runApply` 的异步链内被 `await`：内层 `load()` 的 `finally` 会先把外层请求的 tag 清空，按钮文案在 POST 飞行中从「安装中…」退回「安装选中 (N)」，`save` 的 `disabled` 变回 `false`（探针实测）。结论：**改法见 C8**（在飞集合 + 各自 tag），并补一条「旧完成不得清掉新请求」的用例；只要保留单槽，任何新增入口都会重现这个问题。

### 第 3 问：client 侧是否还有对 MCP 行的硬编码假设？

**答**：**没有残留的模块 id 假设**，但有两处**行形态**假设与一处**能力**假设需要留意。

- 模块 id：`client/` 全体只在 locale `mcpHint` 里出现 `@deepseek-ai/dsh-mcp-client` / `dsh-mcp-manager/server`（`10-locale/10-locale.js:26/365`），且已同时覆盖两类；没有 `name === ...` 形式的比较，没有按行 id 前缀（`mcp-server-`）分支——`entryId` 只用作 React key 与匹配键（`10-overview.js:200`）。
- 行形态假设：①客户端把「`enabled === true` 即全局挂载」当作唯一依据（`:212/232/243`），这对两类行都成立（manager 行的开关就是 `disabled`），但**不覆盖** manager 用 `servers:` 字典声明的形态——那种安装客户端**看不到行**，会显示「没有配置 MCP 服务器」（`noMcp`），而不是「已配置但本面板不采集」。②工作区详情按 `config.serverName`/`transport` 复制声明（`lib/mcp-declaration.js:28-46`），已覆盖 `stdio` 与 `streamable-http` 两种 transport（与 manager schema 一致），没有第三种。
- 能力假设：`toggleable === false` 时徽标文案是固定句（见 C5），不看 `disabledReason`；`globalToggle.mcp === false` 时无原因（C6）。
- `config.enabled: z.never()` 约束：host 全局开关路径**没有任何**写 `config.enabled` 的代码（`writePatchEnabled` 只写 `disabled`；manager 分支交给 host API）。静态成立，运行期未取证（见 §8 与 R9）。
- **已知未覆盖重述**：manager 行用 `servers:` 字典声明、无独立 loader 行的安装形态，本票不采集；这类安装的 MCP 段仍会漏报。

---

## 附 A. 实测探针（只读，不改业务代码）

脚本在 `.tmp/review-531/`（未入库），全部用包自带 harness `packages/dsh-inventory/test/support/panel-boot.mjs` 渲染**真实 `client.js`**，stub 只有 `fetch` 与 `localStorage`：

| 脚本 | 结论 |
| --- | --- |
| `probe-state.mjs` | A 刷新失败保留数据但无错误面/无重试；B 旧响应覆盖新响应；C 提示词 load-error 无重试且不再 GET |
| `probe-busy.mjs` | D sync：旧 GET 完成后 POST 仍在飞 → 保存重新可点 → 双提交；E 凭据手动刷新显示「正在保存…」 |
| `probe-alert.mjs` | F 段级 danger 条是 DFS 第一个 `role=alert`（先于 shell 的写失败条） |
| `probe-reason.mjs` | G `unreadable` 全局技能被标成「项目级技能」；G2 能力锁定时开关 disabled 但无原因 |
| `probe-empty.mjs` | H1–H4 空态三因 + 官方隐藏四句互不串；H5 `hiddenSkills` chip 只在概览技能段 =1，其余五视图 =0 |
| `probe-ws.mjs` / `probe-ws2.mjs` | 进入详情清空列表查询；详情 MCP 折叠态跨进出保持 |

## 附 B. 字段比对可复跑命令

```bash
# 顶层字段：客户端是否读取（输出 READ / NOT READ，12 条 NOT READ）
node .tmp/review-531/top.mjs

# 条目级字段：host 发射点 + 客户端首个读取点（Markdown 表）
node .tmp/review-531/table.mjs
```

`top.mjs` 全文（不依赖其它临时文件，可直接粘进任意 `.mjs` 跑）：

```js
import fs from 'node:fs'
import path from 'node:path'
const walk = (d) => { const out = []; const go = (x) => { for (const e of fs.readdirSync(x, { withFileTypes: true })) { const p = path.join(x, e.name); if (e.isDirectory()) go(p); else if (p.endsWith('.js')) out.push(p.replace(/\\/g, '/')) } }; go(d); return out }
const files = walk('packages/dsh-inventory/client')
const src = Object.fromEntries(files.map((f) => [f, fs.readFileSync(f, 'utf8').split('\n')]))
const TOP = ['generatedAt','profile','packages','rows','mcp','skills','tools','edges','counts','warnings','toolPlanes','agentPlaneAgents','skillDeps','workspaces','globalMcp','defaultWorkspaceId','sharedSkills','sharedSkillCount','workspaceRegistryAvailable','gateServerNameSuffix','globalToggle','vault','buildCount']
for (const key of TOP) {
  const re = new RegExp(`\\b(?:ctx\\.data|data)\\s*\\??\\.\\s*${key}\\b`)
  const hits = []
  for (const [f, lines] of Object.entries(src)) lines.forEach((l, i) => { if (re.test(l)) hits.push(`${f.replace('packages/dsh-inventory/','')}:${i+1}`) })
  console.log(key.padEnd(28), hits.length ? 'READ  ' + hits.slice(0, 2).join(' ') : 'NOT READ')
}
```

gate 侧留证（本轮实测）：

```
node scripts/build-inventory-client.mjs --check      # client.js is up to date with 18 parts, exit 0
node --test packages/dsh-inventory/test/*.test.mjs   # tests 753 / pass 751 / fail 0 / skipped 2
node --test test/locale-contract.test.mjs            # tests 7 / pass 7 / fail 0
node packages/dsh-inventory/scripts/preview.mjs      # counts.mcp = 6, rows = 25（真实 profile）
```

## 附 C. 审查边界

- 未改任何业务代码、未改 spec 原文、未动 `package.json` 版本、未提交、未 push。
- `.tmp/review-531/` 全是只读探针与日志；`.tmp/live.json` 等既有采集文件未改动。
- 设计轴（t7）的间距/材质/控件同形不在本报告范围；本报告只在「视觉选择导致语义错误」时越界（C4/C5/C6）。

## t9 修复台账（correctness 轴）

逐条处置 C1–C16。状态含义同上；每条 resolved 都有对应测试，且关键七条做过"改坏实现→变红"的反向验证。

| id | 状态 | 改法 / 结论 | 证据 |
| --- | --- | --- | --- |
| C1 | resolved | 主渲染路径补常驻 Notice（tone=danger，text 含 host 状态，dismiss=重试→`load(true)`）；`status/error` 与 `data!==null` 同时成立才出现。 | issue-531-t9 C1（反向验证：把条件短路成 false → 红） |
| C2 | resolved | `load()` 加 `loadSeq` 序号，成功/失败两条分支都先 `if (mine !== seq.current) return`。 | issue-531-t9 C2（反向：删序号判断 → 旧响应覆盖 → 红） |
| C3 | resolved | 提示词读取抽成 `reload()`，挂载 effect 调它；`load-error` 的 Notice 用 `{label: 重试, kind: primary, onClick: reload}`。 | issue-531-t9 C3（反向：把 onClick 换回 setStatus(idle) → 只发一次 GET → 红） |
| C4 | resolved | Notice 支持显式 `role`；providers 读失败 = danger + role=status + 重试，写失败保持 alert；vault 同类读失败统一成同一形态。 | issue-531-t9 C4 |
| C5 | resolved | `disabledReason` 五值各一条 locale 键（zh/en 同增），徽标按它出文案，未知值回落通用句；unreadable 不再被标成项目级。 | issue-531-t9 C5（反向：标签换回通用句 → 红） |
| C6 | resolved | 能力为 false 时段 hint 换成原因（`globalToggle.via === null` 时给"没有可写的 patch"），开关仍禁用。 | issue-531-t9 C6（反向：hint 换回通用句 → 红；断言落在 MCP bar 本身） |
| C7 | resolved | `reload(read=true)` 用独立 `reloading` 相位映射到「正在读取」；写路径内部重读传 `read:false` 保持 busy。 | issue-531-t9 C7（反向：reloading 映射回 saving → 红） |
| C8 | resolved | sync 的 `busy` 单槽换成 `Map<tag, count>`（begin/end），`pending = 集合非空`、`tagBusy(tag)` 决定按钮文案；嵌套 load 用独立 tag，select-all 也在 pending 时禁用。 | issue-531-t9 C8（反向：end() 清空整个集合 → 外层 POST 期间按钮解锁 → 红） |
| C9 | recorded | host 返回、客户端不读的字段：契约漂移清单，属记录项；本票不改 payload。 | — |
| C10 | resolved(captain) | spec §2.1 的 origin 三档描述已由队长修正；代码以 issue-529-index-structure 为准，本票未动校验代码。 | issue-529-index-structure |
| C11 | resolved | 删掉 24 个历史死键（zh/en 各 24 行）并清空 KNOWN_DEAD 白名单；字典现在名副其实"无未使用键"。 | client.test 死键用例、仓库 locale-contract 7/7 |
| C12 | resolved | ctx.state 删掉视图从不读的 5 个键（showList/scrolled/workspaceList/globalNotice/setGlobalNotice）与两份重复派生（globalBlocked/vaultBlocked 只在 overview 由 busy 派生）。 | issue-531-view-contract、issue-531-config-views |
| C13 | resolved | ①providers/vault 的挂载读取改成调用同一个 reload（删第二份实现）；②统计卡 totals 提前算一次；③刷新+印章抽成 `snapshotChrome(ctx)`，三个视图共用；④删掉面板里永不生效的 installStyles effect。 | issue-531-t9、issue-531-view-contract |
| C14 | deferred(t10) | `lib/**` 14 个只被自身引用的 export：属 host 面且与 t3/t10 的域收口重叠，本票不动，留给 t10。 | — |
| C15 | resolved(documented) | 第三个折叠（已全局生效技能）保持会话内局部状态，并在代码里写清与列表查询同样的"进入即重置"约定，避免被反复当 bug 改。 | 代码注释 + issue-509 渲染断言 |
| C16 | known-limitation | warnings[].message 是 host 中文硬编码：修它要改 payload 形状（越过冻结边界），记录为已知限制。 | — |

反向验证：`.tmp/t9-reverse.cjs` 对 C1/C2/C3/C5/C6/C7/C8 逐个改坏实现并复跑对应测试，七条全部变红后还原（输出 "ALL REVERSE CHECKS RED"）。
