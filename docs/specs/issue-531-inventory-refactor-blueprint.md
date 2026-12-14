# issue 531 — dsh-inventory 重构蓝图（t2 勘察）

- 产出：t2 / recon，只写这一个文件，不动业务代码。
- 基线：分支 `issue-531-inventory-full-refactor`，`f9b59ce`（spec + `.flow`）之上；工作树相对 `f9b59ce` 干净。
- 测量口径：全部数字与行号由本次实测得到（`Get-Content` 行数、`Select-String` 定位、脚本审计 token 引用）。命令与脚本落在 `.tmp/inv-*.mjs`（`.tmp/` 已被 `.gitignore` 忽略）。
- 规模基线：host `lib/` 40 个文件 + `index.js` + `gate.js` = **9,351 行**；client `client/` 12 个分片 = **5,820 行**，构建产物 `client.js` = **5,817 行 / 265,264 字节**；共享作用域符号 **108 个**。

---

## 0. 使用说明与一处勘误（先读）

**这份文档怎么用**

| 角色 | 用哪几节 | 用法 |
| --- | --- | --- |
| t3 host-refactor | §1.8、§1.9、§5.1–§5.3 | §1.8 的 A1–A4 逐条照做；§5.3 的删除清单先 `grep` 复核再删 |
| t4 client-foundation | §2.1、§2.2、§4.1、§4.2、§5 | §2.2 的 5 条测试契约是硬约束；§4.1 是文件级迁移表 |
| t5 client-overview | §3 D1–D7、D10–D14、§4.2 | 每条缺陷的「改动点」可直接落到行 |
| t6 client-config | §3 D8–D10、§4.1（30-views/*） | 五视图搬移 + notice/表单控件合并 |
| t7/t8 review | §3 全节、§2.5、§2.6 | 缺陷清单是 review 的对照基线 |
| t9 | §5.2 的「必须同步改的测试」 | 每条行为变化都点名了要改哪个测试的哪一行 |

**勘误（`origin` 校验矩阵）**：任务书里的措辞「更新两条路由不做 origin 校验、其余八条校验」与代码实测**不一致**，按代码与测试实现会写反。实测矩阵（10 条路由）：

| 路由 | 方法 | 校验位置 | 证据 |
| --- | --- | --- | --- |
| `/inventory/snapshot` | GET | **不校验** | `index.js:145`（`guard:false`） |
| `/inventory/workspace` | POST | 处理器内 | `lib/workspace-assign.js:140` |
| `/inventory/global` | POST | 处理器内 | `lib/global-toggle.js:199` |
| `/inventory/vault` | POST | 处理器内 | `lib/vault-routes.js:24` |
| `/inventory/plugin-update` | GET | **方法检查之前**（`guardedFirst`） | `index.js:150` + `lib/http-routes.js:175` |
| `/inventory/plugin-update/apply` | POST | **方法检查之前**（`guardedFirst`） | `index.js:151` + `lib/http-routes.js:175` |
| `/inventory/sync` | GET | **不校验** | `lib/sync-routes.js:43-56` |
| `/inventory/sync/config` | GET/POST | POST 分支内（GET 分支天然无校验） | `lib/sync-routes.js:65` |
| `/inventory/sync/preview` | 无方法检查 | **不校验**（任何方法都返回预览） | `lib/sync-routes.js:77-82` |
| `/inventory/sync/apply` | POST | 处理器内 | `lib/sync-routes.js:90` |

即：**7 条校验**（其中 2 条是「方法之前」的 `guardedFirst`，5 条在处理器内），**3 条不校验**（快照、同步状态、同步预览；后者连方法都不判）。判定权威是测试与代码，不是任务书措辞：

- `test/issue-529-index-structure.test.mjs:201`：`both update routes refuse a cross-site request` → 两条更新路由**必须**拒绝跨站。
- `test/issue-529-index-structure.test.mjs:93-116`：10 条路由的注册顺序、`kind:'exact'`、总数 10。

**因此 t3 的硬要求是**：这 10 行的 `guard` / `guardedFirst` 取值与注册顺序**逐字不动**；`wrapHandler` 的语义（`guard && guardedFirst` 才在方法前拦截，见 `lib/http-routes.js:172-191`）**逐字不动**；`/inventory/sync/preview` 不判方法这一既有行为也**不动**（属行为冻结；t8 若要记 finding，记为「已知行为，不在本 issue 修复」）。

---

## 1. host 侧现状与耦合表

### 1.1 模块清单（43 个：`lib/` 40 + 三个入口）

`imports` / `exports` 为顶层语句计数（含 `export {}`）。

| 文件 | 行 | imports | exports | 职责（读代码得出） | 归属域 |
| --- | --- | --- | --- | --- | --- |
| `index.js` | 178 | 8 | 15 | 导出常量 + `name`/`inject`/`apply` + 10 条路由表 + prompt 段 | 装配 |
| `gate.js` | 288 | 5 | 3 | 第二个 bundle 入口：`planMount` → 逐 agent 挂 mcp-client fiber；`let mcpClientModule` 模块单例 | gate（**不进 lib 图**，只依赖 `lib/workspace-gate.js`） |
| `lib-prompt-inject.js` | 284 | 3 | 11 | `./prompt-inject` 子路径入口：状态文件 + `/prompt-inject/state` | prompt（**独立入口，不要并入 lib**） |
| `lib/http-routes.js` | 218 | 0 | 10 | `HttpError`/`sendJson`/`methodOf`/`queryOf`/`readBody`/`readJsonBody`/`readObjectBody`/`wrapHandler`/`registerRoutes` | **shared** |
| `lib/http-guard.js` | 35 | 0 | 1 | `isForbiddenOrigin` | **shared** |
| `lib/atomic-write.js` | 54 | 2 | 1 | `atomicWrite`（临时文件 + rename + chmod） | **shared** |
| `lib/redact.js` | 570 | 0 | 8 | 秘密/路径脱敏与扫描（`SECRET_PATTERNS` 内部） | **shared** |
| `lib/dsh-home.js` | 26 | 2 | 1 | `dshHome(env)` | **shared** |
| `lib/host-env.js` | 105 | 4 | 8 | profile/home patch 路径、可写性、`pluginManager(ctx)` | **shared** |
| `lib/spawn.mjs` | 32 | 0 | 1 | `resolveSpawn`（Windows shell 修正） | **shared** |
| `lib/snapshot-service.js` | 534 | 17 | 4 | 快照缓存 + 8 个采集器编排 + 可切换性标注 + `patchIdOf` | snapshot |
| `lib/inventory.js` | 273 | 0 | 2 | `summarizeConfig` / `buildSnapshot`（payload 组装） | snapshot |
| `lib/decode-session.js` | 137 | 2 | 5 | 会话文件解码（zstd/jsonl）+ `MAX_SESSION_BYTES` | snapshot/sessions |
| `lib/collect-sessions.js` | 123 | 0 | 1 | `collectSkillToolEvidence`（技能↔工具证据窗口） | snapshot/sessions |
| `lib/profile-packages.js` | 119 | 2 | 1 | `collectPackages`（profile 依赖 → 包行） | snapshot/packages |
| `lib/plugin-tool-index.js` | 104 | 3 | 1 | `buildPluginToolIndex`（包→工具名前缀） | snapshot/tools |
| `lib/match-tools.js` | 87 | 0 | 2 | `escapeRegExp` / `matchSkillTools` | snapshot/tools |
| `lib/tool-owners.js` | 92 | 0 | 4 | `BUILTIN_TOOLS`/`CLI_NAMES`/`mcpServerOf`/`detectDeferred` | snapshot/tools |
| `lib/scan-skills.js` | 174 | 2 | 4 | `parseFrontmatter`/`scanSkillRoots`/`SKILL_NAME`/`DEFAULT_SKILL_ROOTS` | skills |
| `lib/skill-roots.js` | 42 | 3 | 3 | `globalSkillRoots`/`skillRootsFor`/`GLOBAL_SKILL_SOURCES` | skills |
| `lib/skill-toggle.js` | 136 | 2 | 3 | `applySkillEnabled`/`isSkillDisabled`/`setSkillEnabled`（改 frontmatter 一行） | skills |
| `lib/skill-selection.js` | 110 | 1 | 2 | `planSelection`/`applySelection`（给 `bin/skill-catalog.mjs`） | skills |
| `lib/skill-deps.js` | 197 | 2 | 5 | 技能资产引用图 `extractRefs`/`resolveRef`/`inside`/`buildSkillDeps`/`attachDeps` | skills（消费方只有 snapshot） |
| `lib/workspace-gate.js` | 226 | 2 | 7 | `.dsh/mcp.json` 解析 + `planMount` + `normalizeDir`/`pathKey` | mcp |
| `lib/assign.js` | 195 | 2 | 10 | `.dsh/mcp.json` / `.dsh/skills` 读写（`assignMcp`/`removeMcp`/`assignSkill`/…） | mcp |
| `lib/mcp-declaration.js` | 90 | 4 | 4 | 已安装 MCP/技能声明视图（`installedMcp`/`installedSkillPath`/`registeredWorkspaces`） | mcp |
| `lib/global-patch.js` | 238 | 2 | 4 | `cordis.patch.yml` 行级开关（`setPatchEnabled`/`writePatchEnabled`/`patchLayerOf`/`definedIds`） | mcp |
| `lib/global-toggle.js` | 214 | 8 | 1 | `toggleGlobal`：全局开关路由（MCP 走 patch，技能走 skill-toggle） | mcp |
| `lib/workspaces.js` | 278 | 7 | 5 | 工作区枚举、技能根、`readWorkspaceMcp`、`collectWorkspaces` | workspace |
| `lib/workspace-assign.js` | 214 | 9 | 5 | 每工作区分配路由 + 链接修复（`relinkWorkspaces`） | workspace |
| `lib/vault.js` | 89 | 4 | 8 | 保险库目录/扫描/进出（`scanVault`/`moveIntoVault`/`moveOutOfVault`） | vault |
| `lib/vault-routes.js` | 76 | 7 | 1 | `changeVault` 路由 | vault |
| `lib/manifest.js` | 241 | 2 | 10 | 清单构建/解析（`buildManifest`/`parseManifest`/`entryKey`） | sync |
| `lib/fleet.js` | 240 | 0 | 11 | 多机 fleet 文档（版本 2、合并、展平） | sync |
| `lib/sync-state.js` | 227 | 6 | 7 | `plugin-sync.json` 状态（读写 + `publicState` + `let writeQueue`） | sync |
| `lib/sync-diff.js` | 303 | 2 | 5 | 能力探测 + 行差异（7 种 status） | sync |
| `lib/sync-remote.js` | 561 | 5 | 9 | 远端读取（raw/api/git clone 三条传输 + 主机解析） | sync |
| `lib/sync-publish.js` | 353 | 2 | 8 | 发布（HTTP contents API / gitee / 本地） | sync |
| `lib/sync-apply.js` | 575 | 8 | 9 | 安装/克隆/pnpm/技能复制（写入磁盘的执行层） | sync |
| `lib/sync-service.js` | 571 | 7 | 8 | `syncStatus`/`syncPreview`/`syncPublish`/`syncApply`/`syncConfigure` + `let remoteCache` | sync |
| `lib/sync-routes.js` | 120 | 9 | 5 | 4 条同步路由 + `SYNC_STATUS_TTL_MS` | sync |
| `lib/plugin-update.js` | 749 | 5 | 19 | git 探测、移动 checkout、install/build、`performUpdate`、`readLastOutcome` | update |
| `lib/plugin-update-routes.js` | 157 | 6 | 2 | 2 条更新路由（`guardedFirst`）+ 进度帧 | update |

### 1.2 import 图与 fan-in

`import` 边共 130 条（脚本统计，43 节点）。**被引用最多的 10 个模块**：

| fan-in | 模块 | 引用方 |
| --- | --- | --- |
| 10 | `lib/dsh-home.js` | host-env, plugin-update-routes, skill-roots, snapshot-service, sync-apply, sync-routes, sync-state(×2 见 1.5), vault, workspaces |
| 7 | `lib/scan-skills.js` | global-toggle, mcp-declaration, snapshot-service, sync-apply, vault-routes, vault, workspaces |
| 6 | `lib/http-routes.js` | index, global-toggle, plugin-update-routes, sync-routes, vault-routes, workspace-assign |
| 6 | `lib/snapshot-service.js` | index, global-toggle, plugin-update-routes, sync-routes, vault-routes, workspace-assign |
| 5 | `lib/http-guard.js` | index, global-toggle, sync-routes, vault-routes, workspace-assign |
| 4 | `lib/workspaces.js` | mcp-declaration, snapshot-service, vault-routes, workspace-assign |
| 4 | `lib/vault.js` | mcp-declaration, snapshot-service, sync-routes, vault-routes |
| 3 | `lib/atomic-write.js` | global-patch, skill-toggle, sync-state |
| 3 | `lib/host-env.js` | global-toggle, snapshot-service, sync-routes |
| 3 | `lib/assign.js` | mcp-declaration, workspace-assign, workspaces |

**结构性结论**：`snapshot-service` 是唯一同时「被 5 个路由/域模块 import」的聚合器；它自己又 import 17 个模块。这就是本 issue 要拆的那个 hub——不是循环，而是**聚合器被所有域依赖**（用于缓存失效与常量），导致任何采集改动都触及 5 个路由模块。

### 1.3 循环依赖：实测为 0

用 Tarjan SCC 对 43 节点跑强连通分量，**size>1 的分量为 0**（`.tmp/inv-host-graph.mjs`）。所以 t3 的验收项「grep 无循环 import」在开工时已经成立——**它是回归门禁，不是工作量**。

但存在 3 条「单向下沉」隐患，结构上离循环只差一步：

| # | 现状边 | 为什么不立刻成环 | 风险 |
| --- | --- | --- | --- |
| R1 | 5 个路由/域模块 → `snapshot-service`（`invalidateSnapshot`、`patchIdOf`、`MCP_CLIENT_MODULE`） | `snapshot-service` 目前不 import 它们 | 任何人给 snapshot 加一个「写后通知」就成环；且这 3 个名字都不属于「快照聚合」语义 |
| R2 | `workspace-assign` → `mcp-declaration` → `workspaces`/`vault`/`assign` | 方向单一下沉 | `mcp-declaration` 既读 MCP 又读技能与 vault，是 3 域交叉点 |
| R3 | `sync-routes` → 9 个模块（sync-service、sync-state、vault、snapshot-service、host-env、http-routes、http-guard、path） | 路由层是叶子 | 路由层承担了 5 个域的直取（见 1.5 C3）；任一处反向 import 即成环 |

### 1.4 模块级单例（可变模块状态）

| 状态 | 位置 | 读/写方 | 说明 |
| --- | --- | --- | --- |
| `const cache = { at, payload, builds }` | `lib/snapshot-service.js:54` | `cachedSnapshot`(483)/`getSnapshot`(507)/`invalidateSnapshot`(489) + 5 个外部失效调用 | 15s 快照缓存；`builds` 供测试判定「是否真重建」 |
| `let snapshotRefresh = null` | `lib/snapshot-service.js:58` | `getSnapshot`(512,524-530) | 强制刷新的在途去重（并发 refresh 共享一次 build） |
| `const sessionEventCache = new Map()` | `lib/snapshot-service.js:195` | `readSessionEventsCached`(198) | 会话事件缓存；**`invalidateSnapshot` 不清它**（既有行为，别改） |
| `let remoteCache = null` | `lib/sync-service.js:39` | `syncStatus`/`invalidateRemoteCache`(139) | 远端状态 TTL 缓存（30s，`sync-routes:24`） |
| `let writeQueue = Promise.resolve()` | `lib/sync-state.js:177` | `writeState`(186) | 状态文件串行写 |
| `let mcpClientModule` | `gate.js:45` | `loadMcpClient` | gate 的 mcp-client 模块缓存（gate 独立进程内单例） |
| `const updateCache = { at, state, inFlight }` | `client/97-apply.js:75` | `loadUpdateState`(78) | **客户端**10s 更新状态缓存（跨 slot 实例共享） |

判据：这 7 处是「模块即状态」。t3 只动前 3 处中与跨域有关的部分（见 A1），其余**保持原位**——它们都有明确归属，不是耦合。

### 1.5 跨域直接读写对方状态（5 条，逐条给去处）

| # | 现象 | 证据 | 处理 |
| --- | --- | --- | --- |
| C1 | 5 个域/路由模块只为「清缓存」而 import 聚合器 | `lib/global-toggle.js:18`、`lib/vault-routes.js:12`、`lib/workspace-assign.js:24`、`lib/sync-routes.js:16`、`lib/plugin-update-routes.js:24` 全部 `invalidateSnapshot` from `snapshot-service` | **A1**：把「快照容器的失效」下沉成 `lib/shared/snapshot-cache.js`，5 处改进口 shared（聚合器反向依赖 shared） |
| C2 | 开关域从聚合器借 3 个名字 | `lib/global-toggle.js:18` 同时 import `invalidateSnapshot, MCP_CLIENT_MODULE, patchIdOf` | **A1**（invalidate）+ **A2**（`patchIdOf` → `global-patch.js`）+ **A3**（`MCP_CLIENT_MODULE` → `lib/shared/mcp-client.js`） |
| C3 | 同步路由层直取 5 个域 | `lib/sync-routes.js:13-21`：sync-service + sync-state + vault(`vaultDir`) + snapshot-service + host-env + dsh-home | **A5**：`installContext`/state 读取下沉到 `lib/sync-service.js`（`syncConfigure` 已在那里），路由只留「解析请求 → 调域入口 → 返回」 |
| C4 | `dshHome` 被二次 re-export | `lib/sync-state.js:69`、`lib/vault.js:24` 都有 `export { dshHome } from './dsh-home.js'` | 删除两处 re-export，调用方直接 import `dsh-home.js`（grep 证明无人依赖这两个转发，见 §5.3 D-2） |
| C5 | 依赖图里「域的私有助手」被外部 import | `patchIdOf`（快照分类器内部）被开关域用；`MCP_CLIENT_MODULE`（行分类器常量）被开关域用 | 同 C2；判据：**常量与纯函数可以共享，状态与聚合不可共享** |

### 1.6 职责重叠（4 处）

| # | 重叠 | 证据 | 拆分建议 |
| --- | --- | --- | --- |
| O1 | `snapshot-service` = 缓存 + 采集编排 + 标注 + 会话读取 | 534 行；`collectRows`(61)/`collectTools`(89)/`listSessionFiles`(149)/`readSessionEventsCached`(198)/`collectSessionEdges`(211)/`collectSkills`(250)/`annotateToggleability`(303)/`patchIdOf`(362)/`build`(368)/`getSnapshot`(507) | A4：把会话三件（`listSessionFiles`/`readSessionEventsCached`/`collectSessionEdges` + `sessionEventCache`）搬进同域的 `lib/collect-sessions.js`（该文件已是「会话证据」归属）；`patchIdOf` 搬 A2；剩下的缓存+编排+标注同域不同文件也在 Stage B |
| O2 | `sync-service` = 状态 + 预览 + 发布 + 安装 + 配置 5 件事 | 571 行：`syncStatus`(149)/`syncPreview`(277)/`syncPublish`(331)/`syncApply`(475)/`syncConfigure`(558) | **本 issue 不拆**（行为冻结面最大、测试 14 处 import 该文件）。只做 C3 的「路由瘦身」；拆文件留给后续 issue |
| O3 | `plugin-update` = git 探测 + checkout 移动 + install + build + 结果落盘 | 749 行 / 19 个 export，是全包最大模块 | **本 issue 不拆**（`performUpdate` 时序属行为冻结）。只在 t3 记录为已知大模块 |
| O4 | MCP 声明有两条读取路径 | `lib/assign.js` 的 `readDeclaration`(62) 与 `lib/workspace-gate.js` 的 `parseDeclaration`(136) 都解析 `.dsh/mcp.json`；`lib/workspaces.js:136` 又有 `readWorkspaceMcp` | **不动**：三者输出形状不同（写入用 / 挂载计划用 / 展示用），合并是行为变化，超出本 issue |

### 1.7 `redact` 的消费面（结论：包内私有，路径不可动）

- 生产代码唯一消费方：`lib/sync-publish.js:21`（`redactForTransport` / `scanForPaths` / `scanForSecrets`）。
- 测试消费方：8 个测试文件 import `../lib/redact.js`（`issue-269-274`/`384`/`385`/`386`/`369`/`sync-redact` 等）。
- **跨包无 import**：全仓 grep `dsh-inventory/lib` 只有 `./gate` 子路径与 `plugin-update.js` 里的字符串判断（见下），没有任何包 import 本包的 `lib/redact.js`。

因此：`redact.js` 属 shared 层，但**文件名与路径必须保留**（8 个测试直接 import）。同理 `atomic-write`(1)/`http-guard`(1)/`dsh-home`(2) 都有直连测试。

> 附带发现（不改）：`lib/plugin-update.js` 的 `needsBuild(files)` 用 `file.startsWith('packages/dsh-inventory/client/')` 判定「改了要重建」——把 client 分片放进子目录**仍然命中**，所以 §4.1 的目录重排不需要动 `plugin-update.js`；但**分片必须继续留在 `client/` 前缀下**。

### 1.8 目标结构

**两段式**：Stage A 是 t3 的交付；Stage B 只作为目标形态记录，**不在 t3 执行**（理由见下）。

#### Stage A（t3 必做，文件级可执行）

```
packages/dsh-inventory/
  index.js                      # 178 行 → 目标仍 < 200：改成 import 7 个域入口 + SURFACE 表
  gate.js                       # 不动
  lib-prompt-inject.js          # 不动
  lib/
    shared/
      snapshot-cache.js         # 新增（A1）
      mcp-client.js             # 新增（A3）
    domains/                    # 新增（A5）：7 个域入口，一行一个 re-export
      snapshot.js  skills.js  mcp.js  workspace.js  vault.js  sync.js  update.js
    (其余 40 个文件原地不动)
```

| 步骤 | 动作 | 改哪些文件 | 行为变化 |
| --- | --- | --- | --- |
| **A1** | 新建 `lib/shared/snapshot-cache.js`：把 `cache`（`snapshot-service.js:54`）与 `invalidateSnapshot`（489-492）搬入；导出 `readWarm(now)` / `writeSnapshot(payload, now)` / `invalidateSnapshot()` / `CACHE_MS`。`snapshot-service.js` 改为 import 并使用；5 个失效调用方改进口 shared | 新 1 + 改 6（`snapshot-service`、`global-toggle:18`、`vault-routes:12`、`workspace-assign:24`、`sync-routes:16`、`plugin-update-routes:24`） | 无（同一对象、同一 15s 语义、`buildCount` 仍单调递增） |
| **A2** | `patchIdOf`（`snapshot-service.js:362-365`）搬进 `lib/global-patch.js`（补 export）；`snapshot-service.js` 与 `global-toggle.js` 改从 `global-patch.js` import | 改 3 | 无（纯函数） |
| **A3** | `MCP_CLIENT_MODULE`（`snapshot-service.js:45`）搬进 `lib/shared/mcp-client.js`；`snapshot-service.js`、`global-toggle.js:18` 改 import | 新 1 + 改 2 | 无（字符串常量） |
| **A4** | 会话三件搬进 `lib/collect-sessions.js`：`SESSION_FILE_LIMIT`(48)/`SESSION_WINDOW`(49)/`listSessionFiles`(149)/`sessionEventCache`(195)/`readSessionEventsCached`(198)/`collectSessionEdges`(211) | 改 2（`snapshot-service.js`、`collect-sessions.js`） | 无（同进程唯一 Map，键仍是文件路径） |
| **A5** | 新建 7 个域入口（每个 8–20 行 re-export）。**跨域 import 只允许走 `./domains/<域>.js`**；`index.js` 从 12 条 import 收到 7 条 | 新 7 + 改 `index.js`、`workspace-assign`、`vault-routes`、`sync-routes`、`global-toggle` | 无（re-export 不改语义） |
| **A6** | 删除 C4 的两处 `export { dshHome }` 转发（`sync-state.js:69`、`vault.js:24`） | 改 2（+ 受影响的调用方，见 §5.3 D-2） | 无（内部转发，无外部依赖） |

`index.js` 在 A5 后的形态（目标 < 200 行，现在 178，**不需要为行数做任何压缩**）：`import` 7 个域入口 → 保留 `SNAPSHOT_ROUTE…PLUGIN_UPDATE_APPLY_ROUTE` 10 个常量与 `SYNC_STATUS_TTL_MS`/`HttpError` 两个 re-export → 保留 `WORKSPACE_MCP_SECTION` 与 `registerPromptSection` → `SURFACE` 10 行表（`guard`/`guardedFirst` 逐字保留）→ `apply`。

> 注意：`index.js` 的 10 个路由常量是 `test/issue-529-index-structure.test.mjs` 与 `test/host-route.test.mjs` 的 import 面，**导出名不能动**。

#### Stage B（记录用，不做；理由与代价）

物理目录搬迁 `lib/<域>/*.js` 的代价实测：**130 条 import 语句分布在 75 个测试/脚本文件**（`test/*.mjs`、`test/support/*.mjs`、`scripts/*.mjs`），逐条改成 `../lib/<域>/x.js`。收益只是「目录好看」——依赖方向在 Stage A 已经由域入口固定，所以 t3 **不做**物理搬迁。若后续 issue 要做，迁移表如下（旧 → 新）：

| 旧 | 新 | 直连测试数 |
| --- | --- | --- |
| `lib/http-routes.js` | `lib/shared/http-routes.js` | 0 |
| `lib/http-guard.js` | `lib/shared/http-guard.js` | 1 |
| `lib/atomic-write.js` | `lib/shared/atomic-write.js` | 1 |
| `lib/redact.js` | `lib/shared/redact.js` | 8 |
| `lib/dsh-home.js` | `lib/shared/dsh-home.js` | 2 |
| `lib/host-env.js` | `lib/shared/host-env.js` | 0 |
| `lib/spawn.mjs` | `lib/shared/spawn.mjs` | 0 |
| `lib/snapshot-service.js` | `lib/snapshot/index.js` | 0 |
| `lib/inventory.js` | `lib/snapshot/payload.js` | 7 |
| `lib/decode-session.js` | `lib/snapshot/decode-session.js` | 4 |
| `lib/collect-sessions.js` | `lib/snapshot/collect-sessions.js` | 3 |
| `lib/profile-packages.js` | `lib/snapshot/profile-packages.js` | 1 |
| `lib/plugin-tool-index.js` | `lib/snapshot/plugin-tool-index.js` | 3 |
| `lib/match-tools.js` | `lib/snapshot/match-tools.js` | 2 |
| `lib/tool-owners.js` | `lib/snapshot/tool-owners.js` | 3 |
| `lib/scan-skills.js` | `lib/skills/scan-skills.js` | 5 |
| `lib/skill-roots.js` | `lib/skills/skill-roots.js` | 0 |
| `lib/skill-toggle.js` | `lib/skills/skill-toggle.js` | 4 |
| `lib/skill-selection.js` | `lib/skills/skill-selection.js` | 1 |
| `lib/skill-deps.js` | `lib/skills/skill-deps.js` | 2 |
| `lib/workspace-gate.js` | `lib/mcp/workspace-gate.js` | 2 |
| `lib/assign.js` | `lib/mcp/assign.js` | 3 |
| `lib/mcp-declaration.js` | `lib/mcp/mcp-declaration.js` | 0 |
| `lib/global-patch.js` | `lib/mcp/global-patch.js` | 3 |
| `lib/global-toggle.js` | `lib/mcp/global-toggle.js` | 0 |
| `lib/workspaces.js` | `lib/workspace/workspaces.js` | 4 |
| `lib/workspace-assign.js` | `lib/workspace/workspace-assign.js` | 0 |
| `lib/vault.js` | `lib/vault/vault.js` | 2 |
| `lib/vault-routes.js` | `lib/vault/vault-routes.js` | 0 |
| `lib/manifest.js` | `lib/sync/manifest.js` | 3 |
| `lib/fleet.js` | `lib/sync/fleet.js` | 5 |
| `lib/sync-state.js` | `lib/sync/sync-state.js` | 8 |
| `lib/sync-diff.js` | `lib/sync/sync-diff.js` | 6 |
| `lib/sync-remote.js` | `lib/sync/sync-remote.js` | 8 |
| `lib/sync-publish.js` | `lib/sync/sync-publish.js` | 7 |
| `lib/sync-apply.js` | `lib/sync/sync-apply.js` | 7 |
| `lib/sync-service.js` | `lib/sync/sync-service.js` | 14 |
| `lib/sync-routes.js` | `lib/sync/sync-routes.js` | 0 |
| `lib/plugin-update.js` | `lib/update/plugin-update.js` | 5 |
| `lib/plugin-update-routes.js` | `lib/update/plugin-update-routes.js` | 0 |

### 1.9 shared 层该收什么

| 收进 shared | 理由 | 边界 |
| --- | --- | --- |
| `http-routes` | 唯一的 HTTP 机制（方法/查询/body/错误/包装/注册）；6 个模块直接依赖 | 不含任何域判断（无 origin 策略、无路由名） |
| `http-guard` | 单一安全判定 `isForbiddenOrigin` | 保留函数名与语义（见 §0 勘误） |
| `atomic-write` | 唯一落盘原子性实现（3 个写方） | 不包装成「store」抽象 |
| `redact` | 唯一脱敏口径（生产 1 处 + 8 个测试） | 路径不可改（1.7） |
| `dsh-home` / `host-env` / `spawn.mjs` | 环境与进程的纯设施，10/3/2 个依赖 | 不承载域逻辑 |
| **新增** `snapshot-cache` | 唯一需要被跨域写的可变状态；下沉后聚合器不再被域依赖 | 只暴露「读热 / 写 / 失效」，不做 get-or-build |
| **新增** `mcp-client` | 跨域共享的单一常量（+ 需要的行判定谓词） | 一个 const，不做注册表 |

**shared 不该收**：`manifest`/`fleet`（sync 私有协议）、`tool-owners`（快照分类词表）、`skill-deps`（技能资产图）——它们只有单一消费域，提前上移只会制造假边界。

---

## 2. client 侧现状

### 2.1 一个作用域，108 个共享符号

12 个分片全部拼进 `window.__ModuleLoader__.load({ factory(require) { … } })` 的**同一个函数作用域**（`client/10-header.js:2-4`，收尾在 `client/99-tail.js:1-14`）。因此**每个顶层声明对所有分片可见**，语言层面无法区分「私有」与「公共」。

实测：顶层声明 **108 个**（`.tmp/inv-client-symbols.mjs`）。其中**跨分片被引用的 57 个**（下表），其余 51 个只在本分片内使用但**依然暴露在共享作用域**。

| 所有者 | 符号 | 消费方分片 |
| --- | --- | --- |
| `10-header` | `React`, `h` | 除 20-styles/55-misc 外的全部分片 |
| `10-header` | `NS`, `ROUTE`, `WORKSPACE_ROUTE`, `GLOBAL_ROUTE`, `VAULT_ROUTE` | `97-apply`(NS)、`95-panel`(5 条路由) |
| `10-header` | `SYNC_ROUTE`, `SYNC_CONFIG_ROUTE`, `SYNC_PREVIEW_ROUTE`, `SYNC_APPLY_ROUTE` | `60-sync` |
| `10-header` | `zh`, `en` | `70-vault`, `80-websearch`, `90-prompt`, `97-apply`（`t` 兜底与选择器） |
| `10-header` | `readHiddenSkills`, `writeHiddenSkills` | `95-panel` |
| `10-header` | `C`（14 色调色板） | `20-styles`, `30-shared-ui`, `60-sync`, `70-vault`, `80-websearch`, `90-prompt`, `95-panel`, `97-apply` |
| `20-styles` | `T`（9 个字体档） | `40-workspaces`, `70-vault`, `80-websearch`, `90-prompt`, `97-apply` |
| `20-styles` | `S`（**81 个键**） | 上述全部 + `10-header` |
| `20-styles` | `FONT_MONO` | `90-prompt` |
| `20-styles` | `installStyles` | `95-panel:210`, `97-apply:3`（**两个安装点**，靠 `style[data-dsh-inventory]` 去重） |
| `30-shared-ui` | `filterFor`, `isOfficialEntry`, `listed`, `isRuntimeSkill`, `sortByEnabled` | `95-panel`（+`10-header` 复用 `matches`/`listed`） |
| `30-shared-ui` | `matches` | `10-header`, `95-panel` |
| `30-shared-ui` | `workspaceSkillSet`, `workspaceSkillEnabled`, `sourceLabel` | `40-workspaces` |
| `30-shared-ui` | `activate` | `40-workspaces`, `70-vault`, `80-websearch`, `95-panel` |
| `30-shared-ui` | `NavRail` | `95-panel` |
| `30-shared-ui` | `Icon` | `20-styles`(注释), `40-workspaces`, `70-vault`, `95-panel` |
| `30-shared-ui` | `Badge`, `Switch`, `RowButton`, `RowIconButton`, `Section` | `40-workspaces`, `60-sync`, `70-vault`, `80-websearch`, `95-panel` |
| `40-workspaces` | `WorkspaceList`, `WorkspaceDetail` | `95-panel` |
| `55-misc-ui` | `edgeKindLabel`, `confidenceLabel` | `95-panel` |
| `55-misc-ui` | `syncStatusLabel`, `syncKindLabel`, `syncTone` | `60-sync` |
| `55-misc-ui` | `SidebarIcon` | `97-apply` |
| `60-sync` | `SyncPanel` | `95-panel` |
| `70-vault` | `CredentialVault` | `95-panel`, `99-tail` |
| `70-vault` | `credentialAliases` | `10-header`（字典里引用） |
| `80-websearch` | `WebSearchProviders` | `95-panel`, `99-tail` |
| `80-websearch` | `PROMPT_ROUTE` | `90-prompt` |
| `90-prompt` | `PromptInjector` | `95-panel`, `99-tail` |
| `95-panel` | `InventoryPanel` | `97-apply` |
| `97-apply` | `apply` | `99-tail` |
| `97-apply` | `PluginUpdateBadge`, `PluginUpdateAction` | `99-tail` |

**两个后果**（重构要解决的，不是审美问题）：

1. 任意分片可以读任意分片的私有量。当前真实存在的越界：`95-panel:879` 直接把技能域的 `hiddenSkills` 状态渲染进了**所有视图**的工具栏（见 D1）；`20-styles` 的 `S` 被视图按下标改（`{...S.card, padding:'14px 16px'}`，`60-sync:210`）。
2. 加载顺序由文件名数字隐式决定，而**样式对象在模块求值时就读取调色板**：`S`（`20-styles:34`）在对象字面量里引用 `C.text`/`C.secondary`，所以 `C` 必须在 `20-styles` 之前求值。这条顺序约束必须在重组后保留（见 §4.1 的硬约束 H1）。

### 2.2 构建与测试契约（5 条硬约束，重组前必须知道）

| # | 约束 | 证据 | 违反后果 |
| --- | --- | --- | --- |
| H1 | `C`（调色板）与 `T`/`FONT_MONO`/`EASE` 必须在 `S` 之前求值 | `20-styles.js:34` 的对象字面量直接读 `C.*` | `S` 里的颜色变 `undefined`，整页褪色（静默） |
| H2 | 字典必须能在**构建产物**里用 `"    const zh = {"` / `"    const en = {"` 定位，键在 **6 空格**缩进，en 块以 `"\n    }\n"` 结束 | `test/client.test.mjs:1944-1951`（读 `client.js`） | 死键检测与「zh/en 键相同」两条测试直接失败 |
| H3 | 字典所在的**源分片路径**被仓库级契约钉死 | `test/locale-contract.test.mjs:59`：`packages/dsh-inventory/client/10-header.js` | 搬动字典必须同步改这一行（t4 负责） |
| H4 | 构建脚本只扫 `client/` **一层**：`/^\d{2,}-.*\.js$/`，按数字前缀排序，`.banner.js` 单独读 | `scripts/build-inventory-client.mjs:24-28,17` | 放进子目录的分片**不会被打包**（静默漏文件） |
| H5 | 分片列表顺序必须等于数字序，且 `>=10` 个、含首个/末个 | `test/client-build.test.mjs:26-35` | 重命名/分目录不改测试就红 |
| H6 | 构建产物导出的测试钩子名不可动 | `99-tail.js:6-13`：`__webSearchProviders` / `__promptInjector` / `__credentialVault` / `__pluginUpdateAction` / `__pluginUpdateBadge` | `test/client.test.mjs` 大量单挂组件失败 |
| H7 | 班级（class）与 token 名是**测试契约**，不是实现细节：`inv-glass`/`inv-card`/`inv-section-head`/`inv-panel`/`inv-badge`/`inv-chip`/`inv-field`/`inv-inset`/`inv-primary`/`inv-switch`/`inv-seg-btn`/`inv-toast`/`inv-notice`；`--inv-radius-control:12px`、`--inv-radius-container:22px`、`--inv-radius-bar:18px`、`--inv-radius-panel:var(--inv-radius-bar)`、`--inv-radius-tab:var(--inv-radius-container)`、`--inv-rhythm` | `test/issue-528-liquid-glass.test.mjs:468-474`（每视图必需 class）、`521-591`（半径与 token）、`test/ui-detail.test.mjs:39-81`（不可聚焦 class 清单） | 设计系统重写若改名，70 条玻璃层测试全红 |

> H4 的处理是 t4 的第一个动作（见 §4.1「构建脚本改造」）：**要么扩脚本走一层子目录，要么保持扁平数字命名**。本蓝图要求**扩脚本**，因为 spec 的 `30-views/<view>.js` 形态需要目录。

### 2.3 `95-panel.js`（1001 行）职责分解

`InventoryPanel` 一个组件承担 10 件事，全部同函数体内：

| # | 职责 | 行号 | 现状问题 |
| --- | --- | --- | --- |
| 1 | 20 个 `useState`（含 4 组 busy/error/notice） | 17-59 | 视图私有状态（`wsQuery`、`detailOpen`）与全局状态（`hiddenSkills`、`wsError`）混在一个组件 |
| 2 | 4 个动作（快照读、工作区写、全局开关、保险库搬移），每个都手写「非 2xx → 解析 error 字段 → 兜底 `HTTP n`」 | 61-208 | 同一段错误解析复制 3 次（97-127 / 135-145 / 181-191） |
| 3 | 派生数据：3 张列表 + 4 个统计 + 2 个能力位 + 1 个候选集 | 356-403 | 视图数据在壳里算，视图只拿结果 |
| 4 | 工具栏（返回/标题/刷新） | 411-444 | 刷新按钮的显隐绑 `isLiveView`（409），而不是视图声明 |
| 5 | 导航轨（6 项 / 2 组，计数由 `rails` 传入） | 239-262 | — |
| 6 | 三段 chip 位 + 搜索框 + 统计卡 | 452-497, 499-512, 881-887 | **chip 不属于任何视图**（D1） |
| 7 | 三个段（插件包 / MCP / 技能），含 MCP 与技能的展开行、开关、隐藏、vault 按钮、依赖边 | 514-761 | 约 250 行 JSX 内联在壳里；MCP 行与技能行各有一份「flexWrap 头 + 展开区」 |
| 8 | 3 个「实时设置」入口行（providers / credentials / prompt） | 775-797 | 与 `Section` 长得不同（没有 `.inv-section` 包裹，D3） |
| 9 | 4 个持久挂载 host（providers / credentials / prompt / sync） | 802-838 | padding 硬编码（D6） |
| 10 | 4 个 toast/notice 块 + 页面装配 `pageChildren` | 840-999 | 四段几乎相同的 JSX（D10） |

### 2.4 私造的「样式表」：没有 `<style>`，但有 6 套局部几何 + 20 个自造 class

**结论先行**：全包只有**一个** `<style>` 注入点（`20-styles.js:1174-1185`，`installStyles`）。所以问题不是「谁私造了样式表」，而是**每个视图私造了局部样式对象与局部间距数**，同一语义有多种写法：

| 分片 | 私造内容 | 行号 |
| --- | --- | --- |
| `70-vault` | `CREDENTIAL_INPUT`（自称「S.field + padding」，实际 `S.field` 不存在，见 D8）；保险库卡片 `padding:'10px 14px 16px'`、审计卡 `'6px 16px 10px'`、段头 `'8px 0 6px'`、行 `'6px 0'` | 66-70, 569, 616-617, 628 |
| `60-sync` | 局部 `field()` 工厂（每个输入一个内联样式，`height:34px; padding:'0 10px'; fontSize:14px`）；配置卡 `padding:'14px 16px'`、动作卡 `'12px 16px'`、列表壳 `'0 16px 24px'` | 193-206, 210, 342, 407 |
| `80-websearch` | `ProviderBar`（轨道/填充两条内联）、`ProviderField`（标签+值两列）、卡片 `'10px 14px 16px'`、格 `'10px 12px'` | 203-228, 503, 519, 528 |
| `90-prompt` | `inv-inset` 壳 + textarea 整段内联（180px 高、mono、行高 1.6） | 87-99, 116 |
| `40-workspaces` | 列表壳 `paddingTop:'8px'`、行头 `gap:'8px'`（不换行）、折叠头 `inv-btn inv-fold-header` | 13, 49, 280 |
| `97-apply` | 内联胶囊徽章（`height:20px; padding:'0 8px'; borderRadius:'999px'`）——与 `Badge` 同语义两套实现（D9） | 143-153 |

**自造 class（不在设计系统里定义、由视图自己决定语义）**：`inv-provider-fill`(`80-websearch:209`)、`inv-rank`(`80-websearch:458`)、`inv-inset`(`90-prompt:87`/`80-websearch:519`)、`inv-field`/`inv-textarea`(`70-vault`/`90-prompt`)、`inv-ctrl`、`inv-link`、`inv-hide`、`inv-seg-btn`（`inv-chip` 的别名，`60-sync:272`/`97-apply:234`）、`inv-fold-header`、`inv-row`、`inv-section`。

### 2.5 token 引用审计（实测）

| 发现 | 证据 | 影响 |
| --- | --- | --- |
| **`S.field` 从未定义**却被展开 5 次 | 定义不存在（`S` 81 键，无 `field`）；引用：`70-vault.js:65,67`、`60-sync.js:200,223`、`90-prompt.js:91` | `{...undefined}` 静默无操作 → 同步/凭据/提示词的输入框**没有 token 几何**，只剩各分片自己的 `height/padding`；`70-vault.js:64-65` 的注释还在声称「surface 是 S.field」 |
| **`S.insetCard` 从未定义**却被展开 2 次 | 引用：`80-websearch.js:519`、`90-prompt.js:87` | 同上；`inv-inset` 的几何完全靠 class |
| `C.base` / `C.invertedFill` / `C.invertedText` 定义后无人引用 | `10-header.js:713` 起的调色板 | 死 token（删除候选，见 §5.3 D-4） |
| `S.boxSizing` / `S.width` / `S.color` / `S.font` | 审计脚本把它们当 `S` 的键，实际是 `S.root` 内部字段 | 误报，不是缺陷 |

### 2.6 现有测试契约索引（改 UI 前先看这张表）

| 测试 | 钉死什么 | 涉及本案 |
| --- | --- | --- |
| `test/issue-528-liquid-glass.test.mjs`（9 条，38.7KB） | 平面页面；玻璃 6 层阴影；**16px 节奏**（347-375）；**每视图无内联圆角/无未上材质控件/无裸文字**（389-513）；半径刻度（515-592）；控件材质（594-686）；亮度契约（687-） | D3/D5/D6/D7 的验收基准；`347-375` 只检查 `marginTop`/`paddingTop` 且要求 `>=3` 处等于 `16px` |
| `test/ui-detail.test.mjs`（22.8KB） | 可聚焦性白名单（39-81）；`CSS_OWNED` class（84）；骨架/旋转子/折叠箭头等视觉细节 | 新增 primitive 必须登记进 `NON_FOCUSABLE`（若是容器） |
| `test/client.test.mjs`（123KB） | 字典死键（1941-1978）；隐藏技能 chip 行为（982-1026）；各视图文案与交互 | **982-1026 把 D1 的缺陷写进了断言**（见 D1 的「必须改的测试」） |
| `test/client-build.test.mjs` | 产物与分片逐字节一致；分片 >= 10 且数字序 | H4/H5 |
| `test/locale-contract.test.mjs`（仓库根） | 字典源文件路径 | H3 |
| `test/issue-529-index-structure.test.mjs` | 10 路由顺序/kind、快照缓存语义、方法先于 body、两条更新路由跨站 403 | §0 勘误 |
| `test/issue-509-view-switch-remount.test.mjs` | 4 个实时组件单挂载点 | §4.1 的 host 位置 |
| `test/issue-515/516/518/519/511/512/513/*` | 隐藏技能剪枝、统计口径、死代码、notice 可关闭、busy 反馈、刷新反馈、notice 自动清除 | §5.2 行为变化必须逐条复核 |

---

## 3. UI 缺陷清单（每条：现状 → 应该是什么 → 改动点）

> 编号 D1–D14。每条都给 `文件:行`；「必须改的测试」只列会被判定为行为变化的那些。

### D1 「显示已隐藏」chip 出现在无关视图（用户点名）

- **现状**：`client/95-panel.js:879`
  `h('div', { style: S.controls }, view === 'global' ? officialToggle : null, hiddenSkillsChip, isLiveView ? null : stamp)`
  → `officialToggle` 有 `view === 'global'` 守卫，`hiddenSkillsChip` **没有**。chip 定义在 `465-479`，内容 `${t('showHiddenSkills')} ${hiddenSkills.length}`。于是 `workspaces` / `workspace` / `sync` 三个视图的工具栏都带着它；`sync` 页与技能毫无关系。
  同一行的邻居都能看出这种不一致：搜索框按视图切换占位符（`880-886`），统计卡只在 `global` 出现（`887`），只有 chip 是无条件。
- **应该**：chip 属于「有技能列表的视图」：总览的**技能段工具位**与工作区详情的**技能段工具位**。工具栏（`S.controls`）只承载当前视图声明的东西。判定标准（spec §4.1）：切到工作区列表 / 同步 / 配置三视图时，工具栏里不存在该 chip。
- **改动点**：
  1. `95-panel.js:879` 删除 `hiddenSkillsChip` 一元；chip 由技能段自己渲染（总览：`Section` 的 `hint` 右侧或段内首行；详情：`WorkspaceDetail` 的技能折叠头右侧）。
  2. 需要 `hiddenSkills`/`showHiddenSkills`/`setShowHiddenSkills` 的地方从壳的 ctx 注入，不再靠闭包。
  3. 技能段空态判定（`95-panel.js:618`）与工作区详情空态（`40-workspaces.js:358`）统一走同一 helper。
- **必须改的测试**：`test/client.test.mjs:1011-1026`（`a skill hidden on the overview is hidden on the workspace page too`）最后一步断言「回到工作区列表时 chip 仍在」——**这条断言就是缺陷本身**。改法：把最终断言移到「工作区详情」或「总览技能段」，并**新增**一条反向断言：切到工作区列表 / 同步 / 配置时工具栏不含 `显示已隐藏`。`test/issue-515-hidden-skill-prune.test.mjs:47,59` 与 `test/client.test.mjs:999,1007` 只断言「有隐藏项时存在 / 无隐藏项时不存在」，**不需要改**（chip 仍在总览）。

### D2 「显示官方条目」chip 的位置与顺序不稳定

- **现状**：`95-panel.js:452-463` 构造，`879` 只在 `global` 渲染。但同一行里 `stamp`（`446-450`，`marginLeft:'auto'`，`S.stamp`）也在这里 → chip 渲染时 `stamp` 被推到右边，chip 消失时右移；`S.controls` 用 `gap:'10px'` + `flexWrap:'wrap'`（`20-styles.js:126`），窄宽下 chip 与 stamp 换行顺序不固定。
- **应该**：工具栏 = 左对齐动作组（按声明顺序）+ 右对齐时间戳，两组各自不换行；窄宽时动作组换行、时间戳留在右上。
- **改动点**：`S.controls` 改成两个子容器（`marginLeft:auto` 只给右侧组）；`Toolbar` primitive 负责这个布局（§4.3），视图只交 `actions[]`。

### D3 段头与展开面板的间距失当（用户点名）

- **现状**：三条规则互相打架，实测叠加：
  1. `.inv-section { margin-block-start: var(--inv-rhythm) }`（`20-styles.js:1052-1056`，`--inv-rhythm:16px` 见 `633`）→ 段与段之间 16px。
  2. `.inv-section-body { margin-block-start: var(--inv-rhythm) }`（`1058`）→ 段头到面板本该 16px。
  3. `.inv-section .inv-section-body { margin-block-start: 8px !important }`（**`1062`**）→ 把 2 覆盖成 8px。
  4. 而段头自己又带内联 `marginTop:'16px'`（`20-styles.js:229` 的 `S.sectionHead`，被 `30-shared-ui.js:212` 使用）。`.inv-section` 是 `display:flex; flex-direction:column`，**flex 容器的子元素外边距不折叠**，所以「段间距 = 16（wrapper）+ 16（段头内联）= 32px」，而「段头→面板 = 8px」。这就是「MCP 服务器」按钮与展开区之间那点间距显得不合理、且与其它卡片不同源的根因。
  5. 三个「实时设置」入口行（`95-panel.js:775-791`）用同一个 `S.sectionHead`，但**外面没有 `.inv-section` 包裹**（`778` 是裸 div）→ 这 3 行的段间距是 16px，与 `Section` 的 32px 不一致。
- **应该**：段头→面板 8px（一组），段与段 16px（一组之间），**由同一个刻度产生且只有一处定义**；`Section` 与 `liveSectionRow` 用同一外壳。
- **改动点**：
  1. 删 `20-styles.js:1062` 的 `!important` 覆盖；把「组内 8px / 组间 16px」写成 `SPACE` 两档（`10-design/tokens.js` 的 `SPACE.group=8`、`SPACE.section=16`）。
  2. 删 `S.sectionHead` 的 `marginTop:'16px'`（`20-styles.js:229`），间距只由 `.inv-section` 的 `margin-block-start` 提供——**这是去掉「32px」的唯一办法**。
  3. `liveSectionRow`（`95-panel.js:775-791`）改用新的 `Section`-同族外壳（或直接用 `Section` 的 `variant:'link'`），消除第三条外形。
  4. 验收：`test/issue-528-liquid-glass.test.mjs:347-375` 的 `GAP='16px'` 断言依赖「至少 3 处内联 `marginTop/paddingTop` 等于 16px」。**去掉内联 margin 后该断言会红**，必须在 t9 改成「页面列的 `gap` 为 `SPACE.section`」的等价断言（意图不变：只有一个节奏值）。这条列入 §5.2 行为变化。

### D4 注意事项块与其他控件不统一（用户点名）

- **现状**：`client/95-panel.js:888-900`
  ```
  view === 'global' && warnings.length > 0
    ? h('div', { style: { ...S.warn, marginTop: '14px' } }, Icon(alert), h('div', { gap:'2px' }, strong(t('warnings')), ...warnings.slice(0,8).map(...)))
  ```
  - `S.warn`（`20-styles.js:394-403`）：`padding:'12px 14px'`、`border 1px color-mix(amber 26%)`、`background color-mix(amber 12% + layer2)`、`...T.caption`、`flexShrink:0` —— 第三套材质（既不是 `.inv-glass` 的玻璃，也不是 `.inv-notice`/`.inv-toast` 的共享 body），圆角来自哪里都没写（靠 `.inv-toast/.inv-notice` 那条规则家族之外的默认值）。
  - `marginTop:'14px'`：与 `--inv-rhythm:16px` 不同源（14 是唯一一个 14）。
  - `slice(0, 8)`：**8 条之后静默截断**，不告诉用户「还有 N 条」。
  - 结构：`strong` + 平铺 `div`，不是列表；每条没有 code/级别/来源，长消息无换行策略。
  - 与错误条互不同源：`S.errorBox`（`404-414`）是另一套 `padding:'12px 14px'` + 自己的 tint。
- **应该**：`Notice` 一个 primitive（`tone: info|warning|danger|success`），与卡片内其它控件同形（同高度节奏、同 `SPACE` 内边距、同圆角 token）；标题 + **逐条列表**（`ul > li`）；超出 `limit` 时给「还有 N 条」并可展开；`marginTop` 由父级 `gap` 决定，不在块上写。
- **改动点**：`95-panel.js:888-900` 换 `Notice`；`20-styles.js:394-403`（`S.warn`）与 `404-414`（`S.errorBox`）合并为 `S.notice` 的 tone 变体；截断逻辑移到 `Notice`（`limit` prop + 计数后缀，新增 2 个 locale 键）。

### D5 stats / controls / hero 各自硬编码间距与 max-width

- **现状**（全在 `20-styles.js`，视图里靠 `{...S.card, ...S.stats}` 拼接）：
  | 元素 | 硬编码 | 行 |
  | --- | --- | --- |
  | 页面列 | `maxWidth:'820px'`, `padding:'4px 20px 40px'` | `107-116` |
  | hero | `gap:'8px'`, `padding:'16px 0 0'` | `120` |
  | 副标题 | `maxWidth:'64ch'`, `lineHeight:1.5` | `122` |
  | controls | `gap:'10px'` | `126` |
  | 搜索壳 | `marginTop:'16px'`, `height:'40px'`, `padding:'0 12px'` | `181-191` |
  | 统计卡 | `gridTemplateColumns:'repeat(auto-fit, minmax(104px,1fr))'`, `gap:0` | `208-213` |
  | 统计格 | `padding:'12px 16px'` | `214` |
  | 段头 | `padding:'12px'`, `marginTop:'16px'` | `228-229` |
  | toast | `width:'min(720px, calc(100% - 24px))'`, `margin:'16px auto 0'` | `425-426` |
  | notice | `margin:'10px auto 0'`, `padding:'6px 12px'` | `461-462` |
  - 附带注释漂移：`95-panel.js:841` 写「fixed 780px list width on purpose」，实际 `S.page.maxWidth` 是 **820px**（`20-styles.js:109`）。
- **应该**：一个 `SPACE` 刻度（4 基数：4/8/12/16/24/32）+ 一个 `WIDTH.page`（820 或 780，**只在一处定义并改掉那条注释**）；`stats` 的格子与 `card` 的内边距共用 `SPACE.md`；`toast` 宽度用 `min(WIDTH.toast, 100% - SPACE.lg*2)`。
- **改动点**：`20-styles.js` 顶部新增 `const SPACE = { xs:4, sm:8, md:12, lg:16, xl:24, xxl:32 }` 与 `WIDTH`，`T` 保持不变；逐条替换上表；`95-panel.js:841-842` 注释与 `S.page` 对齐。

### D6 持久挂载 host 的 padding 硬编码

- **现状**：`client/95-panel.js:821-831`
  `style: visible ? { display:'flex', flexDirection:'column', gap:'12px', paddingTop:'12px', paddingBottom:'28px' } : { display:'none' }`
  - `12/28` 两个数不在任何刻度里；`28` 是这个文件唯一的 28。
  - 隐藏用 `{display:'none'}` + `hidden` + `aria-hidden` 三重（可见性状态用内联样式表达，而不是 class）。
  - 四个 host 的 `gap` 与页面列 `S.page` 的间距策略不同源（页面列没有 `gap`，靠每个块的 `marginTop`）。
- **应该**：host 只负责「常驻 + 显隐」，间距由页面列的 `gap` 提供（与 D3/D5 同源）；`display:none` 换成已登记的 class（`inv-hidden`），便于测试与主题覆盖。
- **改动点**：`95-panel.js:828` 删 `paddingTop/paddingBottom/gap`；`20-styles.js` 加 `.inv-hidden{display:none}`；`ui-detail.test.mjs` 的 `NON_FOCUSABLE` 若涉新 class 同步登记。

### D7 行内控件顺序与换行策略在不同段落不一致

- **现状**：
  | 位置 | 布局 | 行 |
  | --- | --- | --- |
  | MCP 行头 | `flexWrap:'wrap'`, `gap:'10px'` | `95-panel.js:575` |
  | 技能行头 | `flexWrap:'wrap'`, `gap:'10px'` | `95-panel.js:659` |
  | 工作区列表行 | `gap:'8px'`, **不换行** | `40-workspaces.js:49` |
  | 凭据行动作组 | `gap:'8px'`, wrap | `70-vault.js:184,232,283` |
  | 提供方行头 | `gap:'10px'`, **不换行** | `80-websearch.js:454` |
  | 提供方格 | `gap:'6px'` | `80-websearch.js:464` |
  | 同步动作行 | `gap:'10px'`, wrap | `60-sync.js:214,233,239,245,255` |
  | 提示词动作行 | `gap:'10px'`, wrap | `90-prompt.js:116` |
  | 更新动作 | `gap:'8px'` | `97-apply.js:229` |
  | 展开区 | `gap:'6px'`, `padding:'2px 0 2px 26px'` | `95-panel.js:718` |
  - 顺序也不一致：MCP 行是「箭头 → 主体 → 状态/工具数/传输/来源徽章 → 开关 → 旋转子」；技能行是「箭头 → 主体（名字+来源+范围）→ 资产/边数徽章 → vault 按钮 **或** 开关 → vault-in 按钮 → 两个旋转子 → 隐藏按钮」；凭据行是「名字 → 掩码 → 动作组」。同一类「行 + 右侧控件」三种顺序。
- **应该**：`ListRow` primitive 固定插槽：`leading`(箭头/图标) → `main`(标题+副行) → `meta`(徽章组，可换行但组内 `SPACE.xs`) → `trailing`(开关/按钮，永不换行，顺序 `primary → secondary → icon`)。换行只发生在 `meta` 内部。
- **改动点**：上述 10 处改用 `ListRow`；`gap` 全走 `SPACE`（`meta` 内 4，块间 8/12/16）。

### D8 `S.field` / `S.insetCard` 未定义（静默退化）

- **现状**：见 §2.5。`70-vault.js:64-70` 的注释说「surface 是 `S.field`」，但 `S` 里没有 `field` → `...S.field` 展开 `undefined`，输入框只剩各分片自己的 `padding/fontSize`；`60-sync.js:200,223`、`90-prompt.js:91` 同理；`80-websearch.js:519`、`90-prompt.js:87` 的 `...S.insetCard` 同样为空。
- **应该**：`field` 与 `insetCard` **在 token 层真实存在**（`10-design/styles.js` 的 `S.field` / `S.insetCard`），或者引用点全部删除。二选一，不能两者都不做。
- **改动点**：在 `S` 中补 `field`（`height:36`、`padding:'0 SPACE.md'`、`borderRadius: RADIUS.control`、`boxSizing:'border-box'`）与 `insetCard`（`borderRadius: RADIUS.control`、`padding: SPACE.md`）；`70-vault.js:64-65` 的注释改为实际机制。

### D9 同一语义两种实现：`Badge` vs 内联胶囊

- **现状**：`30-shared-ui.js:189-198` 的 `Badge`（class `inv-badge`，走 token 与材质）与 `97-apply.js:140-155` 的内联 `span`（`height:20px; padding:'0 8px'; borderRadius:'999px'; background:C.fill`）——后者是**插件详情页的「可更新」标签**，与面板里的徽章不是同一形状（20 vs 24 高、胶囊 vs 12px 圆角），且 `borderRadius:'999px'` 内联，绕过了 `--inv-radius-control`（`test/issue-528:550-557` 要求胶囊只出现在开关上；该测试只遍历面板树，所以没抓到）。
- **改动点**：`97-apply.js:140-155` 改用 `Badge`（`tone:'info'` + 自定义高度档）。注意该组件挂在 `plugins.detail.badge` slot，属于**插件页**而非面板，样式表已全局注入（`97-apply.js:3`），所以可以直接用。

### D10 四段几乎相同的 toast/notice JSX

- **现状**：`95-panel.js:947-994` 四块：`wsError`(alert) / `globalError`(alert) / `globalNotice`(status) / `vaultError`(alert)。四块的差别只有：图标有无、文案前缀、关闭回调。另外 `70-vault.js:720` 自己拼了一个 `{...S.notice, display:'flex', alignItems:'center', gap:'8px'}` 的 status 条；`90-prompt.js:58-79` 用 `S.feedback` 行内拼接 5 种状态文字。
- **应该**：`Notice` 一个实现（tone + 可选 dismiss + 可选图标 + 单行/多行两种排版），`Toast` 与 `Notice` 共享 body（`20-styles.js:842-851` 已有共享 body 规则，保留）。`S.feedback` 作为 `Notice` 的 `inline` 变体。
- **改动点**：`95-panel.js:947-994` 四块 → 四个 `Notice`；`70-vault.js:720`、`90-prompt.js:58-79` 同改；`S.toast`/`S.notice`/`S.warn`/`S.errorBox`/`S.feedback` 五个键收敛为 `S.notice`（+ `S.noticeInline`）。

### D11 locale 缺键：`t('noTools')` 没有词条

- **现状**：`95-panel.js:604` 在「MCP 服务器已展开但 0 个工具」时调用 `t('noTools')`；字典里只有 `statusNoTools`（`10-header.js:72` / `:407`），**没有 `noTools`** → 该处渲染的是键名或空串（`ctx.locale.bind` 的缺键行为），正是 spec §5.C「无 `undefined` 文案」的违例。现有死键测试只检查「字典里的键有没有人用」，**不检查「用的键在不在字典里」**，所以长期没被抓到。
- **应该**：补 `noTools`（zh/en），并补一条反向测试：源码里所有 `t('literal')` 的 literal 必须在字典中（动态拼接的 `source_${...}` 走白名单前缀）。
- **改动点**：`10-header.js` 加 2 行；`test/client.test.mjs` 加断言（放在 1941 那条测试旁边）。

### D12 空态三成因在「工作区详情」缺一路

- **现状**：总览三处都做了三态判定：`95-panel.js:519`（`q>0 ? emptySearch : hiddenPackages>0 ? officialHidden : noPackages`）、`544`（`q>0 ? emptySearch : noMcp`）、`618`（`q>0 ? emptySearch : hiddenSkills 且未展开 ? hiddenSkillsEmpty : noSkills`）。工作区详情只有两态：`40-workspaces.js:358`（`q>0 ? emptySearch : (hidden 且未 showHidden) ? hiddenSkillsEmpty : noSkills`）——它没有「官方条目」概念（正确），但 `:27` 的列表过滤用 `showHiddenSkills`，而 D1 之后工作区列表不再有 chip → 列表侧永远拿不到 `showHiddenSkills=true`，隐藏技能在列表里的计数会与详情页不一致。
- **应该**：列表页不依赖 `showHiddenSkills`（隐藏项按「不显示、但计入 count」处理，与详情页同口径）；空态只保留 `q>0` 与「全部被隐藏」两因，文案与详情页共用。
- **改动点**：`40-workspaces.js:27` 去掉 `showHiddenSkills` 依赖，改用一个 `visibleSkills(set, hidden)` helper（放 `30-shared-ui`），三处空态共用。

### D13 注释与实现漂移（宽度、间距、材质各一处）

| 现状 | 位置 | 实际 |
| --- | --- | --- |
| 「fixed 780px list width on purpose」 | `95-panel.js:841-842` | `S.page.maxWidth = 820px`（`20-styles.js:109`） |
| 「the field surface … is `S.field`」 | `70-vault.js:64-65` | `S.field` 不存在（D8） |
| 「the bar and the pane are ONE group … 8px inside, 16px between groups」 | `20-styles.js:1059-1061` | 段头内联 `marginTop:16px` 让实际是 32px（D3） |

- **应该**：这三处注释在 t5/t6 改代码时同步改成事实描述；review（t7）把「注释与实现不一致」记为 finding 类别。

### D14 刷新按钮的显隐靠「视图枚举」而非「视图能力」

- **现状**：`95-panel.js:427-443`：`isLiveView`（`409`）= `providers|prompt|credentials` → 这三视图不渲染刷新；但 `sync` 视图**有**自己的刷新（`SyncPanel` 的 `load`，`60-sync.js:28`）与 `onReloadSnapshot`（`95-panel.js:837`）。于是「能不能刷新」这件事有三套来源：壳的枚举、`SyncPanel` 的按钮、以及工作区视图的 `load(true)`（`95-panel.js:437` 无条件绑 `load`）。
- **应该**：刷新是一个**视图动作**（声明式），壳只渲染 `actions[]`；某视图不声明就没有。
- **改动点**：`95-panel.js:409` 的 `isLiveView` 与 `427-443` 的守卫改为 §4.2 的 `actions` 机制；`60-sync` 把自己那个刷新按钮改为声明（或保持面板内按钮并显式声明「工具栏不提供刷新」，二选一并写进注释）。

---

## 4. 目标架构

### 4.1 client 目录重排与文件迁移表

**构建脚本改造（t4 第一个动作，因为 H4/H5）**

`scripts/build-inventory-client.mjs` 现在只 `readdirSync(partsDir)` 取一层。改为「一层目录 + 目录内文件」：

```
排序键 = 目录数字前缀 → 文件数字前缀
允许形态：
  client/<NN>-<name>.js            （不需要目录的分片，如 99-tail.js）
  client/<NN>-<dir>/<NN>-<name>.js （分组分片）
忽略：以 . 开头的文件（.banner.js 仍单独读）、子目录内的非 .js
```

同时 `test/client-build.test.mjs` 的 `require$read` 与「names 已是数字序」断言要改成同一算法，并把 `names.includes('10-header.js')` 换成新首尾（`00-runtime/00-runtime.js` 与 `99-tail.js`）。**这两处是 H4/H5 的唯一合法改法；不要用「把 12 个分片改名成 30-views-global.js 这种扁平名」绕过**——spec 明确要 `30-views/<view>.js`。

**目标树**

```
client/
  .banner.js
  00-runtime/00-runtime.js      h/React/NS/ROUTE 常量/隐藏技能持久化/activate/错误读取
  10-design/00-tokens.js        C 调色板、T 字体、SPACE、RADIUS、MOTION、EASE、FONT_MONO、WIDTH
  10-design/10-styles.js        S、STYLES、installStyles
  10-design/20-primitives.js    Icon/Badge/Switch/RowButton/RowIconButton/Card/Section/Notice/EmptyState/Chip/Toolbar/ListRow
  10-design/30-model.js         FILTERS/matches/listed/isOfficialEntry/isRuntimeSkill/sortByEnabled/workspaceSkillSet/workspaceSkillEnabled/sourceLabel/filterFor
  20-shell/10-rail.js           NavRail
  20-shell/20-panel.js          InventoryPanel 壳：状态、导航、工具栏渲染、统计、持久 host、notice 区
  20-shell/30-view-contract.js  视图注册表 + 工具栏动作机制（见 4.2）
  30-views/10-overview.js       三段（插件包/MCP/技能）+ 展开行 + 技能段 chip
  30-views/20-workspaces.js     WorkspaceList + WorkspaceDetail
  30-views/30-sync.js           SyncPanel + syncStatusLabel/syncKindLabel/syncTone
  30-views/40-vault.js          CredentialVault + 编辑器/导入导出表单 + credentialAliases
  30-views/50-providers.js      WebSearchProviders + provider* 纯函数
  30-views/60-prompt.js         PromptInjector
  30-views/70-update.js         apply 的 4 个 slot 组件 + 更新缓存
  90-locale/10-locale.js        zh/en（**保持 `    const zh = {` / 6 空格键 / `\n    }\n`**，H2）
  99-boot/10-apply.js           apply(ctx) + 4 个 slot 注册
  99-tail.js                    return { … }（**必须是最后一个分片**，H6）
```

**文件级迁移表（每个目标文件 ← 现有符号源）**

| 目标文件 | 现有来源（符号 @ 行） |
| --- | --- |
| `00-runtime/00-runtime.js` | `10-header.js`: `React`(5) `h`(6) `NS`(8) `ROUTE`(9) `WORKSPACE_ROUTE`(10) `GLOBAL_ROUTE`(11) `VAULT_ROUTE`(12) `SYNC_ROUTE`(13) `SYNC_CONFIG_ROUTE`(14) `SYNC_PREVIEW_ROUTE`(15) `SYNC_APPLY_ROUTE`(16) `HIDDEN_SKILLS_KEY`(20) `readHiddenSkills`(22) `writeHiddenSkills`(32)；`30-shared-ui.js`: `activate`(80) |
| `10-design/00-tokens.js` | `20-styles.js`: `FONT_MONO`(1) `EASE`(4) `T`(6)；`10-header.js`: `C`(713)；新增 `SPACE`/`RADIUS`/`MOTION`/`WIDTH` |
| `10-design/10-styles.js` | `20-styles.js`: `S`(34) `STYLES`(560) `installStyles`(1174) |
| `10-design/20-primitives.js` | `30-shared-ui.js`: `Icon`(139) `Badge`(189) `Section`(199) `Switch`(247) `RowButton`(284) `RowIconButton`(312)；新增 `Card`/`Notice`/`EmptyState`/`Chip`/`Toolbar`/`ListRow`（形状来自 §4.3） |
| `10-design/30-model.js` | `30-shared-ui.js`: `FILTERS`(1) `FILTER_QUERY`(6) `filterFor`(7) `matches`(9) `FIRST_PARTY_SCOPE`(20) `isOfficialEntry`(22) `listed`(25) `isRuntimeSkill`(34) `workspaceSkillSet`(43) `workspaceSkillEnabled`(63) `sortByEnabled`(72) `sourceLabel`(231) |
| `20-shell/10-rail.js` | `30-shared-ui.js`: `NavRail`(97) |
| `20-shell/20-panel.js` | `95-panel.js`: `pruneHiddenSkills`(9) `InventoryPanel`(16-1001) 的**状态**（17-59）、**4 个动作**（61-208）、**派生**（356-403）、**工具栏渲染**（411-444）→ 改由 actions 驱动、**统计**（481-497）、**搜索**（499-512）、**三个 live 入口行**（775-797）、**持久 host**（802-838）、**notice 区**（947-994） |
| `20-shell/30-view-contract.js` | 新增（机制见 4.2）；数据源为 `20-shell/20-panel.js` 的 `view` 状态（`95-panel.js:35`）与导航表（239-262） |
| `30-views/10-overview.js` | `95-panel.js`: `officialToggle`(452-463) `hiddenSkillsChip`(465-479) `overviewSections`(514-761)、`stats`(481-497) 可选（若统计归总览） |
| `30-views/20-workspaces.js` | `40-workspaces.js`: `WorkspaceList`(2-68) `WorkspaceDetail`(69-362) |
| `30-views/30-sync.js` | `60-sync.js`: `SyncPanel`(12-414)；`55-misc-ui.js`: `syncStatusLabel`(27) `syncKindLabel`(37) `syncTone`(44) |
| `30-views/40-vault.js` | `70-vault.js`: 全部（`VAULT_BASE`(6) … `CredentialVault`(324-743)）；`10-header.js` 里被 vault 引用的 `credentialAliases` 反向依赖要解开（见下） |
| `30-views/50-providers.js` | `80-websearch.js`: 全部（`WEBSEARCH_BASE`(8) … `WebSearchProviders`(230-586)）+ `PROMPT_ROUTE`(16) 移出（prompt 视图要它） |
| `30-views/60-prompt.js` | `90-prompt.js`: `PromptInjector`(3-131)；`PROMPT_ROUTE` 从 providers 迁入（或进 `00-runtime` 常量，推荐后者） |
| `30-views/70-update.js` | `97-apply.js`: `UPDATE_ROUTE`(65) `UPDATE_APPLY_ROUTE`(66) `updateCache`(75) `UPDATE_CACHE_MS`(76) `loadUpdateState`(78) `useUpdateState`(96) `mayBeOurs`(116) `updateRowFor`(125) `PluginUpdateBadge`(131) `BadgeBody`(136) `PluginUpdateAction`(159) `ActionBody`(164) |
| `90-locale/10-locale.js` | `10-header.js`: `zh`(40-374) `en`(375-712) |
| `99-boot/10-apply.js` | `97-apply.js`: `apply`(1-51) |
| `99-tail.js` | 原样保留（`return { name, inject, apply, __* }`） |

**两条反向依赖必须在这一步解开**（否则新分层不成立）：
1. `10-header.js` 引用了 `70-vault.js` 的 `credentialAliases`（见 §2.1 表）。→ 把 `credentialAliases`/`credentialSlug` 迁进 `10-design/30-model.js` 或 `00-runtime`（它们是纯字符串函数），vault 视图从那里 import。
2. `80-websearch.js` 的 `PROMPT_ROUTE` 被 `90-prompt.js` 用。→ 常量统一进 `00-runtime`。

**顺序约束（H1）**：`00-runtime` → `10-design/00-tokens`（`C`/`T`）→ `10-design/10-styles`（`S` 求值时读 `C`/`T`）→ 其余。`90-locale` 必须晚于 `10-design`（locale 不参与样式求值）且早于 `99-boot`。

### 4.2 「每个视图自己声明工具栏动作」——从根上解决 D1/D14

**机制**（`20-shell/30-view-contract.js`）：

```js
// 每个视图模块导出且只导出：{ id, label(t), actions(ctx), render(ctx) }
// ctx = { t, data, busy, errors, hidden: {hiddenSkills, showHiddenSkills, setShowHiddenSkills},
//         actions: { load, runWorkspaceAction, runGlobalAction, runVaultAction }, ui }
// actions(ctx) -> ActionSpec[]     ← 只有这里能决定「我的工具栏里有什么」
// ActionSpec = { key, kind: 'search' | 'chip' | 'icon' | 'stamp' | 'button', ...其参数 }
```

壳（`20-shell/20-panel.js`）只做三件事：

```js
const view = VIEWS[activeId]
const specs = view.actions(viewCtx)          // 唯一来源
render(<Toolbar specs={specs} t={t} />)      // 只渲染本视图声明的东西
render(view.render(viewCtx))
```

**为什么这能从根上消灭 D1**：chip 的存在不再是壳里的一句 JSX 条件（`95-panel.js:879` 那种「顺手多写一个变量」），而是「本视图 `actions()` 的返回值里有没有它」。总览视图的 `actions()` 返回 `[search, chip(showOfficial), stamp]` + 技能段的 chip 由技能段自己渲染；工作区详情同样从技能段出；工作区列表 / 同步 / 配置的 `actions()` 里**没有这个 key**，测试可以直接断言「视图 X 的 actions 不含 `hiddenSkills`」。

**验收断言（t4 的硬验收）**：`test/` 里新增一条「两个不同视图的工具栏只含各自声明的动作」——例如渲染 `global` 得到 keys `['search','official','stamp']`，渲染 `sync` 得到 `['stamp']`（或空），两者不相交且都不是「全集减白名单」。这条是 spec t4 验收原文要求的。

**状态归属不变**：`hiddenSkills` 仍由壳持有（跨视图共享是既有契约，`test/client.test.mjs:1011-1026`），但视图要通过 `ctx.hidden` 拿到，而不是闭包直读。这正是「视图不引用全局 S/别的视图」的一半。

### 4.3 primitives 清单（每个只定义一次）

| primitive | 来源符号 | 承担 | 关键契约 |
| --- | --- | --- | --- |
| `Icon` | `30-shared-ui:139` | 图标 | 不动（24 个 name 已被视图使用） |
| `Badge` | `30-shared-ui:189` | 标签/状态点 | class `inv-badge`；`tone` |
| `Switch` | `30-shared-ui:247` | 开关 | `role="switch"` + `aria-label`（测试用 `findNode(role==='switch')`） |
| `RowButton` / `RowIconButton` | `30-shared-ui:284/312` | 行内按钮 | 高度 26/28 |
| **`Card`** | `S.card`（`20-styles.js:205`）+ 各视图 `className:'inv-card inv-glass'` | 卡片壳 | 必须输出 `inv-card inv-glass`（H7） |
| **`Section`** | `30-shared-ui:199` | 段（头 + 面板） | 头 `inv-section-head`、面板 `inv-section-body inv-card inv-glass inv-panel`、外壳 `inv-section`；面板容器不属于控件（`ui-detail` 白名单） |
| **`Notice`** | `S.warn`/`S.errorBox`/`S.notice`/`S.toast`/`S.feedback` | 提示块（info/warn/danger/success，行内/块级） | `role="status"`/`"alert"`；可 dismiss；逐条列表；`limit` + 计数 |
| **`EmptyState`** | `S.empty` + 三处空态文案选择（D12） | 空态 | 入参 `{ reason: 'search'|'filtered'|'none' }` → 文案，不接收裸字符串 |
| **`Chip`** | `S.chip`/`S.chipOn` + `inv-chip`/`inv-chip-on` | 可切换 chip | `aria-pressed`；32px 高；不给 radius 内联（H7） |
| **`Toolbar`** | `S.controls` + `S.stamp` | 工具栏布局（动作组 + 右对齐时间戳） | 只吃 `specs[]`；空视图渲染空容器 |
| **`ListRow`** | 行头 10 处（D7） | 行插槽 | `leading/main/meta/trailing`；`meta` 可换行 |

### 4.4 host 目标结构（与 §1.8 Stage A 一致）

```
index.js       → import 7 个 domains/* → SURFACE 10 行（guard 逐字）→ apply
lib/domains/   → snapshot | skills | mcp | workspace | vault | sync | update（每个只 re-export 本域公共面）
lib/shared/    → http-routes | http-guard | atomic-write | redact | dsh-home | host-env | spawn.mjs
                 snapshot-cache（新） | mcp-client（新）
lib/<域文件>   → 原地不动（Stage B 才搬）
```

跨域规则（t3 验收的可 grep 判据）：

- `lib/domains/*` 之外的文件**不得** import 另一个域的实现文件——只能 import `./domains/<域>.js` 或 `./shared/*`。
- 反向检查：`grep -rn "from '\./\(sync-\|plugin-update\|workspace-\|vault\|global-\|snapshot-service\|scan-skills\|skill-toggle\)" lib/domains/` 只应命中**本域文件**。
- `lib/shared/*` **不得** import 任何域（`grep -rn "domains/" lib/shared/` 必须为空）。

---

## 5. 迁移顺序与最小化原则

### 5.1 纯搬移（不改行为，可一次提交）

| 步骤 | 动作 | 影响 | 风险 |
| --- | --- | --- | --- |
| S1 | `scripts/build-inventory-client.mjs` 支持一层子目录 + `test/client-build.test.mjs` 同步 | 2 文件 | 中：漏扫即静默丢分片，先加「扫描到的文件数必须等于磁盘文件数」自检 |
| S2 | `client/` 12 分片按 §4.1 表复制到新路径（**先不删旧文件**，新树构建后 `--check` 通过再删） | 12 → 19 文件 | 低（逐字节同一拼接顺序） |
| S3 | `test/locale-contract.test.mjs:59` 路径改为 `90-locale/10-locale.js` | 1 行 | 低 |
| S4 | host A1/A2/A3/A4/A5/A6（§1.8） | 新 9 文件 + 改 12 文件 | 中：`invalidateSnapshot` 的 5 个调用点漏改会静默不失效（写后读旧快照）。逐点 grep 验证 `invalidateSnapshot` 只剩 shared 与 snapshot-service 两处定义/导出 |
| S5 | `30-shared-ui` 的纯函数分家（`10-design/30-model.js`） | 1 文件 | 低 |

**「纯搬移」的判定**：搬完后 `node --test packages/dsh-inventory/test/*.test.mjs` 的通过/失败集合必须与基线**逐条相同**（基线：733 通过 / 11 失败，11 条为 Windows 环境红，见 spec §6）。

### 5.2 行为变化（每条必须写清变化点 + 理由 + 要改的测试）

| # | 变化点 | 理由 | 必须同步改的测试 |
| --- | --- | --- | --- |
| B1 | 工具栏内容改为视图声明（D1/D2/D14）：chip 从 `S.controls` 移入技能段；`isLiveView` 守卫删除 | chip 出现在非技能视图是用户体验缺陷（spec §4.1 判定标准）；枚举式守卫是缺陷的成因 | `test/client.test.mjs:1011-1026`（改写末段断言）；新增「不同视图 actions 互不相交」 |
| B2 | 段间距 32px → 16px、段头→面板 8px（统一由 `SPACE` 产生） | D3：现状是 16+16 叠加成 32，`!important` 又把组内压到 8，与 `--inv-rhythm` 冲突 | `test/issue-528-liquid-glass.test.mjs:347-375`（改为断言页面列 `gap === SPACE.section`，保留「只有一个节奏值」意图与「>=3 处应用」下限） |
| B3 | 注意事项块换 `Notice`（逐条 + 「还有 N 条」+ 可关闭） | D4：8 条静默截断、材质第三套 | 新增 2 个 locale 键（`warningsMore`/`warningsCollapse`），`client.test.mjs` 的死键测试自动覆盖；无既有断言依赖 8 条截断（grep 确认） |
| B4 | 空态改 `reason` 入参（D12） | 三成因不能靠调用方拼字符串，否则必串 | `test/client.test.mjs` 里断言空态文案的用例要改成按 `reason` 断言 |
| B5 | `S.field`/`S.insetCard` 真实定义（D8） | 现状 `{...undefined}` 静默 | `test/issue-528:594-686`（控件材质）会更严格地命中，先跑再调 |
| B6 | 隐藏技能不再影响工作区列表的可见性（D12 下半） | D1 之后列表页没有 chip，若仍过滤则用户无法揭示 | `test/client.test.mjs:982-1026` 的第二段 |
| B7 | `97-apply` 徽章改用 `Badge`（D9） | 同语义两套实现；胶囊半径绕过 token | `test/client.test.mjs` 里插件更新徽章的断言（grep `updateBadge`） |
| B8 | `S.warn`/`S.errorBox`/`S.notice`/`S.toast`/`S.feedback` → `S.notice` + 变体 | D4/D10 | `test/issue-528` 的 `inv-toast`/`inv-notice` 共享 body 断言（842-851 规则保留则不受影响） |

### 5.3 删除（先给 grep 证据）

| # | 删除对象 | grep 证据 | 判定 |
| --- | --- | --- | --- |
| D-1 | `20-styles.js:1062` 的 `.inv-section .inv-section-body{margin-block-start:8px!important}` | 唯一命中；`ui-detail.test.mjs:41` 只用 `inv-section-body` 作 class 名（不是这条规则） | 删（B2） |
| D-2 | `sync-state.js:69` 与 `vault.js:24` 的 `export { dshHome } from './dsh-home.js'` | 全仓 `grep "dshHome"` 的 import 都指向 `dsh-home.js`；这两处是转发，无 import 方指向它们（`.tmp/inv-host-graph.mjs` 的 fan-in 把两处重复计在 `dsh-home` 上） | 删（A6） |
| D-3 | `S.sectionHead.marginTop:'16px'`（`20-styles.js:229`） | 唯一来源；所有使用者（`30-shared-ui:212`、`95-panel:784`）都在 `.inv-section` 或同级容器内，改由容器提供 | 删（B2） |
| D-4 | `C.base` / `C.invertedFill` / `C.invertedText`（`10-header.js:713` 起） | 审计脚本：三键在全部 12 分片里 0 次引用 | 删（先跑 `--check` 确认无隐式字符串引用） |
| D-5 | `S.field` / `S.insetCard` 的**空展开**（现有 7 处引用保留） | 见 D8；删除的是「引用不存在的键」这个状态，不是引用本身 | 不删引用，改为真实定义 |
| D-6 | `95-panel.js:409` 的 `isLiveView` 枚举与 `427-443` 的守卫 | 被 B1 的 `actions` 机制取代 | 删（B1） |
| D-7 | 四段重复的 toast JSX（`95-panel.js:947-994`） | 4 块文本前缀不同，其余同形 | 删（D10） |
| D-8 | 局部样式常量 `CREDENTIAL_INPUT`（`70-vault.js:66-70`） | 它只是 `{...S.field, padding, fontSize}`，`S.field` 补上后可用 `S.field` + 一处 override | 删（D8 附带） |

**不得删**（容易被误判为死代码）：
- `95-panel.js:343` 附近的 `counts`（#516 已消费，`356-382`）。
- `client.js` 里的 `__webSearchProviders` 等 5 个测试钩子（H6）。
- `lib/plugin-update.js` 的 `needsBuild` 里 `packages/dsh-inventory/client/` 前缀判断（§1.7 附带发现）。

### 5.4 执行顺序与门禁

```
t4: S1 → S2 → S3 → §4.2 机制 → §4.3 primitives → 新增「两视图 actions 不相交」测试
    门禁: node scripts/build-inventory-client.mjs --check 绿
          node --test packages/dsh-inventory/test/client*.test.mjs 绿
          headless 出 ≥1 张 global 截图 → .tmp/shots/
t5: D1 → D3 → D5 → D6 → D7 → D12 → D13（总览/工作区）
    门禁: 三视图结构断言（含 chip 归属）；grep 新增代码无裸 px（1px 边框除外）；3 张截图
t6: D4 → D8 → D9 → D10 → D11（同步/凭据/提供方/提示词/更新）
    门禁: 五视图结构断言；grep 证明旧 toast/notice 私有实现已删；5 张截图
t9: B2 的测试改写 + B3/B4/B6/B7 的断言对齐 + D-1..D-8 删除
    门禁: 全量测试绿（除 11 条环境红）；pnpm verify 绿；client.js 与分片一致
```

**共用门禁**（每个节点都跑）：`node scripts/build-inventory-client.mjs --check`、包内全量测试、`.tmp/` 下留证据。
**禁止**：重启 DSH、任何抢前台操作、手改 `client.js`、动 `package.json` 的 `version`、动 `cordis.patch.yml` 的行 id、改 10 条路由名/导出名/payload/状态码/错误文案。

### 5.5 风险与未覆盖

| 风险 | 影响 | 缓解 |
| --- | --- | --- |
| D3 的「32px 叠加」是**推理结论**（flex 容器子元素外边距不折叠） | 若实测不是 32 而是 16，则 D3 的根因描述要修正（缺陷本身仍成立：`!important` 与 `--inv-rhythm` 冲突） | t5 用 headless 浏览器在真实 `client.js` 上量 `getBoundingClientRect()` 记入证据；不靠推理交付 |
| 528 测试 70 条强约束 class/token | 设计系统改名即全红 | §4.3 的 primitive 输出保持既有 class；改 token 名时先改测试（t9） |
| host A1 的 5 个失效调用点 | 漏改 → 写后读旧缓存（静默） | 改完 `grep -rn "invalidateSnapshot" lib/` 必须只出现 `shared/snapshot-cache.js`（定义）、`snapshot-service.js`（import 使用）、5 个域的 import |
| `client.js` 265KB 单产物 | 无法按视图懒加载（宿主只服务一个入口文件） | 不在本 issue 解决；目录重排只为可读与边界，不引入打包器 |
| `sync/preview` 不判方法 | t8 可能记为缺陷 | 已在 §0 记为行为冻结；t8 若记 finding 必须标「已知，不在本 issue 修复」 |

**未覆盖（本蓝图不做，需后续 issue）**：`sync-service`/`plugin-update` 的物理拆分（O2/O3）、Stage B 的目录搬迁、`client.js` 分包、`wrapHandler` 的 `guard` 语义清理（`guard:true, guardedFirst:false` 在包装器里其实是空操作，全靠处理器自觉——这是历史设计，改动会触及 5 条路由的行为）。

## Errata（队长核对，2026-12-14 03:29 +08:00）

- **D8 部分为误报，已修正口径**：`S.insetCard` 与 `S.field` **确有定义**（`client/20-styles.js:517` 与 `:523`，顶层赋值），不存在 `undefined spread`。真实问题是**几何未 token 化**：`60-sync.js:200/223`、`70-vault.js:65-67`、`90-prompt.js:87-91` 各自内联覆盖 `height` / `padding` / `fontSize`。下游按「收进 token」处理，不要去找不存在的 undefined。
- **§0 的 guard 矩阵经复核成立，但需与配置区分**：`index.js` 里 `SYNC_ROUTE` / `SYNC_PREVIEW_ROUTE` 写作 `guard: true`，可 `guard` 的生效点在方法检查之后，只读 GET 不会触发 → 行为上仍是「跨站可读」。因此铁律是**取值逐字不动 + 以 `test/issue-529-index-structure.test.mjs` 的四条行为测试为准**，而不是按 `guard` 布尔值推断。
- `test/locale-contract.test.mjs` 在包内**不存在**；字典契约的实际钉点是 `test/client.test.mjs:1944-1951`（解析 `client.js` 产物字节形状）。下游引用时以该文件为准。

## Errata 2（队长核对，t3 回报后，2026-12-14 03:57 +08:00）

- **A6「删掉 dshHome 的转发导出」作废**：`lib/sync-state.js:69` 与 `lib/vault.js:24` 的 `export { dshHome }` **不能删**——`test/dsh-home.test.mjs:6-7` 直接 import 这两处转发并断言「所有 home 解析器一致」。蓝图的「无人依赖」判断错误，t3 按「先 grep 证明」保留，正确。
- **域划分新增 `commands`**：`vault-routes → workspace-assign → mcp-declaration → vault` 与 `vault-routes → vault` 构成环（vault ≤ mcp ≤ workspace ≤ vault）。把三条跨域写路由收进 `lib/domains/commands.js` 后图为 DAG（t3 用 Tarjan 在 53 个 host 模块上验证 SCC=0）。任务书里「mcp/workspace/vault 三域」的划分以此为准。
- **`plugin-tool-index` / `tool-owners` / `match-tools` 归 snapshot 域**（实测只被 snapshot-service 消费），任务书里写在 mcp 域是错的。
- **新发现的功能缺陷（已单开 t3b 修）**：本机 profile 已把 MCP 服务器迁到 `@deepseek-ai/dsh-mcp-manager/server`（6 行），而 `lib/shared/mcp-client.js` 只认 `@deepseek-ai/dsh-mcp-client`，导致 `snapshot.mcp` 恒为 `[]`、面板 MCP 段永远空。
