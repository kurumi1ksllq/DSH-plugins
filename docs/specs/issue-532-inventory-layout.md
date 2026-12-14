# issue 532 — inventory 工具管理页：段间距、风格统一与左栏重排

- 分支：`issue-532-inventory-layout`（从 `main` @ `54a0dbe` 切出）
- 分级：`standard`
- 影响包：`packages/dsh-inventory`（版本在 PR 节点升 patch，本 issue 不动 `package.json` 的 `version`）
- 设计冻结依据：用户已确认的样张 **B 案（带 16px 图标）**
  - `.tmp/preview/full-spacing-crop.png`（整页间距标注：块 16 / 段头→面板 8 / 面板内 10–12 / 行 56 / 圆角 18·22·12）
  - `.tmp/preview/rail-compare.png`（左栏「现在 vs 方案」对照，方案 = 200 / 8 / 36 / 12 / 10% + 2px 蓝轨 / 16px 图标）
  - `.tmp/preview/preview.html` + `styles.css`（样张本身的 HTML/CSS，数值从这里抄，不从截图目测）
- 任务板：`docs/specs/.flow/532.json`（本 issue 起于 `stage: "dev"`，即 TDD 阶段）

本 issue **只改设计层**：间距、表面、颜色、行骨架、左栏几何与图标下发方式。不改 host、不改路由、不改文案 key、不加依赖、不建第二套材质。

---

## 1. 现状（每条都可验证）

### 1.1 红线①：折叠段在下一段前留下残余高度

live 实测（2026-12-14，820 宽页面列、三段落盘）：

| 量 | 实测 | 应有 |
| --- | --- | --- |
| 段与段（折叠段底 → 下一段 bar 顶） | **33px** | 16px |
| 段头 bar 底 → 面板顶 | **16px** | 8px |

两个数不齐，是同一类缺陷的两次出现：**同一个间隙有两份定义**。

1. **段间距被算了两遍。** 页面列自己给了 16px 块间距 —— `S.page.gap = space(SPACE.lg)`
   （`client/10-design/10-styles.js:92`）；段头行又给了 16px —— `S.sectionHeadRow.marginTop = space(SPACE.lg)`
   （`10-styles.js:596`）。段 bar 本身已把这份 margin 摘掉（`S.sectionBar = { ...S.sectionHead, marginTop: undefined }`，
   `10-styles.js:598`），可摘的是 bar 的，不是**行**的，两层非 flex 折叠边距不相消 → 名义 32px，live 取整 33px。
   历史注释（`10-styles.js:1157-1166`）记的正是上一轮把 32 压回 16 的过程，这一轮是残留的第二份没删干净。
2. **折叠态仍渲染告警槽。** `Section` 无条件渲染 notice 槽
   （`client/10-design/20-primitives.js:128-133`），槽自带 `paddingTop: space(SPACE.lg)`
   （`S.sectionNotice`，`10-styles.js:605`）。于是折叠段的高度 = bar + 16 + 告警块，
   下一段被推到告警块之后 —— 观感上就是「折叠段后面多出一截」。

### 1.2 红线②：告警块浮在段头与列表之间

告警是**整段级**的信息（这一段的 MCP 服务器有问题），但渲染位置在段头 band 与列表面板之间：
`h(Section)` 的子节点顺序是 headRow → notice 槽 → body pane（`20-primitives.js:127-136`），
notice 槽因此既不属于段头、也不属于列表 —— 它停在两张卡片中间，把「段头 + 所属列表」这对
本该连在一起的表面切开（见 `.tmp/preview/full-spacing-crop.png` 中 MCP 段的黄框）。

样张把它放进 **body 首行**：告警条与它所属的列表共享同一张卡片的圆角与裁切，左侧 2px 警示轨、
底部 1px 分界线把它与首行数据分开（`preview.html:65-72`），列表本身从第二行开始。
折叠时告警不能消失 —— bar 右侧给 `⚠ N` 芯片（`preview.html:62,160`）。

### 1.3 其余不齐项（同一轮收）

| 项 | 现状 | 位置 |
| --- | --- | --- |
| 左栏宽度 / 内边距 | 204px / 10px | `10-styles.js:115-124` |
| 左栏项高 / 圆角 | 36px / 22px（`--inv-radius-tab` = container = 22） | `10-styles.js:126-139`、`735`、`937` |
| 左栏选中 | 整块 11% 填充（`--inv-body-bg-hover: rgba(255,255,255,.11)`），无方向指示 | `10-styles.js:693`、`1122-1129` |
| 左栏组标题 | 13px/600（`T.captionStrong`），无组间分隔线 | `10-styles.js:125`、`1141` |
| 左栏图标 | 无 | `20-shell/10-rail.js` 全文 |
| 实时设置入口 | 三个独立 `Section variant:'link'`，三张条 | `client/30-views/10-overview.js:139-141` |
| 统计 | `repeat(auto-fit, minmax(104px,1fr))`、`gap:0`、无分隔线 | `10-styles.js:189-195` |
| 生成时间 | toolbar 的一个 `kind:'stamp'` action，与统计同列 | `client/10-design/30-model.js:165,176`；`20-primitives.js:280-297` |
| 行高 | 44px（`S.row.minHeight`），padding 10/16 | `10-styles.js:284-291` |
| 卡内竖向 padding | 表单卡 16、行 10、统计格 12、告警 12 —— 四套 | `S.cardBody`、`S.row`、`S.statCell`、`S.notice` |

---

## 2. 目标（设计冻结，数值即验收）

### 2.1 间距：一个间隙只有一个 owner

| 量 | 值 | 定义处（唯一） |
| --- | --- | --- |
| 块与块 | **16px** | 页面列 `S.page.gap`（保留）；**删掉** `S.sectionHeadRow.marginTop` |
| 段头 → 面板 | **8px** | 新 token `--inv-section-gap: 8px`（`RADIUS`/`SPACE` 之外的单值，一处定义） |
| 卡内竖向 padding | **10–12px**（只允许 10/11/12） | `S.row` 9–10、`S.statCell` 11/10、告警条 11/10、`S.cardBody` 12 |
| 卡内横向 padding | **16px** | 同上 |
| 告警条与首行之间 | 1px hairline | 告警条 `border-bottom` |
| 行高 | **56px** | `S.row.minHeight`，`padding: 9px 16px` |

约束：`--inv-rhythm`（16，`10-styles.js:714`）**不得**被改成 8 —— 它是块间距，另有一批卡片在用它；
段头→面板是**另一个**值，必须有自己的 token。`!important` 覆盖一律禁止（上一轮的教训就写在
`10-styles.js:1157-1166`）。

### 2.2 告警：进列表、留计数

- **展开态**：`Section` 的 notice 渲染在 body pane **内部第一行**（`.inv-section-body` 的首个子节点），
  删掉 `S.sectionNotice` 槽与它的 `paddingTop`。告警条几何：`padding: 11px 16px 10px 14px`、
  底色 `warning 7%`、左侧 `inset 2px 0 0 warning`、`border-bottom: 1px solid warning 22%`、
  条目标题 12px/600、条目 12.5px/1.35、超出 3 条显示「还有 N 条」（沿用现有 `Warnings` 的 limit 语义）。
- **折叠态**：bar 右侧渲染 `⚠ N`（`S.warnChip`：高 24、圆角 `--inv-radius-control`、
  warning 12% 底 + warning 28% 边 + warning 字、12px/600、tabular-nums）。`N` 由**视图**从
  `warningsFor(...)` 数出来传给 `Section`，primitive 不认「告警」这个词，只接收 `warnCount: number`。
- **空告警不占位**：`notice === null` 时既不出槽也不出芯片（回到现在的 `noticeFor()` 返回 `null` 的写法）。
- 页面级（不属于任何段的）告警维持现状，留在页面列。

### 2.3 行骨架与表面（统一）

- 一张卡片一种圆角：容器 22（`--inv-radius-container`）、段 bar 18、控件 12 —— 已有三元组，不再新增。
- 行：`min-height 56`、`padding 9px 16px`、行间 1px `--inv-hairline`、最后一行无下边线（沿用 `S.rowLast`）。
- 行的横向骨架统一为「前导（chevron/icon）→ 文本列（标题 + 副行）→ 徽标列 → 尾部控件」，
  徽标列 `gap 6`、不换行；副行等宽字体 12.5。
- 颜色只走 token：填充用 `--inv-body-bg` / `-hover` 系、文字用 `--inv-text` / `--inv-text-muted`、
  告警用 `--inv-warning`，**不允许**视图里出现新的十六进制字面量。
- 统计：`grid-template-columns: repeat(4, minmax(0, 1fr))`、格间 `border-left: 1px solid var(--inv-hairline)`、
  第一格无左边线；格内 `padding: 11px 16px 10px`、`gap: 2px`；数值 20/600 tabular、标签 12 muted。
  表面复用现有卡片（`.inv-card.inv-glass`），**不新建** tint/edge 的第二套材质。
- 实时设置：三行合成**一张卡**（卡片标题「实时设置」在卡上方 8px），行高 50、`padding: 0 16px`、
  行间 1px hairline、名称 14/600、说明 12.5 muted 右对齐 ellipsis、尾部 chevron 16。
- 生成时间：移进 **hero 行右侧**（`margin-left:auto`、12px、`padding-bottom: 2px`、不换行），
  toolbar 不再出现 `kind:'stamp'` 的 action；hero 由 `header()` 返回 `{ title, subtitle, stamp }`，
  shell 负责摆放（视图只给数据，不自己定位）。

### 2.4 左栏（NavRail）

| 量 | 现在 | 目标 |
| --- | --- | --- |
| 轨道宽 | 204 | **200** |
| 轨道内边距 | 10 | **8** |
| 项高 | 36 | 36（不变） |
| 项圆角 | 22（container） | **12**（`--inv-radius-control`） |
| 项内边距 / 图标间距 | `0 10` / gap 8 | `0 10` / gap 8（不变） |
| 选中 | 整块 11% 填充 | **10% 填充 + `inset 2px 0 0 <accent>` 左轨**，字重 600 |
| 组标题 | 13/600 | **11px / 600 / letter-spacing .08em**，首组 `padding-top: 4`，其余 `12px 10px 4px` |
| 组间 | 无 | **1px `--inv-hairline` 分隔线**（`margin: 8px 2px 0`） |
| 图标 | 无 | **六项各一枚 16px 线性图标**：`stroke: currentColor`、`stroke-width: 1.8`、`fill: none` |

- 选中填充仍取**一套**定义（`--inv-rail-active-bg: rgba(255,255,255,.10)`，与现有 `.11` 同源同用途，
  只把数值落到冻结值），蓝轨用现有 accent token（`--dsw-alias-button-info-fill, #4176e6`）。
- 图标来源：**`20-shell/20-panel.js` 的 `groups[].items[].icon` 下发**（`navRailFor` 里逐项写
  `icon: 'grid' | 'folder' | 'globe' | 'message' | 'refresh' | 'lock'`）；`20-shell/10-rail.js` 只做
  `item.icon ? h(Icon, { name: item.icon, size: 16 }) : null`，**不在 NavRail 里建 key→icon 映射**，
  也不在 rail 分片里 import 视图常量。新增视图 = panel 里多一行数据，shell 与 rail 不用改。
- 图标清单：复用已有 `refresh`（同步）、`lock`（凭据保险库）；新增 `grid`（总览）、`folder`（工作区）、
  `globe`（Web 搜索提供方）、`message`（提示词注入）。新增的四条 path 抄 `preview.html:101-108`
  的样张 SVG（24 viewBox、1.8 stroke、round cap/join），加进 `20-primitives.js` 的 `Icon` 表，
  **不引入图标库**。

---

## 3. 验收

「实机渲染验收」不是单测通过；单测只负责**守住数值不再回退**。

1. **结构性（构建）**：`node scripts/build-inventory-client.mjs --check` 绿（`client.js` 只能由构建产出，
   禁止手改）。
2. **数值（单测，带反向验证）**：新增 `packages/dsh-inventory/test/issue-532-inventory-layout.test.mjs`，
   以现有 client 测试 harness（`test/support/panel-boot.mjs`）渲染后断言：
   - `S.sectionHeadRow.marginTop` 不存在 / 等于 0，`S.section` 面板间距 = 8；
   - `S.row.minHeight === '56px'`；左栏 `width 200 / padding 8 / 项 minHeight 36 / radius 12`；
   - 选中态含 `inset 2px 0 0` 与 10% 填充；组标题 `11px/600`；
   - 折叠段无 notice 槽、bar 有 `⚠ N`；展开段 notice 是 body 的**第一个**子节点；
   - 统计 `repeat(4, ...)` + 格间分隔线；hero 含 stamp、toolbar 无 stamp。
   - **反向验证**：把实现改回旧值（33 的成因：`sectionHeadRow.marginTop=16`；11% 填充；22 圆角；
     44 行高）任一条，测试必须变红。
3. **实机渲染（headless，不抢前台）**：用 headless 浏览器加载真实 `client.js` 构建产物，
   逐视图（总览 / 工作区 / 同步 / 提供方 / 提示词 / 凭据）打开、展开三段落，
   `getBoundingClientRect` 量：块 16、段头→面板 8、行 56、左栏 200·8·36·12、选中填充 10% + 2px 轨；
   深浅两色各一轮；截图存 `.tmp/`。
4. **交互不回退**：折叠/展开、开关、搜索、实时设置三行跳转、`⚠ N` 折叠态可读 —— 实机点一遍。
5. **全量闸**：`pnpm test`、`pnpm verify` 全绿（多会话共用 checkout 时用 `node scripts/verify-clean.mjs`）。

## 4. 不耦合约束（工程约束）

- **间距/圆角只有一套定义**：JS 侧只经 `SPACE` / `space()` / `RADIUS`，CSS 侧只经 `--inv-*` 变量；
  视图里禁止新的 `16px` / `8px` 字面量（有例外必须在 spec 变更记录里点名）。
- **primitive 不认识业务**：`Section` 只收 `notice`（节点）与 `warnCount`（数字）两类入参，
  不知道 warnings 的语义；视图负责把 host 的 warnings 折成这两样。
- **shell 不认识路由**：`NavRail` 不建 key→icon 映射，图标随 `groups` 数据下发（见 §2.4）。
- **不新增运行时依赖**，不引入图标库，不新建材质/表面（唯一表面栈仍是 `.inv-glass`）。
- **不改 host**：`lib/`、`index.js`、路由、payload、缓存语义一行不动；本 issue 的 diff 只落在
  `packages/dsh-inventory/client/**` 与 `test/**`（外加 docs）。
- 用户铁律 #1：不抢前台/鼠标焦点；渲染验收一律 headless（`.inv-*` 面板与真实 GUI 同一份 client.js）。

## 5. 边界（明确不改）

- 包名、`cordis.patch.yml` 的 `- id:`、HTTP 路由、locale key 名、`client.js` 构建流程。
- 六个视图的**内容结构**与交互语义（实时设置仍是三行跳转，不合并页面）。
- `main` 分支与合并动作（等 merge 口令）。
- `package.json` 的 `version`（PR 节点统一升）。

## 6. 工单（DAG → `.flow/532.json` 的 tickets）

| id | 工单 | 依赖 |
| --- | --- | --- |
| 1 | 开工：issue、分支、spec 与设计冻结 | — |
| 2 | 间距 token 与 Section 几何（块 16 / 段头→面板 8 / 卡内 10–12） | 1 |
| 3 | 告警归位（body 首行 + 折叠 `⚠ N`） | 2 |
| 4 | 行骨架统一（56 行高、分隔线、徽标列） | 2 |
| 5 | 实时设置合卡 + 统计四等分 + 生成时间入 hero | 2 |
| 6 | 左栏重排（200/8、36/12、10% + 2px、11/600 + 分隔线、icon 下发） | 1 |
| 7 | 回归测试与反向验证（旧几何值必须变红） | 2–6 |
| 8 | 实机渲染验收（headless 量距 + 逐视图操作 + `pnpm test`/`verify`） | 7 |
| 9 | 双轴 review、升版、PR 与 CI（不合并） | 8 |
