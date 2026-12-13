# issue 531 — dsh-inventory 全量重构：host/client 按域解耦 + UI 设计系统 + 显示与操作逻辑修复

- 分支：`issue-531-inventory-full-refactor`（从 `main` @ `97c0d67` 切出）
- 分级：`standard`
- 影响包：`packages/dsh-inventory`（版本在 PR 节点由 flow-steward 从 0.16.2 升到 0.17.0）
- 基线提交：`refactor(inventory): 折叠 #528 玻璃层 WIP 作为重构基线 (#531)`（玻璃层作为本 issue 的第一个提交保留）

## 1. 目标

把工具管理页（`packages/dsh-inventory`）整体重构一次，三件事同时成立：

1. **host 侧解耦**：`index.js` + `gate.js` + `lib/`（约 30 个模块）按域收口（snapshot / skills / mcp / workspace / vault / sync / update / shared），一个域一个入口，跨域只走入口；消除循环依赖与隐式单例；`index.js` 收成「导出常量 + `name`/`inject`/`apply` + 路由表装配」的薄层（目标 < 200 行）。
2. **client 侧解耦**：`client/` 的 12 个分片重组为 `00-runtime / 10-design / 20-shell / 30-views/<view>.js / 90-locale / 99-boot`，设计 token 只有一套、UI primitives 只定义一次；`client.js`（265KB 构建产物）继续由 `node scripts/build-inventory-client.mjs` 生成，不入人手。
3. **UI 重做为设计系统**：统一间距刻度（4px 基数）、统一材质（玻璃表面只有一层实现）、统一控件（Label/Input/SecretInput/Hint/Notice/Button/chip/switch 各一处定义），并修掉已知的显示与操作逻辑缺陷（见 §4）。

验收方式**不是单测通过**：真实 apply + 真实读取器 + headless 浏览器逐视图操作（§5）。

## 2. 边界

### 2.1 不能改（行为冻结）

- 包名 `dsh-inventory`、`cordis.patch.yml` 里的 `- id:`、HTTP 路由名、`index.js` 的导出名。
- 所有路由的 method、返回 payload 形状、状态码、错误文案。
- 「更新两条路由不做 origin 校验、其余八条校验」的既有差异必须原样保留（这是历史行为，不是缺陷）。
- 15s 快照缓存与 `refresh=1` 语义、会话事件缓存、`update` 的 `performUpdate` 时序。
- `.flow` 的行 id / 任务板文件格式（枚举见 `packages/dev-flow/FLOW.md`）。

### 2.2 不能做（工程约束）

- 不新增运行时依赖；不为新功能扩接口。
- 最小化开发：优先删重复/死代码、合并同形控件，而不是加抽象层。
- `client.js` 只由构建脚本产出；禁止手改，`node scripts/build-inventory-client.mjs --check` 必须绿。
- 不重启 DSH 进程；不做任何抢前台/抢鼠标焦点的操作，浏览器一律 headless（用户铁律 #1）。
- 临时文件与截图一律放 `<仓库>\.tmp\`。
- 版本号只由 flow-steward 在 PR 节点统一升（0.16.2 → 0.17.0），其他人不动 `package.json` 的 `version`。

## 3. 计划（11 个 ticket 的 DAG）

DAG 与任务板 `t1..t11` 一一对应；`.flow/531.json` 的 `tickets[].id` 用 1..11。

```text
t1 基线收尾 (flow-steward)
 └─> t2 勘察与蓝图 (recon)
      ├─> t3 host 侧解耦 (host-refactor) ──────────────┐
      └─> t4 client 基础设施 (client-foundation)       │
           ├─> t5 总览与工作区视图 (client-overview) ──┤
           └─> t6 配置类视图统一 (client-config) ──────┤
                t7 设计轴 review (design-review) <─────┤ (t5,t6)
                t8 正确性轴 review (bug-review) <──────┘ (t3,t5,t6)
                 └─> t9 修 findings (client-foundation) <── (t7,t8)
                      └─> t10 非单测验收 (verifier) <── (t9,t3)
                           └─> t11 升版/文档/PR/CI (flow-steward)
```

| # | 负责人 | 标题 | 验收 |
| --- | --- | --- | --- |
| t1 | flow-steward | 基线收尾：折叠 #528 未合并的玻璃层改动，开新 issue 与分支，落 spec 与 .flow | 工作树干净；`531.json` 合法且枚举合法；spec 含目标/边界/计划/缺陷摘要/验收/基线六节；528 文件未被改动 |
| t2 | recon | 现状勘察与重构蓝图：模块耦合表、UI 缺陷清单（带 `文件:行`）、目标架构与迁移顺序 | 蓝图含 5 节；每条缺陷带 `文件:行`；每个目标文件有现有符号来源；host-refactor 与 client-foundation 可直接执行无需再问 |
| t3 | host-refactor | host 侧解耦：`lib/` 按域拆分、消除循环依赖、`index.js` 收为装配层 | `node --test packages/dsh-inventory/test/*.test.mjs` 全绿；grep 无循环 import；`index.js` < 200 行；`scripts/preview.mjs` 正常输出；`scripts/smoke.mjs` 可运行（live snapshot 存 `.tmp/live.json`） |
| t4 | client-foundation | client 基础设施：分片重组、设计 token 与 UI primitives、外壳与视图路由、无头验证 harness | `--check` 绿；`node --test ...` 全绿；两个不同视图的渲染断言证明工具栏只含各自声明的动作；harness 能 headless 出图（≥1 张 global 视图截图存 `.tmp/shots/`） |
| t5 | client-overview | 总览与工作区视图重做：间距体系、按视图 toolbar、注意事项组件化 | 三视图结构断言（含 chip 归属）；间距只用 token（grep 新增代码无裸 px 间距，1px 边框除外）；headless 截图 3 张；现有测试全绿 |
| t6 | client-config | 配置类视图统一：同步/凭据/搜索提供方/提示词/插件更新 + notice 与表单控件合并 | 五视图结构断言；grep 证明旧 toast/notice 私有实现已删；现有测试全绿；headless 截图 5 张 |
| t7 | design-review | 设计轴 review：间距刻度、控件同形、层级与材质一致、窄宽与深浅色、可访问性 | findings 追加进 spec「设计轴 review」，每条含 id / severity / `文件:行` / 问题 / 必须怎么改；不改业务代码 |
| t8 | bug-review | 正确性轴 review：显示与操作逻辑、状态机、契约漂移、locale 完整性、死代码 | findings 追加进 spec「正确性轴 review」，格式同 t7；不改业务代码 |
| t9 | client-foundation | 修复双轴 review 的 findings（含回归测试与反向验证） | blocker/high 全 resolved；全量测试绿；`pnpm verify` 绿；`client.js` 与分片一致；判定「不是问题」的必须写理由与证据 |
| t10 | verifier | 非单测运行期验收：真实 apply + 真实读取器 + headless 逐视图操作 + 全量测试 | 产物 `docs/specs/issue-531-inventory-verification.md` 含命令/结果/截图路径/未覆盖项与原因；§5 全部条目执行；不可执行项必须列未覆盖，不得伪报通过 |
| t11 | flow-steward | 升版、文档、提交、PR 与 CI 绿灯（不合并，等 merge 口令） | 版本 0.17.0；README/CHANGELOG 更新；`.flow` 走到 `ci`/`review`/`merge`；PR 描述含目标/结构变化/行为不变声明/UI 缺陷修复清单/验收证据/风险与回滚；`pnpm verify` 与 `pnpm test` 全绿；不合并、不打 tag |

## 4. 既有缺陷清单摘要

已知（用户点名，t5/t6/t8 必须关闭）：

1. **「显示已隐藏」在无关子视图出现**：它属于技能相关面（总览的技能段工具位、工作区详情的技能段），却出现在工作区列表页、同步页等无关视图。判定标准：切到工作区列表/同步/配置视图时，工具栏里不存在该 chip。「显示官方条目」同理只属于插件包段。
2. **段头与展开面板间距失当**：段头到展开面板的距离与其他卡片间距不同源，展开/折叠时首行会跳。
3. **注意事项块与其他控件不统一**：注意事项（notice）块的排版、内边距、图标位与卡片内其它控件不一致。

候选（t2 勘察后落成带 `文件:行` 的具体条目，t8 复核）：

- 表面/间距/控件样式在视图里重复声明，同一语义有多种写法（内联 style 与样式表并存，`!important` 覆盖）。
- 各视图自造 toast / notice / warn 提示块。
- 空态文案在「搜索无结果 / 全部被隐藏 / 确实是空」三种成因下可能串用。
- 视图切换是否保住单实例（#509 持久挂载）与查询词/展开状态。
- busy key 与请求不一一对应导致的竞态（快速连点用旧响应覆盖新状态）。
- 死代码与只被自身引用的"私有"工具函数。

## 5. 验收标准

**A. 非单测验收（t10，硬性）**

1. 构建一致性：`node scripts/build-inventory-client.mjs --check` 绿。
2. host 真实运行路径（不重启 DSH）：`curl http://127.0.0.1:38996/inventory/snapshot` → `.tmp/live.json`；`node packages/dsh-inventory/scripts/smoke.mjs --snapshot=.tmp/live.json`（真实 apply + 真实路由）；`node packages/dsh-inventory/scripts/preview.mjs` 并校验快照关键结构（`packages` / `mcp` / `skills` / `workspaces` / `warnings` 存在且类型正确）。
3. client 真实渲染与操作（headless，禁止前台）：真实 `client.js` + fixture，逐项操作并断言 DOM 事实、每步截图到 `.tmp/shots/verify/`——导航 7 个视图、三段展开/折叠、MCP 与技能开关、隐藏/显示技能（并确认「显示已隐藏」只出现在技能相关面）、搜索过滤与空态三种成因、工作区列表 → 详情 → 返回、同步视图表单与按钮态、凭据列表与导出/导入表单、提供方排序与冷却显示、提示词保存按钮 disabled 逻辑。
4. 真实 DSH 面板：抓取运行中实例的 bundle 与磁盘 `client.js` 做 sha256 比对；一致则用 headless Chromium 打开真实 GUI 做同样的点击与截图；不一致则记录「需重启 DSH 才生效；按用户铁律不重启」并列入未覆盖项，不得伪报通过。
5. 全量：`node --test packages/dsh-inventory/test/*.test.mjs` 与 `pnpm verify`。

**B. UI 统一（t7 判定，t9 收口）**

- 间距只剩一套 4px 刻度；段头→面板、卡片间、卡片内、列表行间、工具栏与内容全部同源，新增代码无裸 px（1px 边框除外）。
- 同层级控件同形：chip / switch / 行内按钮 / 图标按钮 / 输入框 / 提示块，高度、内边距、圆角、焦点环一致。
- 材质一致：表面只有一层实现，深浅色与窄宽下不塌、不糊、文字对比度达标；`prefers-reduced-motion` / `forced-colors` 降级保留。

**C. 无显示与操作逻辑错误（t8 判定，t9 收口）**

- 三态（loading/ready/error）切换正确；刷新不清空已有数据；错误态可重试；空态文案三种成因不串。
- 7 个视图来回切换不丢状态、不重复挂载；工作区详情进出后查询词与展开状态合理。
- busy key 与请求一一对应，快速连点不会用旧响应覆盖新状态。
- host payload 契约不漂移：字段缺失/多余/类型变化必须被测试或断言抓住。
- locale 键完整（无 `undefined` 文案、无未使用键）。

**D. 门禁**

- `node scripts/build-inventory-client.mjs --check` 绿；`pnpm test`（全部包）与 `pnpm verify` 绿；PR 走 CI，双轴 review 收尾；合并需用户 merge 口令。

## 6. 基线（开工体检，2026-12-14 03:13 +08:00）

体检时工作树 = `main` + #528 玻璃层未提交改动（`git diff main issue-528-inventory-liquid-glass-ui` 为空，故 `main` 与本分支基线前的代码内容一致）。

| 命令 | 结果 |
| --- | --- |
| `node scripts/build-inventory-client.mjs --check` | **绿**：`client.js is up to date with 12 parts`，exit 0 |
| `pnpm --filter dsh-inventory run test` | **红**：`tests 733 / pass 722 / fail 11`，exit 1 |
| 玻璃层相关三个测试文件（`test/client.test.mjs`、`test/ui-detail.test.mjs`、`test/issue-528-liquid-glass.test.mjs`） | **绿**：`tests 70 / pass 70 / fail 0` |

11 条失败全部落在**本次玻璃层 WIP 未触碰的文件**，且都带环境特征，判定为在 `main` 上同样存在的既有环境红：

| 测试文件 | 条数 | 现象 | 判定 |
| --- | --- | --- | --- |
| `test/issue-290-atomic-write.test.mjs` | 2 | `#290 atomicWrite 把已存在文件的权限位纠正为指定 mode`、`#290 writeState 覆盖已存在的状态文件时把权限收紧到 0600` 失败 | Windows 不落实 POSIX mode 位，`chmod 0600` 无法观测 → 环境红 |
| `test/skill-catalog-cli.test.mjs` | 7 | CLI 子进程 `status !== 0`、`stdout` 为空 → `JSON.parse` 报 `Unexpected end of JSON input` | 测试用 `new URL('../bin/skill-catalog.mjs', import.meta.url).pathname` 在 Windows 得到 `/E:/...`，`spawnSync(node, [该路径])` 起不来；手工 `node packages/dsh-inventory/bin/skill-catalog.mjs --root <tmp> --keep alpha --json` 实测 exit 0 且输出合法 JSON → 环境红 |
| `test/sync-apply.test.mjs` | 2 | `bootstrapRepoClone clones into a fresh (nested) repo root`、`... surfaces clone stderr and cleans the slate for retry` 失败（实际报「找不到 git 可执行文件」，期望 `退出码 128`） | 测试环境取不到 `git` 可执行文件 → 环境红 |

结论：基线**构建绿**，测试有 11 条**既有环境红**，与本 issue 的改动无关。t3 的「全量测试绿」验收按「除这 11 条既有环境红外全绿」执行，且每轮都要在验证报告里复核这 11 条没有新增。

## 7. 并入声明

**#528 的未合并 UI 改动已并入本 issue**：`issue-528-inventory-liquid-glass-ui` 分支相对 `main` 无任何提交，其玻璃层改动（`client.js`、`client/` 分片、`README.md`、`test/` 与 528 的 spec/.flow）已作为基线提交 `3fd6a58` 落在本分支上；`docs/specs/issue-528-inventory-liquid-glass-ui.md` 与 `docs/specs/.flow/528.json` 保持当时内容原样，不改写其状态。
