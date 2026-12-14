# CHANGELOG

One repository, nine independently versioned bundles. Every entry names the
bundle it belongs to; the tag on each release is `<package-name>@<version>`
(for example `dsh-inventory@0.2.0`).

Version discipline (enforced by `node scripts/check-bundle-versions.mjs`, wired
into `pnpm verify`): **changing a bundle's code requires bumping its version**.
A bundle whose shipped files changed after its last release tag fails the gate;
test-only changes are exempt.

## Unreleased

> 本段现有 111 个条目
### dsh-inventory 0.18.0 — 工具管理页段间距、告警归位与左栏重排(#532)

**问题**：#531 把面板重构成设计系统后，整页布局还差最后一轮。实测两处红线：折叠段与其下一段之间 33px，
而段头到面板 16px —— 同一个「间距」有两份定义（页面列 gap 16 与段头行 marginTop 16 叠加；折叠态还多渲染
一个带 16px paddingTop 的告警槽，在下一段前留下残余高度）；告警是整段级信息，却停在段头与所属列表两张卡片
之间，把本该连在一起的一对表面切开。左栏仍是 204/10、36 高 22 圆角的六个胶囊，而右侧已统一到 12px 控件，
两侧不是一个家族。

**改法**：只改设计层，host / 路由 / payload / 文案 key 一行未动。

- 间距：块与块 16（唯一 owner 是页面列 gap，删掉段头行自己的 marginTop）；段头→面板 8，新增
  `--inv-section-gap` 与块间距分属两个值（`--inv-rhythm` 仍 16）；卡内竖向收敛到 10–12、横向 16。
- 告警：展开时进所属列表 body 的首行（左 2px 警示轨 + 底部 1px 分界），折叠时在段 bar 右侧显示 `⚠ N`；
  标题带总数（新增 locale `warningsCount`，按 `items.length` 插值），页面级告警仍不带计数。
- 行骨架：行高 44 → 56、padding 9/16、行间 1px hairline、徽标列不换行。
- 总览：三个实时设置入口合并成一张卡（三行、行高 50）；统计 `repeat(4,minmax(0,1fr))` + 格间 1px 分隔线；
  生成时间从 toolbar 移进 hero 行右侧（`header()` 返回 `stamp`，shell 负责摆放）。
- 左栏：200 / padding 8、项 36 高 / 圆角 12、选中 10% 填充 + `inset 2px 0 0` 蓝轨、组标题 11/600 + 组间
  1px 分隔线、六项 16px 线性图标（复用 refresh/lock，新增 grid/folder/globe/message，仍不引图标库）。
  图标由 `20-panel` 的 `groups[].items[].icon` 下发，`NavRail` 只渲染可选 icon，不建 key→icon 映射。

**验证**：包内 778 tests / 776 pass / 0 fail / 2 条已授权 win32 skip；`pnpm verify` ok（9 bundles）；
`node scripts/build-inventory-client.mjs --check` 绿。headless 实机量距（954 / 1280 两档、四次加载）：
块 16×7、段头→body 8px、折叠残留 0、行 56、左栏 200/8/36/12、icon 16、active 10% + 2px 蓝轨、统计四等分；
consoleErrors / exceptions / logErrors 全 0、无横向溢出。真机面板（live）待用户验收。详见
`docs/specs/issue-532-inventory-layout.md` 与 `packages/dsh-inventory/VERIFICATION.md` §16。

### dsh-inventory 0.17.0 — host/client 双侧按域解耦 + 面板设计系统(#531)

**问题**：`index.js` 虽在 #529 拆过一次，但 `lib/` 30 个模块仍是平铺导入、跨域直接读写对方状态，
循环依赖只能靠人记；client 的 12 个分片按「样式 / 共享 UI / 各视图」混排，`20-styles.js` 一个文件
同时装 token、布局与伪状态，每个视图自己拼卡片、自己造提示块；面板上有三处已确认的显示缺陷：
「显示已隐藏」出现在无关子视图、段头到展开面板的间距与其他块不同源、注意事项块与其它控件不同形。

**改法**：不新增运行时依赖、不扩接口，先把重复与死代码删掉再谈结构。

- host：新增 `lib/shared/{snapshot-cache,mcp-client}.js` 收口跨域可变状态与 MCP 模块常量；
  `lib/domains/` 建 9 个域入口（snapshot / skills / mcp / workspace / vault / sync / update / commands），
  跨域只走入口，`index.js` 收成 171 行装配层（导出、`name`/`inject`/`apply`、`SURFACE` 路由表）
- client：分片按层重组为 `00-runtime / 10-design / 20-shell / 30-views / 90-locale / 99-boot`，
  `client.js` 仍是构建产物（`node scripts/build-inventory-client.mjs`）
- 设计系统：`10-design/00-tokens` 只留一套 4px 刻度；`20-primitives` 一处定义
  Field / Input(secret) / TextArea / Select / Hint / ValueRow / Button / Notice / ListRow / SectionBar；
  五个配置视图里自造的 toast / notice / warn / 内联 label 全部删除，统一成 `Notice(tone)`
- 逻辑缺陷：「显示已隐藏」只出现在技能相关面（总览技能段、工作区详情技能段），
  其余五视图与插件更新槽为 0；段头→面板与块间间距同源（8px 组内 / 16px 组间）；
  注意事项块改用与其它条目同一套 icon 位与左缘；段头/折叠头补 `:focus-visible` 焦点环
- 功能修复：快照的 MCP 段此前只认 `@deepseek-ai/dsh-mcp-client` 行，本机已迁到
  `@deepseek-ai/dsh-mcp-manager/server`，导致线上 MCP 段恒为空——改为谓词 `isMcpServerModule()`
  同时识别两类行（本机 `counts.mcp` 0 → 6），payload 形状与错误文案未动
- 正确性：并发快照请求加序号（旧响应不再覆盖新响应）、已有数据时刷新失败不再静默（常驻 Notice + 重试）、
  提示词读取失败可重试、`disabledReason` 不再把「不可读」误标成「项目级技能」、sync busy 改多标签计数
- 测试：新增 4 个 issue-531 测试文件（视图契约 / 配置视图 / 总览与工作区 / mcp-manager 行）+ t9 回归集，
  并清掉 24 个历史死 locale 键与 5 个死 ctx 键

**破坏性**：无对外契约变化——路由名、method、payload 形状、状态码、错误文案、`cordis.patch.yml` 行 id
与包名全部未动；「更新两条路由不做 origin 校验、其余八条校验」的差异原样保留。
内部文件布局变化（`lib/*` 与 `client/*` 的路径）属包内结构，不构成对外 API。

**验证**：包内 764 tests / 762 pass / 0 fail / 2 条已授权 win32 skip；`pnpm verify` ok（9 bundles）；
`node scripts/build-inventory-client.mjs --check` 绿。非单测验收见
`docs/specs/issue-531-inventory-verification.md`（真实 apply + 真实路由 smoke 12 PASS、6 视图 + 详情 +
更新槽 headless 全部 exit 0、24 张截图）。行为冻结：同一 stub ctx 下 HEAD 与重构后的 snapshot payload
除 `generatedAt` 外无差异（归零后逐字节相同，见 PR）。

### dsh-inventory 0.16.2 — index.js 拆成职责单一的模块(#529)

**问题**：`index.js` 1665 行、约 60 个顶层函数平铺在一起——快照聚合、路径与 patch 工具、
全局开关、工作区分配、仓库迁移、同步、插件更新全挤在一个文件里，改一处要在 1600 行里找定位；
路由注册还有三种写法（直写 / `{status,payload}` 包装 / 带 origin 校验），
「哪条路由先判方法、哪条先判来源」只存在于各 handler 的书写顺序里。

**改法**：只做结构重构，对外契约一字未改。

- `index.js` 只剩装配：常量、提示词段落、一张 `SURFACE` 路由表（178 行）
- 新增 `lib/snapshot-service`（快照+缓存）、`skill-roots`、`host-env`、`mcp-declaration`、
  `global-toggle`、`workspace-assign`、`vault-routes`、`sync-routes`、`plugin-update-routes`
- 新增 `lib/http-routes`：方法/来源/请求体/错误包装走同一条注册路径，各路由原本
  是否做 origin 校验的差异用 `guard` / `guardedFirst` 显式保留——不新增也不减少任何一条校验
- 新增 `test/issue-529-index-structure.test.mjs`（6 条）：先于重构写完并跑绿，
  锁定路由注册顺序、快照缓存、先判方法再读 body、两条更新路由的 403 顺序、`sync/config` 的 GET

**自查纠正**：重写提示词段落时丢了 #69/#70/#73 三条内容（`workspaces.test.mjs` 抓到，已按原文恢复）；
`plugin-update/apply` 一度丢掉 `performUpdate` 的回帧（已恢复为 handler 持有 `res`）。

**验证**：`pnpm verify` ok（9 bundles）。inventory 包 717 pass / 11 fail，
11 个失败在改动前就已在 main 上存在（#290 权限位、skill-catalog CLI、fleet 克隆），与本次无关。
(计数由 `test/docs-contract.test.mjs` 对 Unreleased 段逐条 `### ` 标题比对,不手算)。#314(2026-11-29)归档后从零累计,新条目随版本提升写在下方。

### dsh-inventory 0.16.0 — 面板 UI 全量重构为液态玻璃(#528)

**问题**：工具管理面板的「玻璃」是内联样式画的假表面——渐变 + 13% 描边 + 内阴影 +
40px 投影，`backdrop-filter` 在 #500 里被显式禁掉（平底上没有东西可折，`saturate()`
只会让子控件发光）。表面写内联还带来第二个代价：伪元素、媒体查询、`prefers-contrast`
全都用不上，六个视图各拼各的卡片，没有统一层结构。

**改法**：按 `kurumi1ksllq/desktop-stack` 的 `docs/GLASS.md` + `styles/liquid-glass.css`
（GPL-2.0，配方源自 gitee.com/greyd097/yzrt）**重写一套自己的实现**，类名/令牌/结构都不照抄：

- 背景**只有一层平色**（不带网格、渐变、光斑、任何装饰），玻璃只长在控件上：
  工具栏、导航栏、卡片，以及**按钮本身**——胶囊、导航标签、搜索框、图标按钮、
  状态胶囊都带自己的玻璃材质（半透明白底 + 亮边 + 内阴影 + 投影），
  只有选中态/主按钮仍用品牌蓝填充。第二轮补齐了四个漏掉的表面：普通
  `.inv-btn`（返回、刷新、分区头、toast 关闭）静止态原本透明、表单字段
  （`S.field` 只剩布局，材质交给 `.inv-field`）、折叠头、开关的轨道与滑块。
  所有 hover/active 填充也从灰混色改成半透明白，不再出现「灰色按钮」。
  第三轮按真实截图补齐：**分区头**（Web 搜索提供方 / 凭据保险库 / 提示词注入 /
  插件包那一排可展开条）原本是贴在页面上的纯文字，现在是整行玻璃条
  （`.inv-section-head`：双向对角亮边 + 内阴影 + 投影 + 悬停加亮）；错误条
  （`.inv-toast`）与提示条（`.inv-notice`）也换成带亮边的玻璃；宽卡片的 45° 高光
  单独调淡（`.inv-card.inv-glass`），否则 700px 宽的一条光带会像一片渐变污渍。
  第四轮：分区头虽然有玻璃了，但和旁边的胶囊/按钮**不是同一种液态玻璃**——根因是
  材质被逐个控件手抄（2 层阴影一套、4 层一套、没阴影一套）。现在只留**一套 body
  令牌**（`--inv-body-bg` / `--inv-body-shadow`，以及 hover / active 两档），
  胶囊、图标按钮、搜索框、导航标签、分区头、折叠头、toast、notice、表单字段全部
  共享它，只有圆角和尺寸不同；hover/active 是把同一条 body 提亮，而不是换配方。
  面板卡片仍保留六层（700px 宽用同一套 rim 会像画框）。
  第五轮：圆角原来有 9/10/12/14/16/18/20/22/999 共九种，彼此对不齐。收敛成
  **两档令牌**：`--inv-radius-control: 12px`（胶囊、按钮、图标按钮、导航标签、
  搜索框、分区头、折叠头、toast、notice、表单字段、状态胶囊）与
  `--inv-radius-container: 22px`（卡片、工具栏、导航栏）。999px 只留给开关的轨道
  与滑块（方形开关就不叫开关了）和 7px 状态点。圆角的内联写法全部删掉——内联会
  压过令牌。
  第五轮补丁：分区**内容面板**（`.inv-panel`）原来跟着卡片走 22px，可它和上面的
  12px 分区头只隔 4px，两条弧差得太明显。面板改为钉在 `--inv-radius-panel`
  （= 控件圆角），通过 `--inv-glass-r` 生效，`::before` / `::after` 一起跟随。
  完整复查（第七轮）：新增「全视图覆盖」测试，把七个视图逐个渲染出来检查
  （内联圆角 / 未上材质的控件 / 裸文字叶子 / 每个视图是否真的挂上玻璃），
  并要求每条渲染路径的圆角只落在 12px / 22px / 999px 上；另外把导轨分组标题
  （概览 / 配置）标记为 `.inv-rail-group`（分隔标题，不上材质），避免它被当成漏网控件。
  第八轮（像素实测）：把分区头从 12px 改成与卡片相同的 22px。理由是量出来的——
  在 1532×994 的渲染结果里，45px 高的整行头用 12px 弧时首行内缩只有 6 个设备像素
  （≈5 CSS px），落在卡片 22px 旁边就像一条发丝；改成 22px 后首行内缩 21 个设备像素，
  两条弧读起来是同一个家族。分区内容面板跟着它一起走（`--inv-radius-panel` →
  `--inv-radius-bar` → 卡片圆角）。仍然只有两档：12px 紧凑控件、22px 容器/整行条。
  第九轮（左侧面板）：导轨标签是 36px 高，12px 圆角占满了整条左右边（弧高比 0.33），
  摆在 22px 的导轨里像一片叶子、和 22px 外框打架。新增 `--inv-radius-tab: 8px`
  （与 12px 胶囊同一弧高比 0.25，比导轨低一档），导轨外框仍是 22px，
  标签与外框之间的落差就是「容器 vs 项目」的层次。实测：标签首行内缩 5 设备像素
  （此前 12px 版本约 10）。
  第十轮（左侧面板定型）：8px 在 22px 的导轨里仍然是「两种弧」，用户仍然判定不统一。
  最终把导轨标签钉成 `--inv-radius-tab: var(--inv-radius-container)` ——
  导轨与标签**共用同一个 22px**，左侧面板里只剩一种弧；分区头回到 18px 这一档
  （12px 在 45px 高的整行条上像发丝，22px 又和卡片分不出来），分区内容面板跟随它。
  当前刻度：8/12px 已退役于导轨，实际只剩 **12px 紧凑控件 / 18px 整行分区条 /
  22px 容器与导轨标签 / 999px 开关与状态点**。
  第十一轮（纵向节奏）：中间内容列的块间距统一到 **16px**。此前标题区、工具行、
  搜索框、统计卡、分区头分别用 10 / 14 / 12 / 14 / 16，实测出来的间距是
  12、10、11、9、8 px，没有两个一样；现在实测全部为 16（分区头与分区面板之间
  原本 2px，也并为 16）。新增 rhythm 用例：内容列里任何 `marginTop` / `paddingTop`
  只要不是 16px 就判红。
  第十二轮（分区内部）：分区头与它下面的内容面板原本贴在一起只隔 **2px**（`S.card`
  上遗留的 `margin-top: 2px` + 面板紧跟），实测就是截图里那条 2px 缝。现在分区头与
  面板之间也有 16px 节奏：新增 `.inv-section` 包装层负责「上一个块 → 分区头」的
  16px，`.inv-section-body` 负责「分区头 → 面板」的 16px，面板上残留的 2px 由
  `.inv-section-body.inv-panel { margin-top: 0 }` 清掉。同时修掉一个真 bug：
  分区头作为 flex 子项会被列向容器压缩（高度从 45 变成 47、标题换行），
  补 `flexShrink: 0` 与 `minWidth: 0`，长提示改为省略号而不是撑出列宽。
  第十三轮：那一轮把分区头与面板拉开到 16px，等于把它们拆成两张无关的卡片——
  用户看到的仍是「两个框」。现在把一条分区当作**一个组**：组内 8px（头与面板），
  组间 16px。实测：`barToPane: 8`，块间距 `[16, 16, 16]`。
- 玻璃本体：六层阴影（两对斜对角硬/软 rim + 内阴影 + 两段外投影）、`::before`
  内圈 `blur(8px)`、`::after` 45° 高光 `blur(3px)`，全部走 `--inv-*` 令牌。
  不用 `backdrop-filter`：平底上没有东西可折，它只会多一层合成。
- 表面从内联搬进样式表：`S.card` / `S.insetCard` 只剩布局，卡片一律
  `inv-card inv-glass`；卡片内的分块是 `.inv-inset`（不叠玻璃）。
- 黑底：面板是**固定的 DSH 暗色 ramp**（页面 `#0b0c10`、玻璃 6% 白、文字 `#f2f4f7`），
  宿主别名在 `.inv-page` 上重新声明，所以内联样式读到的 `--dsw-alias-*` 也落在这条暗色
  ramp 上——宿主就算渲染浅色主题，面板也是黑的。强调色/状态色仍取宿主 token，
  品牌蓝、红、绿不另发一套。
- 没有对比度/亮度滤镜：文字直接对平底做 WCAG 校验（主文字 ≥12:1、次要文字 ≥5.5:1），
  不靠滤镜去救可读性。
- 无障碍降级齐全：`prefers-contrast`（硬边 + 关高光）、`forced-colors`（系统色方块）、
  `prefers-reduced-motion`（动效归零），两个装饰伪元素 `pointer-events: none`，
  玻璃不写 `z-index`（只 `isolation: isolate`）。

**测试**：`assertGlassSurface`（钉内联假玻璃）换成 `assertGlassCard`（钉「类名在、
内联表面不在」）；滚动宿主/卡片的锚点改到 `.inv-scroll` 与 `inv-card` 类名；
新增 `test/issue-528-liquid-glass.test.mjs` 5 项（三层结构与不叠玻璃、配方细节、
对比度预算、四种降级、令牌来源）。反向验证 4 条：删 `contrast()`、把 45° 改直、
把表面写回内联、把内嵌块换成玻璃——都会变红。

**验证**：dsh-inventory 全量 718 项，707 绿；11 红与本改动无关（Windows 上
`chmod` 不生效、`skill-catalog` CLI 的 `E:\E:\` 路径拼接、`bootstrapRepoClone` 的
git 克隆），在未改动的 HEAD worktree 上同样 11 红、702 绿。

### dsh-inventory 0.15.44 — 适配 DSH 0.3.0-rc.1(#527)

**问题**：`engines.dsh` 停在 `^0.2.0`，运行版本是 `0.3.0-rc.1`。DSH 在
`engines.dsh` 存在时按它单独判定兼容性，于是整个 bundle 被判 `incompatible-version`
跳过（`rows: []`）——Inventory 页、`inventory-gate` 的 MCP 挂载、`prompt-inject`
行都没有加载。

**修法**：`engines.dsh` 改为 `^0.3.0-rc.1`（下界按 `references/dsh-version.md` 取
运行版本原文，含 prerelease 后缀），版本 0.15.43 → 0.15.44。

**核查**：按 `dsh-upgrade-plugin` 分类为 stale declaration，不是 changed surface——
`cordis.patch.yml` 的 insert 语法、`dsh.client`（platform / immediately / inject）、
`@deepseek-ai/dsh-mcp-client` 包、client inject 的三个模块，以及 inventory 用到的
`ctx.effect/on/emit/get/inject/plugin/logger` 与 `ctx.skills/systemPrompt/tools/webServer/workingDirectory`
在 0.3.0-rc.1 里都还在。安装包内没有 `docs/upgrade-guide/`，故逐面核对。

**门禁同步**：`scripts/check-bundle-versions.mjs` 规则 1 原本硬编码
`EXPECTED_DSH_RANGE = '^0.2.0'`，inventory 的声明一改准确，`pnpm verify` 反而红。
改为「声明必须接受目标运行时 `DSH_TARGET_VERSION`」，判定走新增的
`scripts/lib/semver-range.mjs`（真 SemVer 语义：`^0.3.1`、`^0.3.0-rc.2` 这类下界高于
目标的声明会被报错——中间一版按小版本行正则匹配会放行它们，而那正是本 issue 的
失效模式，已被双轴 review 抓出并修掉）。未迁移的 0.2 线降级为迁移 note、不阻断，
删除条件写在 `LEGACY_DSH_LINE` 注释里。

**验证**：新增 `test/dsh-version-contract.test.mjs` 2 项、`test/semver-range.test.mjs`
8 项、`test/check-bundle-versions-engines.test.mjs` 7 项。反向验证：`engines.dsh` 改回
`^0.2.0` 即红；把 `DSH_TARGET_VERSION` 改回 `0.2.0` 即红；把判定换成小版本行正则，
`^0.3.1` 用例即红。inventory 实测 713 tests / 702 pass / 11 fail，失败清单与改动前
基线逐条相同（Windows chmod 权限位、skill-catalog CLI、git 可执行文件探测）。
`pnpm verify` 绿：9 bundles ok，8 个未迁移包各一条 legacy note。
`plugin_manager list_bundles` 中 dsh-inventory 不再带 `incompatible-version`，
`rows` 展开为 inventory / inventory-gate / prompt-inject 三行。

### @michengai/dsh-agency-agents-fork 1.4.5 — 召唤的专家不再丢人设(#521)

**问题**：`agent/created` 监听器注册在根 ctx 上，没有带 `{ global: true }`。宿主是用**子代理的 scope
carrier** 发这个事件的（`ctx.serial(entry.carrier, 'agent/created', …)`），cordis 的 `_resolve` 按
`hook.global || filter.call(thisArg, hook.ctx)` 过滤监听器，根 ctx 上的非全局监听器被直接滤掉——回调
从不触发，人设 section 与工具过滤都到不了子代理，子代理拿到的是通用编码助手人设。整条链上一条日志
都没有，失败完全静默。对照：宿主 `dsh-api-session-controller` 正是用 `{ global: true }` 注册才收得到
子代理的 `agent/created`。

**修法**：
- `ctx.on?.('agent/created', handler, { global: true })`。
- 注册表查不到子代理配置时打 `console.warn`——这是该链上唯一的静默失败点。

**验证**：新增 `test/issue-521-persona-injection-global.test.mjs` 4 项，对**源码与构建产物**分别断言
监听器注册为 global、且带可观测日志（本工作区不装 `@deepseek-ai/*` peer 包，无法 import 产物做行为
测试，故用结构契约）。反向验证：去掉 `{ global: true }` 或删掉日志即变红。

### dsh-deep-ptc-mode 退役 — 整个 bundle 删除(2026-12-13,用户要求)

**变更**:按用户「可以删除了,以后不要了」的决定,删除 `packages/dsh-deep-ptc-mode` 整个 bundle,
连同它的 8 个 cordis 行(deep-ptc-settings / ptc-runtime / bash-sandbox / pwsh-sandbox / tool-bash /
tool-pwsh / dsh-stall-governor / git-bash-tool)。随包消失的行为:⓪ 命令执行纪律(order=20000)、
执行环境/工具兼容/可达性三段注入、PTC 会话模式与失速治理双引擎、Windows 上的 Git Bash 工具替换。
本仓库 bundle 数 10 → 9。

**连带改动**:根 `README.md`(表格 / 安装片段 / 计数)、`AGENTS.md`(目录速览、纪律文本谱系段删除、
退役注记)、根 `package.json` 描述、本文件头、`scripts/check-profile.mjs` 与
`scripts/verify-packages.mjs` 的 bundle 清单、`pnpm-lock.yaml` importer、
`test/docs-contract.test.mjs`(删 deep-ptc README 版本契约)、`test/copy-drift.test.mjs`、
`test/locale-contract.test.mjs`、`test/scripts-test-globs.test.mjs`、`docs/update-scheme.md` 范围行、
`docs/prompt-injection-inventory.md` 注入表、`docs/README.md` 维护规则。

**验证**:`pnpm install --frozen-lockfile` 不改 `pnpm-lock.yaml`;`pnpm verify` + `pnpm test` 全绿。

### dsh-inventory 0.15.43 — 工具管理面板 UI 审查收尾(#510 #511 #512 #515 #516 #517 #518 #519)

**问题**：一次客户端 UI 审查发现 8 处缺陷，全部在浏览器半、无接口变更：

1. **#510 period-end 重置倒计时冻结**：`80-websearch.js` 的 `ticking` 只覆盖冷却，`resetKind:'period-end'`
   且无冷却的提供方，「重置」行倒计时静止不跳动。
2. **#511 技能行缺少进行中反馈**：`40-workspaces.js` 的 `skillRowNode` 没有 MCP 行那样的 spinner 分支，
   点技能开关后只有全局禁用、无行内反馈。
3. **#512 主视图刷新无加载反馈**：`95-panel.js` 已有数据时点刷新，骨架分支不触发，刷新按钮不转圈、无文案。
4. **#515 隐藏技能名永不清理**：`95-panel.js` 的隐藏列表只按用户操作增删，不与快照对齐，已删除技能仍留在
   localStorage 并计入「显示已隐藏 N」。
5. **#516 统计反映筛选后数量**：`95-panel.js` 的统计卡片与导航 rail 用筛选后长度，搜索或隐藏官方包后同步缩水。
6. **#517 审计末行边框判断错**：`70-vault.js` 用 `audit.length - 1` 判断末行，超过 40 条时第 40 行仍带底边。
7. **#518 客户端死代码**：`60-sync.js` 的 `selfPublished`（只出现在 `+ (selfPublished ? '' : '')`）、
   `70-vault.js` 的 `readFile` 与 `exportForm`/`importForm` 状态均为从未落地的死代码。
8. **#519 信息性提示无关闭途径**：`95-panel.js` 的 `globalNotice` 与 `90-prompt.js` 的「已保存」提示
   没有关闭按钮，用户想主动消除时无途径。

**修法**：
- `ticking` 扩展为「存在冷却，或存在 `resetKind:'period-end'` 且 `resetsAt` 在未来的提供方」。
- `skillRowNode` 增加与 MCP 行一致的 spinner 分支；导航刷新按钮在 `status==='loading'` 时显示 spinner。
- 快照加载后用 `pruneHiddenSkills` 把已不在 `data.skills` 的隐藏名剔除并写回。
- 统计与导航 rail 改用服务端返回的过滤前 `data.counts`，缺失时回落到过滤前数组长度。
- 审计末行判断改为切片后的长度 `Math.min(audit.length, 40) - 1`。
- 删除 `selfPublished`、`readFile`、`exportForm`/`importForm` 死代码（`selfPublished` 的落地需要新增
  未请求的「本机未发布」UI 文案，仓库无对应 locale 键，按 spec 允许的第二条路删除）。
- `globalNotice` 与提示词「已保存」提示各加一个关闭按钮。

**验证**：新增 8 个测试文件共 16 项（`test/issue-510…519-*.test.mjs`），全部反向可验证——去掉对应实现
即变红（已实测）。既有 `client.test.mjs` 的两处 fixture 同步修正：`toggleSnapshot` 与基础 `SNAPSHOT` 的
`counts` 此前与数组不一致，#516 改用服务端计数后必须自洽。dsh-inventory 全量 711 项，本机 700 绿，
11 项为与本次改动无关的既有环境性失败（#290 文件权限、CLI keep、bootstrapRepoClone，干净树上同样红）。

### dsh-inventory 0.15.42 — 长提示不再被自动清掉(#513)

**问题**：两类提示固定时长自动清除，信息量大的内容读不完：

1. **凭据导入汇总**：`70-vault.js` 的 notice effect 对所有提示一律 3 秒清除。「导入汇总」是一行五项统计
   （新增/更新/跳过/冲突/较新），3 秒读不完。
2. **插件更新失败详情**：`97-apply.js` 在 `finally` 里无条件 `setTimeout(..., 1500)` 清 note，失败时
   `payload.detail` / `payload.error` 同样 1.5 秒后消失——而这是失败原因唯一的展示位置。

**修法**：
- 导入汇总单独记为 `importSummary`，自动清除的 effect 跳过它，并给它一个「关闭」按钮（短提示仍自动清除）。
- 更新 note 改为按成败分流：成功 1.5 秒后清除（照旧），失败保留到用户下次操作。

**验证**：新增 `test/issue-513-notice-auto-clear.test.mjs` 3 项（导入汇总跳过自动清除 / 失败详情不被清除 /
成功仍自动清除）。反向验证：去掉汇总的跳过判断、或把 `if (ok)` 改成恒真，均变红（已实测）。

### dsh-inventory 0.15.41 — 切换视图不再丢弃未保存输入(#509)

**问题**：侧栏导航切视图时组件被重挂载，未保存的输入丢失：

- `WebSearchProviders` / `CredentialVault` / `PromptInjector` 在「总览」里挂在 Section 卡片内、
  在各自专用视图里挂在独立 wrapper 内——**两条父链不同**，React 视为两个实例，导航即重挂载。
  提示词半截文本、凭据选中项、提供方选中项全部丢失。
- `SyncPanel` 同样只在 `view === 'sync'` 分支里渲染，切走即卸载；它的表单态由 `seeded` ref 持有，
  重挂载后 ref 归零，表单被服务端重新 seed，用户编辑被覆盖。

**根因（第一版修法错了）**：最初只把两处的 key 统一成 `providers`/`credentials`/`prompt` 就以为修好了。
**不够**——React 的 key 只在**同一个父节点内**区分兄弟；父链不同时，key 相同仍是两个实例。
独立审查实际比对了两条渲染路径的父链并建模验证，确认切视图仍会重挂载。

**修法**：每个组件只保留**一个挂载点**，由常驻宿主承载，视图切换只改显隐（`display:none` + `hidden`），
不再增删节点。总览里的三个 live 分区因此改为**跳转入口**（点击切到对应专用视图），不再原地展开——
原地展开与「单一挂载点」不可兼得，取舍已在代码注释里写明。

**验证**：`test/issue-509-view-switch-remount.test.mjs` 5 项钉住「每个有状态组件只有一个挂载点 / 由
persistentHost 承载 / 总览入口是跳转而非内嵌 / SyncPanel 不会因重挂载重置 seed」。反向验证：给任一组件
加第二个挂载点 → 2 项变红（**这是上一版测不到的失效模式：key 相同但挂载点重复**）。
另修正 `client.test.mjs` 的统计用例只统计可见节点——常驻后隐藏视图的节点仍在树里，原断言会误收。

**已接受代价**：折叠区不再原地展开，改为跳转到专用视图；隐藏宿主仍会挂载，折叠状态下打开面板默认多
**4** 个 GET（`/credential-vault/api/list`、`/audit`、`/prompt-inject/state`、`/inventory/sync`）。
「首次打开才挂载、之后常驻」需要 per-component 标志，未在本 issue 内引入。

### dsh-inventory 0.15.40 — 同步安装/发布失败透出服务端错误详情(#508)

**问题**：`client/60-sync.js` 的 `runApply` 先 `await response.json()` 消费了响应体，失败时又让
`detailOf(response)` 二次 `response.json()`。Response 的 body 只能消费一次，第二次读取抛错被
`detailOf` 内部的 `catch` 吞掉，于是面板只剩 `HTTP 500`——服务端返回的「磁盘满」这类真实原因
被丢掉，用户无从排查。同文件 `save()` 不预消费 body，所以那条路径正常；`runApply` 是唯一漏洞。

**修法**：`detailOf(response, parsed)` 增加可选的已解析 body 参数；`runApply` 自己读一次 body
（非 JSON 时置 `null`），再把结果交给 `detailOf`，不再二次读取。非 JSON 响应体仍回落到
`HTTP <status>`，不静默。

**验证**：新增 `test/issue-508-sync-apply-error.test.mjs` 4 项（error 字段透出 / results[] 逐项
透出 / 非 JSON 回落状态码 / 成功路径不受影响），mock 的 `json()` 按真实语义只允许读一次。
把 `runApply` 改回旧序后 3 项变红（已实测）。

### dsh-ecc-skills 0.6.3 — 登记为 DSH-plugins 第九个 bundle(#392)

**背景**:`gongyijie85/dsh-ecc`(ECC 技能提供 bundle,274 个 ECC 单文件技能,MIT)已 fork 至
`kurumi1ksllq/dsh-ecc`,现作为本仓库第九个独立 bundle 落地,可被 DSH profile `link:` 安装。

**登记**:在 `packages/dsh-ecc/` 落地 bundle 内容(`lib/`、`skills/`、`dsh.plugin.json`、
`cordis.patch.yml`、`README`、`LICENSE` 原样带入);`package.json` 与 `dsh.plugin.json` 的
`engines.dsh` 统一为 `^0.2.0`(满足仓库版本纪律),仓库地址指向 fork 后的
`kurumi1ksllq/dsh-ecc`,新增 `test` script(复用上游 `verify-provider.mjs` 功能冒烟测试)。
在 `scripts/verify-packages.mjs` 的 `EXPECTED`、`scripts/check-profile.mjs` 的 `SHIPPED`、
根 `README.md` 的 bundle 表与安装示例中登记,bundle 计数更新为九个。

**验证**:`pnpm verify` 全绿(bundle 结构、engines.dsh、test script、版本纪律);`pnpm test`
全绿(含 dsh-ecc 的 274 技能发现与 `get()` 冒烟测试)。

### dsh-websearch-failover 0.8.0 — 装上即生效：bundle 自带 web_search 接线 + 官方兜底（#475）

**问题**：0.7.x 只注册提供方，`web.searchProvider` 选中配置要用户手写进 profile 的 cordis.patch.yml——只装不配时插件全程空转（本机 runtime.json `stats:{}` 佐证），agent 的 web_search 一直走官方默认提供方。

**修复**：bundle 自己的 cordis.patch.yml 追加 `- id: web` 覆盖行（`searchProvider: websearch-failover` + 原样补写 `fetchProvider: http`），装上=生效、卸载=还原；profile patch 层在 bundle 之上，显式配置仍可压过。兜底：`available()` 翻转为声明式可用（宿主对已配置但不可用的提供方直接报错、没有退路），`search()` 在自家引擎失败（缺 providers.json、没 key、全停用、全冷却）时按宿主同款路由偏好转交官方 DeepSeek 提供方并标 `fallback: true`；取消（ABORTED）与调用方错误（BAD_QUERY）照常冒泡。

**验证**：`pnpm --filter dsh-websearch-failover test` 全绿（新增 test/issue-475-auto-activate.test.mjs：接线契约 + 兜底行为，删掉 yml 接线行即红）；`node scripts/verify-packages.mjs` 全绿（bundle 计数 8）。

### @michengai/dsh-agency-agents-fork 1.4.2 — 三段提示词改 ctx.inject 惰性注册,纪律段声明专家优先级(#391)

**修法**:`agency:discipline`/`agency:experts`/`agency:teams` 三段原为对 systemPrompt 的 `section()`
裸调,systemPrompt 服务未就绪时会在 10 个工具注册完成后抛 `TypeError`,导致"工具在场、三段全无"——
agent 永远看不到"该召唤专家、该拆解任务"的说明书,因而不会自动把问题分配给对应专家。三段改为先定义
section 对象,再经 `ctx.inject(['systemPrompt'], scope => scope.effect(() =>
scope.systemPrompt.section(...)))` 惰性注册,与 dispatcher/deep-ptc 的注入段同款,消除时序风险;
`src/index.ts` 与构建产物 `lib/src-CPtSZfTc.js` 同步(本仓无 tsdown 构建链,按同语义手工补丁)。
纪律段新增「专家与角色谁优先」条款:需要具体领域专才时优先 `summon_expert`,`delegate_role`
仅在没有对应专家或明确要求通用角色视角时使用。

**验证**:新增 `test/prompt-sections.test.mjs`(先红后绿,反向验证过:改坏 lib 任一 bullet 即红)
——锁 src 与 lib 纪律段逐条一致、三段经 inject 注册的结构契约、纪律段含优先级条款与继承豁免分支;
另做 mock 运行时验证(会话内,未落测——fork 依赖链不在本仓测试环境,lib import 缺宿主依赖):
systemPrompt 在场时 10 工具 + 3 段全部注册、根会话正常渲染;服务未就绪时 apply 不再抛 `TypeError`、
段落延迟注册。

### dsh-task-graph 0.1.0 — 并行任务拆分插件(#474)

**新增**:第九个 bundle `dsh-task-graph`,把宿主 workflow 引擎的并发能力包装成模型可自主调用的
任务图工具,提供「拆 → 校验 → 排程 → 满并发执行 → 收结果」完整链路(设计依据 `docs/plan-task-graph.md` #472)。

**新增工具**(注册在宿主平面,主 agent / teammate / 子 agent 同效):
- `plan_task({goal, maxUnits?})`:派拆解子代理(经引擎单发 `agent()` + plan schema)→ 校验器 7 条规则把关
  → 不合格把错误清单发回重拆(≤2 轮)→ 原子写计划文件,返回 `{planId, planPath, unitCount, waveCount, maxParallelism}`。
- `run_plan({planId, resume?})`:读计划 → 生成 workflow 驱动脚本 → 后台 job 启动 → 记 runId → 结果回写计划文件。
  同波单元经 `parallel()` 满并发,失败单元记 failed 不毁整段;`resume` 只重跑未完成单元。
- `plan_status({planId})`:读计划文件 + 已回写结果,返回每单元状态表 + 失败清单。

**架构**:四层洋葱——拆解器(planner)、任务图(DAG store:计划文件 + 校验器 + 状态机
`planned→dispatched→running→done|failed`,`retries ≤ 2`)、驱动器(driver:把 DAG 编译成 workflow 脚本)、
执行引擎(宿主已有,不造)。**不造执行引擎**:宿主已有槽池并发、fatal/null 双轨、job 生命周期。

**关键决策**:`WorkflowStartRequest` 无 per-run 并发覆盖字段(实测源码复核),故走引擎默认并发
(`min(16, cores-2)`);`maxUnits`(默认 12)是拆分粒度闸,与并发槽相互独立,槽位永不是瓶颈。

**流程集成**:`ctx.systemPrompt.section()` 注入路由规则(order 21000,排在执行纪律段 20000 之后),
≥3 个可数独立单元或存在先后依赖 → `plan_task`;单点任务仍走既有委派通道。

**验证**:新增 `test/` 下 7 个测试文件(validator 7 条规则正反例、graph 拓扑/波次/原子写/状态机、
driver-script 黄金样本、planner、plan-store、tools mock harness 端到端、bundle 清单),共 67 条全绿;
含反向验证(改坏实现测试变红)。`pnpm test` / `pnpm verify` 全绿。

### dsh-websearch-failover 0.7.10 — runtime.json 写失败不再报成功(#334)

**修法**:新增导出 `providerNeedsKey()`(`auth.type === 'basic'` 即不需要 key);search/probeAll 只在需要时
才解析 key;面板 `keyPresent` 按 `usernameEnv`/`passwordEnv` 是否解析得到值判定。

**修法**:新增 `writeRuntimeOrThrow()`;排序/启用停用/统计重置三个接口改用它,写失败抛 `state-write-failed`,
API 映射成 500 同码响应。搜索统计与余额读数这类附带写仍 best-effort,但失败会往 plugin.log 记 WARN,不再静默。

**验证**:新增 `test/issue-334-write-runtime-failure.test.mjs`(runtime 路径不可建时三个接口都返回
500 `state-write-failed`,先红后绿);包内全绿。

### dsh-websearch-failover 0.7.5 — 状态写入的临时文件按次唯一(#332)

**问题**:`writeState` 固定用 `${statePath}.tmp` 落盘再 rename。两个进程写同一份 state 时互相踩踏对方
的暂存文件;该路径上只要残留任何对象(崩溃的复制、目录),此后每次写入都静默失败——冷却记录与
启用/停用覆盖都走这条路。

**修法**:新增 `stateTempName()`(`${statePath}.${pid}.${uuid}.tmp`;同目录才能保证 rename 的原子性),
`writeState` 改用它。

**验证**:新增 `test/issue-332-atomic-temp.test.mjs` 3 条(先红后绿:固定临时路径上放一个目录时旧实现
写不进去;每次写入名字不同;正常写完无残留);包内 40 条全绿。

### dsh-websearch-failover 0.7.4 — `POST /stats/reset` 返回面板快照(#337)

**问题**:该路由返回裸 runtime 记录(`{version, order, disabled, balances, stats, updatedAt}`),而其余四个
路由返回 `{ok, generatedAt, providers[]}`;面板的 `normalizeProviders` 对前者必抛 `bad-payload`,
「重置」按钮实际不可用。

**修法**:路由改 async,先 `await resetStatsFn(id)`(走状态互斥),再 `return snapshot()`;响应与兄弟路由同构。
`test/test-t4web.mjs` 的旧断言编码了缺陷本身,改成断言快照形状与重置效果。

**验证**:`test/test-t4web.mjs` 9 条全绿(先红后绿:旧实现下 `the response carries the snapshot envelope` 失败);
包内 37 条全绿。

### dsh-credential-vault 0.6.13 — 提示词索引压平全部 Cf 格式字符(#326)

**问题**:`lib/hint.js` 的 `flatten` 自称最后一道防线,却只压平 C0/DEL/NEL/LS/PS;store.js 明令禁止的
Cf(零宽空格、BOM、bidi 覆盖/隔离)能通过遗留或导入条目进入系统提示词,在不改变长度的前提下伪装/重排文本。

**修法**:正则改为 `[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+`(带 `u`),仍替换为空格并 trim。Cf 覆盖比 store.js 的手写枚举更完整。
例外:`U+200D` 保留——它粘合 emoji 序列,而索引里的 NAME 必须与库里的键逐字一致才能被 `use` 回传。

**验证**:新增 `test/issue-326-flatten-cf.test.mjs` 2 条(先红后绿,7 个 Cf 样本逐个断言不在输出里);
包内其余测试与改动前同样的 3 条 Windows 既存失败(#327)。

### dsh-credential-vault 0.6.12 — listMeta 缓存键不再被同尺寸改写命中(#321)

**问题**:`listMeta()` 的缓存键是 `(mtimeMs, size)`。同尺寸改写 + 时间戳精度不足(或 `utimes` 回放旧 mtime)
得到同一个键,提示词索引会长期停在旧元数据上。

**修法**:`vaultStamp` 改用 bigint stat 的 `mtimeNs:ctimeNs:ino:size` —— ctime 用户态不可设置、ino 固定文件身份,
三者相加才能描述"这份文件没变过"。

**验证**:新增 `test/issue-321-listmeta-cache.test.mjs`(先红后绿:写 `alpha` → 钉住 mtime → 同尺寸改名为
`alpHa` 并回放 mtime → 缓存必须看见 `alpHa`);包内其余测试与改动前同样的 3 条 Windows 既存失败(#327)。

### dsh-websearch-failover 0.7.3 — 非正数 timeoutMs 回退到默认值(#331)

**问题**:提供方行或 `defaults.timeoutMs` 写 `0`(通常表示"不限时")或负数时,值原样传给
`setTimeout`:请求发出前就被中止,提供方被判 TRANSPORT 错误并冷却 60s,配置本身看不出问题。
调用方 `--timeout` 有 `> 0` 守卫,配置来源没有。

**修法**:新增 `positiveTimeout()` 收口;`search()` 与 `probeAll()` 对「调用方 → 提供方行 →
defaults → `DEFAULT_TIMEOUT_MS`」逐级取第一个正数有限值。

**验证**:新增 `test/issue-331-timeout-guard.test.mjs` 6 条(先红后绿,stub fetch 遵守 abort 信号;含
「行内 300ms / defaults 300ms 对 400ms 响应必失败」两条回退层级验收);包内全绿。

**未覆盖**:余额探测(`probeBalance`)的同型 `0`/负数问题属 #335,未在本条目内修复。

### dsh-websearch-failover 0.7.2 — 快照补上 aborts 计数(#340)

**问题**:`recordResult` 把中止的尝试记进 `aborts`(不计入 `failures`),但快照用的 `statsOf` 重建 stats 时
整个字段丢掉:面板显示「调用次数 1 / 成功 0 / 失败 0」,三个数加起来对不上,`aborts` 只写不读。

**修法**:`index.js` 的 `statsOf` 补 `aborts`;`HANDOVER.md` 的快照字段清单同步补上。
inventory 工具面板的本地统计格子里加「中止」一格。

**验证**:新增 `test/issue-340-stats-aborts.test.mjs`(真实 boot + GET /state,断言 `aborts === 1` 且
`calls === successes + failures + aborts`,先红后绿);websearch 包内 38 条全绿。

### dsh-inventory 0.15.7 — 提供方统计显示「中止」次数(#340)

配合 `dsh-websearch-failover@0.7.2`:快照 `stats` 新增 `aborts`,工具页的本地统计由 4 格变 5 格
(调用次数 / 成功 / 失败 / 中止 / 最近调用),中英词条同步。`client/` 源与构建产物 `client.js` 一致。

### dsh-websearch-failover 0.7.1 — 模板占位符只认自有键(#339)

**问题**:`fillTemplateVars` 用 `vars[name]` 取值,`${constructor}` / `${toString}` / `${__proto__}` 等
从 `Object.prototype` 取到函数/对象并被 `String()` 拼进 URL、请求头或 body;注释承诺的
「unknown placeholders are removed」只对不在原型链上的名字成立。

**修法**:改成 `Object.hasOwn(vars, name)` 判定,非自有键一律按未知占位符替换成空串。
`${nope}` 与原值含 `$&` 的行为不变(#271 F2)。

**验证**:新增 `test/issue-339-template-vars.test.mjs` 3 条(先红后绿);包内 `node --test` 40 条全绿。

### dsh-credential-vault 0.6.11 — 审计裁剪 budget=0 时不再把普通行全放回来(#323)

**问题**:`trimAudit` 用 `ordinary.slice(-budget)` 取"最近 `budget` 条",但 `slice(-0)` 就是 `slice(0)`
(整个数组)。reveal 记录累积到 `AUDIT_MAX_LINES`(2000)后 budget 恒为 0,于是每次自剪都把全部普通行
原样写回:文件不缩、`> 上限` 永远成立,此后每 25 次追加都全量读+排序+重写一份持续变大的日志。

**修法**:budget 为 0 时只保留受保护(reveal)行;budget > 0 时仍取最近 `budget` 条普通行。
**残留**(既定取舍,issue 验收口径如此):reveal 行自身超过上限时文件仍会超限(「reveal 永不裁剪」),
每次自剪仍会全量重写该文件;且一旦 reveal 占满 2000 行,`use`/`get` 等普通读取记录不再保留——
需要完整普通记录时须手工轮转 `audit.log`。

**验证**:新增 `test/issue-323-audit-trim-budget.test.mjs` 2 条(先红后绿:2000 reveal + 10 普通行
裁剪回 2000 行且无普通行;1999 reveal + 100 普通行保留最新 1 条普通行)。

### dsh-credential-vault 0.6.10 — 非对象 entry 不再拖垮 list()/listMeta()(#322)

**问题**:`vault.json` 的 `entries` 里出现 `null`(手改或外部合并写坏)时,`list()` 取 `value.secret`、
`listMeta()` 取 `value.id` 直接抛 TypeError,被 API 的 catch-all 变成 500,整个凭据面板打不开;
`readVault` 还放行了数组形式的 `entries`(`typeof [] === 'object'`),读成「没有条目」。

**修法**:`readVault` 拒绝数组 `entries`;`list()`/`listMeta()` 把非对象值读成空记录,
`list()` 对该条目置 `corrupt: true`(预览 null),`listMeta()` 的 `id` 为 null、`hasSecret` 为 false。
磁盘上的原始值原样保留(沿用 #52 口径),不改写用户数据。

**验证**:新增 `test/issue-322-corrupt-entry.test.mjs` 3 条(先红后绿);包内其余测试与改动前同样的
3 条 Windows 既存失败(#327)。

### dsh-credential-vault 0.6.15 — CLI 导出/导入如实传递损坏条目数(#328)

**问题**:API 的导出信封已经封了 `corruptCount`,但 CLI 导出只封 `{sourceVaultVersion, entries}`;
同一份导出文件经 CLI 导入时,导出的日志说「1 corrupt skipped」,导入却报「0 corrupt」——损坏条目被
无声丢弃,两侧口径不一致。

**修法**:CLI 导出补 `corruptCount`;CLI 导入读出该计数,写进导入摘要(日志 + 审计 reason),与 API 对齐。
(issue 原文称 API 导出也漏该字段,实测 `api.mjs:68` 自 #64 起就带着 `corruptCount`,故 API 侧无需改动。)

**验证**:新增 `test/issue-328-corrupt-envelope.test.mjs` 2 条(先红后绿:信封里 `corruptCount === 1`;
CLI 导入摘要含 `1 corrupt`);包内其余测试与改动前同样的 3 条 Windows 既存失败(#327)。

### dsh-credential-vault 0.6.14 — CLI 导入补齐 ttlSeconds 校验(#324)

**问题**:`validateIncomingEntries` 自称与 HTTP API 同一套规则,却从不看 `ttlSeconds`。导入文件里写
`0`/负数/小数时,CLI 会把它原样写进 vault;之后 `use` 的 `Number.isFinite(v) && v > 0` 判假,
直接退回默认授权窗口——要求极短 TTL 的凭据反而拿到完整默认窗口,且全程无报错。
同一文件走面板/HTTP 导入会被 400 拒绝。

**修法**:`validateIncomingEntries` 增加与 `api.mjs` 同一条正整数校验(缺省/null 仍合法)。

**验证**:新增 `test/issue-324-cli-ttl.test.mjs` 2 条(先红后绿:`0/-5/1.5/'60'` 全部拒绝,
`600/null/缺省` 通过);包内其余测试与改动前同样的 3 条 Windows 既存失败(#327)。

### dsh-credential-vault 0.6.9 — keep-secret 更新省略 kind 时保留已存 kind(#329)

**问题**:`POST /set` 把「请求体没提 `kind`」和「非法值」一起归一成 `'other'`,随后无条件传给
`store.update`/`store.set`;而 store 侧「`kind === undefined` 即保留原值」的分支永远收不到
`undefined`。脚本或第三方集成用 `{name, secret:''}` 做 keep-secret 编辑后,`api-key` 条目被静默改成 `other`,
响应仍 200。

**修法**:把 `has()` 提到 kind 归一之前;`kind` 只在请求体出现该键时才归一,未出现时转发
`undefined`,让 `store.update` 的保留分支生效(`store.set` 新建条目仍取 `'other'`)。
显式非法枚举值仍 400 `invalid-kind`。

**验证**:新增 `test/issue-329-kind-preserve.test.mjs` 3 条(先红后绿);包内其余测试与改动前同样的
3 条 Windows 既存失败(#327 记录在案,与本改动无关)。

### dsh-inventory 0.15.13 — 保存同步配置等待落盘并回报真实状态(#376)

**问题**:`writeState` 自 #270 起返回 Promise,但注释仍写「Returns the merged state」;`syncConfigure` 写
`publicState(writeState(next))`,拿到的是 Promise,字段全为 `undefined`——刚存进去的 token 被报成
`hasToken:false`,repo/ref/path 从响应里消失。写盘失败被队列的 `.catch(() => {})` 吞掉,面板照样「已保存」。

**修法**:`syncConfigure` 改 async 并 `await writeState(next)`;`writeState` docstring 改为返回 Promise;
`handleSyncConfig` await 并把异常映射成 500。

**验证**:新增 `test/issue-376-write-state-promise.test.mjs` 2 条(先红后绿:`hasToken === true` 且 repo 原样;
`$DSH_HOME` 指向普通文件时 reject);包内其余测试与 main 基线同样 11 条 Windows 既存失败。

### dsh-inventory 0.15.12 — MCP 重名检查只看自有键(#390)

**问题**:`assignMcp` 用 `doc.servers[name] !== undefined` 判重,`removeMcp` 用对称写法,两处都会读穿原型链:
合法服务器名 `constructor`/`toString`/`valueOf`/`hasOwnProperty` 在从未声明过的工作区里永远显示
「已经声明在该工作区」,无法写入;删除侧则把从未声明的名字当成存在。

**修法**:两处都改为 `Object.hasOwn(...)`,只看自有键。

**验证**:新增 `test/issue-390-assign-mcp.test.mjs` 2 条(先红后绿:四个合法名字可声明+删除且落盘为自有键;
从未声明时删除失败且不创建文件);包内其余测试与 main 基线同样 11 条 Windows 既存失败。

### dsh-inventory 0.15.11 — 空 `HOME` 视同未设置(#387)

**问题**:`dshHome()` 只对 `DSH_HOME` 防空串,`env.HOME ?? env.USERPROFILE ?? homedir()` 里的 `??`
只跳过 `undefined`/`null`。Windows 服务、CI 包装脚本传 `HOME=` 时,结果是相对路径 `.dsh`——
凭据库、同步状态、技能根、会话目录全部跟着落到进程 cwd,且 `USERPROFILE` 明明可用也不看。

**修法**:新增 `pick()` 统一过滤,`DSH_HOME`/`HOME`/`USERPROFILE` 同一口径;`vault.js`、`sync-state.js`
经重新导出自动跟随。

**验证**:新增 `dsh-home.test.mjs` 一条(先红后绿:空 HOME + USERPROFILE → `<USERPROFILE>/.dsh`;
两者都空 → 回落 `os.homedir()`,绝不为 `.dsh`);包内其余测试与 main 基线同样 11 条 Windows 既存失败。

### dsh-inventory 0.15.10 — `sk-` 密钥规则补左边界(#384)

**问题**:`/sk-[A-Za-z0-9-]{16,}/` 没有左边界,单词内部的 `sk-` 也会命中:`desk-notification-service`
被截成 `de<REDACTED>`,`dsh-desk-notification-helper` 被截成 `dsh-de<REDACTED>`。这个残片会写进发布清单,
目标机按名安装必然找不到;同一匹配还被扫描报成「发现密钥」,误导用户。

**修法**:改为 `(?<![A-Za-z0-9])sk-[A-Za-z0-9-]{16,}`,只在字符串开头或非字母数字之后命中。
scan 与 redact 共用同一张表,口径一致。

**验证**:新增 `test/issue-384-sk-boundary.test.mjs` 2 条(先红后绿:四个普通标识符一字不变且扫描 0 命中;
真 key 在开头/`=`后/引号内仍被替换并命中);包内其余测试与 main 基线同样 11 条 Windows 既存失败。

### dsh-inventory 0.15.9 — 常见简写口令键 pass/pwd/passcode 纳入脱敏(#386)

**问题**:`SECRET_KEYS` 有 `password`/`passwd`/`passphrase`,却没有 MCP/插件配置里最常见的缩写 `pass`、`pwd`、
`passcode`;短口令也不是 token 形状,于是 `{pass:'s3cr3t!'}` 原样发布,`scanForSecrets` 同样不报。

**修法**:三个键加入 `SECRET_KEYS`,`keyNameCandidates` 追加末段词候选(`db_pass`/`admin-pwd` 也命中);
因 `pass` 兼作状态词(`pass: true`),新增
`STRING_ONLY_SECRET_KEYS`——这三个键只在值为**非空字符串**时整值替换,布尔/数字保持可读。
`redactValue` 与 `scanForSecrets` 用同一判断,口径一致。

**验证**:新增 `test/issue-386-pass-keys.test.mjs` 4 条(先红后绿);包内其余测试与 main 基线同样 11 条
Windows 既存失败。

### dsh-inventory 0.15.8 — URL 里的用户名/口令纳入脱敏与扫描(#385)

**问题**:脱敏表只认凭据**形状**与密钥**键名**,URL userinfo 两者都不是:`isSecretKey('url'/'baseURL'/'repoUrl')`
为 false,字符规则也只覆盖 bearer/basic 行与各家 token 前缀。于是 `repoUrl:'https://deploy:SuperSecret123@gitlab.internal/o/r.git'`
或 MCP 的 `http://user:pass@proxy:8080` 原样进入发布清单,而 `scanForSecrets` 返回 `[]`——面板告诉用户
「没有需要脱敏的内容」,清单(公开仓库文件)却带着明文口令。

**修法**:`SECRET_PATTERNS` 增加一条 URL userinfo 规则 `(?<=scheme://)[^/\s"'`<>@?#]*:[^/\s"'`<>@?#]*(?=@)`,
只替换含 `:` 的 userinfo、保留 scheme/host/path;`?`/`#` 排除在外,查询串里的 `@` 不算 userinfo;
只有用户名的克隆地址(`ssh://git@host/…`)不算凭据、保持原样。
redact 与 scan 共用同一张 pattern 表,口径天然一致。面板摘要 `summarizeConfig` 原有的 `config.url`
规则保持不变(它只覆盖 url 字段,本次补的是其余字段与扫描侧)。

**验证**:新增 `test/issue-385-url-userinfo.test.mjs` 4 条(先红后绿:三个值脱敏为 `scheme://<REDACTED>@host/…`、
无 userinfo 的 URL 不改、查询串 `@` 不误伤、扫描报 3 个命中);inventory 包内其余测试与 main 基线同样
11 条 Windows 既存失败(0600 权限、CLI 技能、clone 用例)。

### dsh-inventory 0.15.19 — 会话日志先判大小再读(#381)

**问题**:`readSessionEvents` 先把整个文件 `readFileSync` 再比较长度:`maxBytes` 没能省下内存与阻塞读
(128 MB 实测 RSS +128 MB、48 ms),512 MB 的日志先占满堆外内存再被拒;错误消息还写死常量,
调用方传 `maxBytes: 1024` 仍报「exceeds 536870912 bytes」。

**修法**:先 `statSync` 判大小、超限立即抛 `SESSION_TOO_LARGE`,消息使用生效的 `maxBytes`;
读后保留同一校验防 TOCTOU。

**验证**:新增 `test/issue-381-session-log-cap.test.mjs` 2 条(先红后绿:2 MB + `maxBytes: 1024` 报
`exceeds 1024 bytes`;空文件正常);包内其余测试与 main 基线同样 11 条 Windows 既存失败。

### dsh-inventory 0.15.18 — MCP 卡片的 `command` 走同一套脱敏(#389)

**问题**:`buildSnapshot` 给 `rows[].config.command` 做了 `redactCommand`,却把 `mcp[].command` 原样透传,
而面板渲染的正是后者:stdio 启动串 `node server.js --api-key=ctx7sk-…` 的密钥明文出现在概览卡与工作区详情。
`redactCommand` 本身也漏了 Authorization 头与 URL userinfo。

**修法**:mcp 投影改走 `redactCommand`;该函数补 authorization 头、常见 api-key 头与 URL userinfo
(与 #385 同口径:只替换含 `:` 的 userinfo)。

**验证**:新增 `test/issue-389-mcp-command-redact.test.mjs` 3 条(2 条先红:mcp 卡片与行 config 一致且不含密钥、
三种凭据形态都被打码、普通命令不改);包内其余测试与 main 基线同样 11 条 Windows 既存失败。

### dsh-inventory 0.15.17 — `- id:` 行内注释不再污染 id(#380)

**问题**:`ID_LINE` 把 `#` 及之后全部吃进 id,`- id: gateway   # gate row` 因此不被识别:定义块被当
"不存在"→ 层判定错→ 开关写进错误层(死写入却报 200);带注释的 override 块也找不到 → 追加第二条。

**修法**:新增 `stripInlineComment()`(按引号状态只截引号外的 ` #…`),id 与 `disabled` 值、`definedIds`
两处解析共用。带 `name` 的定义块仍按原策略追加 override,不重写。

**验证**:新增 `test/issue-380-id-line-comment.test.mjs` 5 条(4 条先红;第 5 条守护"定义块不被重写"
不被过度修复);包内其余测试与 main 基线同样 11 条 Windows 既存失败。

### dsh-inventory 0.15.16 — 克隆失败时每个条目只产出一条结果(#375)

**问题**:`bootstrapRepoClone` 失败时先为每个 repo 来源条目推一条失败,主循环随后因 `resolveSpec` 也失败
再推一条同 key 的记录。面板出现两行红字,`failed` 计数与「N 项失败」都翻倍。

**修法**:bootstrap 失败时记录 `cloneFailed` 集合,主循环跳过这些条目,保证「一个条目一条结果」。

**验证**:新增 `test/issue-375-single-result.test.mjs`(先红后绿:git 不存在时 `results.length === 1`、
`failed === 1`;旧实现两行);包内其余测试与 main 基线同样 11 条 Windows 既存失败。

### dsh-inventory 0.15.15 — 已安装的 `self` 条目同样 `skip`(#374)

**问题**:`self` 只在未安装分支被跳过;已安装分支落到版本比较,于是同步插件自身在跨机版本不同时变成
`outdated`(可勾选、计入 actionable),勾选后会把插件写进 profile 自己的依赖。同版本是 `current`、禁用是
`disabled`,都与模块注释「self entries are always skip」相反。

**修法**:`diffManifest` 在 eligibility/disabled/版本比较之前对 `self` 直接短路为 `skip`。

**验证**:新增 `test/issue-374-self-skip.test.mjs` 3 条(先红后绿:版本更高→skip 且 actionable 0、同版本→skip、
禁用→skip);包内其余测试与 main 基线同样 11 条 Windows 既存失败。

### dsh-inventory 0.15.14 — `publicState` 导出 `repoUrl`(#372)

**问题**:`publicState()` 逐键列举时漏了 `repoUrl`。面板「插件仓库地址」因此恒为空;面板每次保存都会把
**它显示的** `repoUrl` 回传,字段缺失时显示为空串,于是空串被写回,磁盘上的地址被清成 `''`。此后清单不带
地址,新机器无法克隆插件仓库,repo 来源的插件永久装不上。

**修法**:`publicState()` 增加 `repoUrl: state.repoUrl ?? ''`(token 仍不导出)。

**验证**:新增 `test/issue-372-public-repourl.test.mjs` 2 条(先红后绿:地址原样返回、保存 `ref` 不丢地址、
不含 token);包内其余测试与 main 基线同样 11 条 Windows 既存失败。

### dsh-inventory 0.15.20 — 命令脱敏按名字语义覆盖、env 前缀不再漏(#389 review)

**问题**:#389 的第一版把凭据头写死成四个名字,`X-Gitlab-Private-Token`/`X-Gitea-Token` 等同类头仍漏;
env 前缀形态 `API_KEY=… node server.js`(MCP stdio 最常见写法)完全没覆盖;既有 `--flag value` 规则缺
左边界,值里 `-SECRET123` 这样的尾巴会被当 flag,把下一个词误替换。

**修法**:头规则改为名字语义匹配(key/token/secret/passw/credential/api-key),新增 env 前缀规则,
`--flag` 规则加 `(?<!\S)` 锚定。

**验证**:新增 `test/issue-389-redact-followup.test.mjs` 3 条(2 条先红);原 #389 三条仍绿;包内其余测试
与 main 基线同样 11 条 Windows 既存失败。同批:收紧 #375 断言、删 #374 死条件、补测试文件换行、校正 #372 措辞。

### dsh-inventory 0.15.26 — 远端 TTL 缓存生效并按仓库建键(#371)

**问题**:TTL 只在调用方传 `ttlMs` 时生效,而唯一生产调用方(`handleSync` → `syncStatus`)从不传:
缓存只写不读,面板每次轮询仍打完整远端。另:缓存没有仓库键,一旦启用,TTL 内切仓库会返回旧仓库的 rows。

**修法**:`syncStatus` 的缓存键改为 `transport.kind + mode + repo + ref + path`;路由以
`SYNC_STATUS_TTL_MS`(30s)显式传入 TTL。

**验证**:新增 `test/issue-371-ttl-cache.test.mjs` 2 条(先红后绿:同仓库命中缓存、换仓库必须重取);
既有 TTL 与 host-route 用例全绿;包内其余测试与 main 基线一致。

### dsh-inventory 0.15.25 — Windows 上经 shell 启动 pnpm(#378)

**问题**:`spawn('pnpm', { shell:false })` 在 Windows 上恒 ENOENT——`pnpm` 是 npm 目录下的一组 shim
(无扩展名 sh 脚本 + `pnpm.cmd`),不是 .exe。凡需要 `pnpm install` 或重建 client 的更新在 Windows 上
必然被回滚;`git` 是 .exe 所以前面步骤全绿,失败只在最后一步。测试全注入 stub,CI 在 Linux 也不红。

**修法**:新增 `resolveSpawn()`:Windows 上裸包管理器名(`pnpm/npm/npx/yarn/corepack`)经 shell 启动,
其余(含 `git`、显式路径、`*.cmd`)维持直接 spawn;`runCapture` 按计划执行。

**验证**:新增 `test/issue-378-spawn-shell.test.mjs` 4 条(计划形状 3 条 + 本机实跑 `pnpm --version` 1 条,
Windows 专属);包内其余测试与 main 基线一致。

### dsh-inventory 0.15.24 — 只勾选技能也会触发插件仓库克隆(#377)

**问题**:`needsClone` 只看 repo 插件,而技能同样从 `<repoRoot>/skills/<name>` 复制。新机器只勾技能时
不会克隆,每个技能报「仓库里没有 skills/<name>」——把"仓库没克隆"说成"这个技能不存在"。

**修法**:新增 `needsRepoClone()`(repo 插件或 skill),`needsClone` 与克隆失败标记循环共用。

**验证**:新增 `test/issue-377-skill-clone.test.mjs`(先红后绿:只选 skill 时恰好一条结果且错误为
「克隆插件仓库失败」);包内其余测试与 main 基线一致。

### dsh-inventory 0.15.23 — 读取舰队清单时拒绝 `__proto__` 分节(#379)

**问题**:`machines[id] = section` 对 `"__proto__"` 走原型 setter:敌对分节没有成为自有键,而是替换了
`machines` 的原型,任何 `for..in` 或缺失键查找都会拿到它;这与 `flattenFleet` 注释承诺的
「reading must refuse one too」相反,也绕过了发布侧的拒绝。

**修法**:解析循环先过 `isSafeSectionId`(`__proto__`/`constructor`/`prototype` 丢弃)。

**验证**:新增 `test/issue-379-fleet-proto.test.mjs` 2 条(先红后绿:原型保持、`for..in` 干净、缺失键不落原型;
全敌对文档报「没有任何机器分节」);包内其余测试与 main 基线一致。

### dsh-inventory 0.15.22 — diff 行保留 spec，git 来源可安装(#373)

**问题**:`diffManifest` 的行丢掉 `spec`,而 `resolveSpec` 的 git 分支要求它。勾选 `source:'git'` 的插件后
安装必然报「来源无法解析：git」,git 支持成了死代码,面板又没有补 `spec` 的入口。

**修法**:`row()` 补 `spec: entry.spec`。

**验证**:新增 `test/issue-373-row-spec.test.mjs` 2 条(先红后绿:行带 spec;交给 `applyItems` 后失败信息
来自安装阶段而非来源解析);包内其余测试与 main 基线一致。

### dsh-inventory 0.15.21 — 条目的 kind 取所在数组语义(#382)

**问题**:`parseManifest` 把缺省 kind 归一成 `unknown`,清单里不写 kind 的行于是变成 `unknown:<name>`:
同一个条目同时以 `missing`(可勾选)和 `plugin:/mcp:/skill: local-only` 出现,点安装必报「不是插件」;
行内写错 kind 还会让舰队按 `kind:name` 的跨机合并错位。

**修法**:三个数组分别传自己的语义给 `normalizeEntry`,kind 不再读行内字段。

**验证**:新增 `test/issue-382-manifest-kind.test.mjs` 3 条(先红后绿:key 取数组语义、矛盾 kind 不改变归属、
diff 不再重复且无 missing);包内其余测试与 main 基线一致。

### dsh-inventory 0.15.28 — 发布写入用与读取同一个 ref(#367)

**问题**:仓库地址带 `/tree/<分支>/` 时,读取走该分支(`parsed.ref`),但 `syncPublish` 仍用 `state.ref`
(默认 `main`)写入:清单提交到 main,面板却一直读 dev,表现为「已发布但内容不变」,还往未打算的分支产生提交。

**修法**:`syncPublish` 计算 `effectiveRef = parsed.ref ?? state.ref`(http 仍用 state.ref),
用于清单 `ref` 与 `publishManifest` 的 `ref`。

**验证**:新增 `test/issue-367-ref-single-source.test.mjs`(先红后绿:PUT 体 `branch === 'dev'`);
包内其余测试与 main 基线一致。

### dsh-inventory 0.15.27 — 预览清单复用 transport 解析(#370)

**问题**:`syncPreview` 用只认 github 形态的 `parseRepoUrl` 算 `repo`:gitee 网址与 http 直链都得到空串,
预览显示的内容与真正写出去的文件在 repo 字段上不一致;配置不可解析时还静默给一份空清单。

**修法**:预览先 `resolveTransport(state)`,`repo` 与发布用同一表达式;无法解析时附带 `previewError`
(manifest/text 结构不变,「无仓库预览」照旧)。

**验证**:新增 `test/issue-370-preview-repo.test.mjs` 3 条(先红后绿:gitee slug、http URL、不可解析报错);
包内其余测试与 main 基线一致。

### dsh-websearch-failover 0.7.14 — `keyOptional` 提供方仍可探测余额(#336)

**问题**:`probeBalance` 对空 key 一律返回 `key-missing`,无密钥的本地实例(如 SearXNG
`keyOptional: true`)连自己的余额接口都不请求,面板显示「未配置密钥」——而搜索明明能用。

**修法**:只有「空 key 且不是 keyOptional」才判 `key-missing`;keyOptional 用空串继续探测。

**验证**:新增 `test/issue-336-keyoptional-balance.test.mjs` 2 条(先红后绿:keyOptional 空 key 确实请求、
非 keyOptional 仍不请求);websearch 包内 58 条全绿。

### dsh-websearch-failover 0.7.13 — 非正数/溢出的探测超时回退到默认值(#335)

**问题**:`probeBalance` 只用 `Number.isFinite` 校验 `timeoutMs`:`0`(常表示不限时)、负数与超过
`2^31-1` 的值都被 Node 夹成 0–1ms,请求还没发出就中止,面板对健康提供方恒显示
「读取失败 · balance probe timeout after 0ms」。

**修法**:判定加 `> 0` 与上界 `2^31-1`,否则回退内置 8000ms(与搜索路径 #331 同口径)。

**验证**:新增 `test/issue-335-balance-timeout.test.mjs` 4 条(先红后绿:三种非法值不再 timeout、
显式 5ms 仍按时超时);websearch 包内 60 条全绿。

### dsh-websearch-failover 0.7.12 — 面板「启用」能打开配置里 `enabled:false` 的提供方(#333)

**问题**:`setEnabled(true)` 只删 `disabled` 覆盖,而快照与引擎仍按配置行的 `enabled:false` 判否:
面板开关像坏的,回到停用;用户只能手改 providers.json——正是文档承诺不必做的事。

**修法**:runtime 增加 `enabled` 强制开覆盖;`setEnabled` 同时维护两张表;`applyRuntime` 的过滤改为
「未停用且(配置非 false 或 被强制开)」;`loadConfig` 不再在加载时过滤禁用行(交给运行时);快照同步。

**验证**:新增 `test/issue-333-enable-override.test.mjs` 3 条(先红后绿:强制开后进入调度、再关掉移除、
`loadConfig` 保留禁用行);websearch 包内全绿。

### dsh-websearch-failover 0.7.11 — asar 数据区起点按 4 字节对齐(#338)

**问题**:`tools/asar-get.cjs` 用 `16 + headerSize` 当数据基址,忽略 Electron asar 头部 JSON 之后的
4 字节对齐填充。header 长度不是 4 的倍数时(本机真实 app.asar 即如此),读出的每个文件从头少 1–3 字节、
尾部被截断,JSON 解析必失败,而工具退出码仍是 0。

**修法**:`base = 16 + Math.ceil(headerSize / 4) * 4`(等价于 Electron 自己的算法)。

**验证**:新增 `test/issue-338-asar-align.test.mjs`:构造 header 长度非 4 倍数的单文件 asar,读出内容与
写入完全一致(红:错位);websearch 包内 57 条全绿。

### dsh-inventory 0.15.29 — 预览卡片显示仓库解析错误(#370 review)

**问题**:#370 让服务端返回了 `previewError`,但面板从不读它:仓库地址不可解析时仍只展示一份空仓库清单,
没有解释——正是该 issue 要消除的情形。

**修法**:预览卡片在标题下渲染 `previewError`(zh/en 各一条标签),重跑 client 构建。同批把 #367 的测试
断言收紧到清单体 `ref === 'dev'`,并补普通仓库仍写 `main` 的回归用例。

**验证**:新增 `test/issue-370-preview-error-ui.test.mjs`(字典键 + 渲染引用);`test/issue-367-ref-single-source.test.mjs`
增至 2 条;包内其余测试与 main 基线一致。

### dsh-websearch-failover 0.7.15 — 快照保留配置禁用行，开关点得到(#333 review)

**问题**:#333 的过滤同时作用在快照上:配置里 `enabled:false` 的行从 `/state` 的 `providers` 里消失,
面板没有任何开关可点——「一键启用」反而彻底不可达。

**修法**:`applyRuntime` 增加 `{keepConfigDisabled}`(仅快照用),`snapshot()` 传 true;
调度路径(available/搜索)保持过滤。同批补 #338 的对齐头长度用例。

**验证**:新增 `test/issue-333-snapshot.test.mjs`(启动后 `/state` 列出该行、POST /enable 后为 true;
去掉修复即红);`test/issue-338-asar-align.test.mjs` 增第 2 条;websearch 包内全绿。

### dsh-inventory 0.15.30 — 去掉发布参数里重复的 `repoUrl`(#367 review)

**问题**:`syncPublish` 的 `buildManifest` 参数对象里 `repoUrl` 写了两次(后者覆盖前者),属既有瑕疵。

**修法**:删除重复键,行为不变。

**验证**:发布相关用例(含 #367 的 ref 用例)保持绿;包内其余测试与 main 基线一致。

### dsh-websearch-failover 0.7.16 — runtime 覆盖、断言与 asar 边界收尾(#333 #335 #336 #338 review)

**问题**:① `loadConfig` 不再过滤禁用行后,`CONFIG_EMPTY` 仍说「no enabled providers」;② 对已启用行点「启用」
会写持久强制覆盖,手改配置回 `enabled:false` 后仍被强制开;③ #335/#336 的断言只证明「不是某个坏状态」;
④ asar 工具直接按文件里的 header 大小分配内存、不校验短读、不关 fd,且 `asar-files.mjs` 留有从未使用的 `base`。

**修法**:文案改「no providers in config」;`setEnabled` 增加 `{configEnabled}`,仅配置禁用行写强制开;
两条测试锚定 `status: 'ok'`(并校验数值);`asar-get` 校验 header 边界与短读、各出口关闭 fd;
删除 `asar-files.mjs` 的死变量。

**验证**:新增恶意 header 用例(2 GiB 声明 → 退出码 1,不分配);`#333` 用例改传 `configEnabled`;
websearch 包内 70 条全绿。

### dsh-deep-ptc-mode 1.19.3 — turn 边界清零步成功台账(#352)

**问题**:`stepHadSuccess` 以 turn 内步号为键且不在 `turn/start` 清理清单里：上一 turn 末步未结算留下的条目
在新 turn 被同号步复用，旧结果冒充新步成功，零产出步被漏记（G1-A 计数少一步）。

**修法**:`turn/start` 分支增加 `state.stepHadSuccess.clear()`，与其它 per-turn 账目同口径。

**验证**:新增 `test/issue-352-turn-reset.test.mjs`（先红后绿：turn 边界后该台账为空）；

### dsh-deep-ptc-mode 1.19.2 — 两个 env 键登记为 env 固定(#349)

**问题**:`resetConfigFromEnv()` 读取 `DSH_STALL_GOVERNOR_G1A_WINDOW` 与 `DSH_STALL_GOVERNOR_G1A_REASONING`，
但两者不在 `ENV_BY_KEY` 表内，`envOwnedKeys` 不登记，持久化设置可以覆盖：运维用 env 收紧的窗口/思考阈值
被磁盘上的 `stall-governor.json` 静默覆盖，没有任何「由 env 固定」告警。

**修法**:`ENV_BY_KEY` 补上这两个键。

**验证**:新增 `test/issue-349-env-keys.test.mjs`（先红后绿：env 值不被 `applySettings` 覆盖）；
包内 deep-ptc 测试与 main 基线一致。

### dsh-inventory 0.15.34 — 内置工具清单覆盖宿主实际注册面(#388)

**问题**:`BUILTIN_TOOLS` 落后宿主注册面 17 个工具（对本机安装的 app.asar 实测）：这些第一方工具被标成
`unknown`，还会被插件扫描的弱匹配（只凭文档里出现引号）归给第三方包。

**修法**:补齐宿主注册的 17 个名字；插件扫描只认这套清单，弱匹配不再能认领它们。

**验证**:新增 `test/issue-388-builtin-tools.test.mjs` 2 条（先红后绿：夹具名单全部在清单里；
仅在文档提到这些名字的第三方包不认领）；包内其余测试与 main 基线一致。

### dsh-inventory 0.15.33 — 原生会话里加载失败的技能不开窗(#383)

**问题**:原生会话的 `tool/call` 不携带 isError,失败信息在配对的 `tool/result`
（`message.isError`）上,而采集器只判 call 事件,于是猜错技能名的加载照样开窗并记录后续 8 次工具调用,
面板把一个从未进入上下文的技能显示成「会话实证」。

**修法**:加载行先入暂存,收到失败结果就丢弃,收到下一个加载/首个工具调用时再提交。

**验证**:新增 `test/issue-383-skill-gate.test.mjs` 3 条（先红后绿:失败不开窗、成功照常统计、失败不吞下一次成功）;
包内其余测试与 main 基线一致。

### dsh-inventory 0.15.32 — gitee 仓库探测带上 token(#369)

**问题**:仓库探测用不带鉴权的 repo API：gitee 的 `apiHeaders` 不返回 Authorization，私有库因此回 404
→ `repoAccess: 'denied'` → 有效 token 被报成「凭据为空或已过期」，首次发布被拒（即便 clone 本有凭据，
也卡在「空底座确认」）。

**修法**:探测 URL 在 `tokenInQuery` 时拼 `?access_token=`（与 contents 调用同口径）。

**验证**:新增 `test/issue-369-gitee-token.test.mjs` 2 条（先红后绿:gitee 探测带 token、github 不带）；
包内其余测试与 main 基线一致。

### dsh-inventory 0.15.31 — git 兜底读取用地址里的 ref 与 path(#368)

**问题**:raw 与 contents API 用地址里的 `/tree/<ref>/<path>`,而 git clone 兜底用入参的
`state.ref`/`state.path`(默认 main + 根目录清单):克隆错分支、读错文件,若根目录恰好有旧清单还会
"成功"返回,无任何提示。

**修法**:`fetchManifestText` 统一取 `parsed.ref ?? options.ref ?? 'main'`、
`parsed.path ?? options.path ?? 默认路径`,clone 沿用。

**验证**:新增 `test/issue-368-clone-ref-path.test.mjs` 2 条(先红后绿:clone 用 dev 与子路径文件、
无后缀时仍用 main);包内其余测试与 main 基线一致。

### dsh-inventory 0.15.35 — 查询串 token 脱敏等 review 收尾(#369 #383 #368 review)

**问题**:① `?access_token=` 这类查询串 token 不被脱敏层覆盖（gitee 探测把 token 放在 URL 里）；
② #383 的失败门控按事件位置配对，交错的失败结果会误丢待决加载；
③ #368 的测试夹具两文件同内容，核心断言不可区分；
④ #349 的测试断言失败时残留模块级 `CONFIG`。

**修法**:redact 增加查询串 token 规则（参数名保留、值替换，普通参数不动）；
pending 行带工具名、失败结果按名配对；368 夹具写不同内容并断言命中 address；349 的 env 复原进 `after()`。

**验证**:新增 `test/issue-369-redact-token.test.mjs`（2 条）与 `#383` 第 4 条（交错结果不取消）；
368/349 用例收紧；inventory 674 条、deep-ptc 套件与基线一致。

### dsh-deep-ptc-mode 1.19.4 — review 第二拨：#383 配对重做、#349 clamp、fixture 哈希 LF 归一(#369 #383 #388 #349 review)

**问题**:① #383 的失败门控按事件位置配对：交错的失败结果会误取消成功的加载，迟到的失败结果又拦不住已开窗的行；
② #349 把 env 登记为固定后，越界 env（如窗口 1、思考阈值 99999）不可纠正；
③ fixture 哈希按原始字节算，Windows checkout（autocrlf）恒假红；
④ CHANGELOG 里 3685 处反引号被转义。

**修法**:① 加载行按 callId 等待判定（无 id 的旧日志按工具名配对，非加载调用只提交无 id 的待决行）；
② env 读出的 g1aWindowSize/g1aReasoningMin 按 schema clamp；
③ `scripts/check.mjs` 哈希前 LF 归一；④ 反引号还原。

**验证**:`test/issue-383-skill-gate.test.mjs` 增至 6 条（交错成功批次、迟到失败、无 id 配对）；
deep-ptc 包内 129 条全绿（Windows 本机由 1 条假红转绿）。

### dsh-deep-ptc-mode 1.19.5 — churn/over-long 计数 Map 真正按 LRU 逐出(#346)

**问题**:两个计数 Map 的注释宣称 LRU（逐出最久未使用），实现却按插入序逐出：仍在被反复软切的会话
会被逐出，计数从 1 重来，升级文案与预算说明全部重置。

**修法**:`recordChurnCut` / `recordOverLongCut` 命中已有条目时先 `delete` 再 `set`（移到 Map 末尾），
随后照常做有界逐出。

**验证**:新增 `test/issue-346-lru-counters.test.mjs` 3 条（先红后绿：填满上限后重计最旧会话，
最旧存活、次旧被逐出；over-long 同口径；同 turn 累加不重置）。

### dsh-credential-vault 0.6.19 — 裁剪失败清掉临时文件并留下诊断(#325)

**问题**:`trimAudit` 通过 `audit.log.tmp-<pid>-<ts>` + 改名重写日志。改名失败（Windows 上文件被占用、
磁盘满、目录只读）时整个函数落进空 `catch {}`：临时文件永远留在 vault 目录，没有日志、没有抛出，
后续每次裁剪都同样失败，日志永不收缩（无限增长）。

**修法**:`catch` 删除自己的 tmp 并 `console.warn` 一条诊断；新增 `sweepAuditTmp(dir)`，
`createVaultStore` 打开目录时按 `audit.log.tmp-` 前缀横扫残留。

**验证**:新增 `test/issue-325-trim-audit-error.test.mjs` 3 条（先红后绿：打开时清残留、
失败不留 tmp 且有警告、正常裁剪无残留）。

### dsh-credential-vault 0.6.18 — 轮换失败后把主钥回滚(#320)

**问题**:`rotateKey` 在磁盘换完 `master.key` 之后才提交 vault 改名。若后续步骤失败，函数抛错但进程仍持旧钥、
磁盘已是新钥：本进程继续用旧钥写盘，下次启动的恢复逻辑用暂存快照覆盖，静默丢掉这些写入。

**修法**:`try/catch` 包住换钥后的两步；失败时用 `.bak` 回滚 `master.key`、清掉 `.new`/`.bak`，再抛出原始错误。
新增文档化测试接缝 `failAfterKeySwap`（仅测试使用）。

**验证**:新增 `test/issue-320-rotate-atomicity.test.mjs`（先红后绿：注入失败后磁盘主钥回到原内容、暂存清空、
内存与磁盘一致、读写正常、下一次轮换成功）。

### dsh-credential-vault 0.6.17 — 轮换残留的 master.key.new 不再永久 EEXIST(#319)

**问题**:`rotateKey` 用独占写（`wx`）暂存 `master.key.new`。上次轮换在「写暂存」与「改名」之间中断，
留下该文件后，之后每一次轮换都抛 `EEXIST`：面板 500、CLI 拿到原始异常，除非手动删文件。

**修法**:写暂存前同样清理残留（与 `vault.json.new` 的 #289 补丁同口径）。

**验证**:新增 `test/issue-319-rotate-cleanup.test.mjs` 2 条（先红后绿：留残留后轮换成功、暂存被消耗、
密钥已换、旧凭据仍可解开；无残留时行为不变）。

### dsh-credential-vault 0.6.16 — 脚本直接执行判定在 Windows 上恒不成立(#318)

**问题**:`import.meta.url === `file://${resolve(argv[1])}`` 比较的是两种不同编码：`import.meta.url` 恒为
`file:///` + 正斜杠，`resolve()` 返回原生分隔符。POSIX 上恰好能对上，CI 看不到；Windows 上永远不成立——
`vault-sync`、`scrub-session-secrets` 直接执行时静默退出 0，什么都不做，调用方以为导出/清理成功。

**修法**:新增 `lib/invoked-directly.mjs`（`isInvokedDirectly`），两侧都走原生路径比较；
两个脚本改用它（scrub 脚本用同款内联写法并补导入）。

**验证**:新增 `test/issue-318-invoked-directly.test.mjs`（先红后绿：Windows/POSIX 配对为 true，
不同脚本/非 file URL/无参为 false）；本机直接执行 `vault-sync` 从「静默退出 0」变为「打印 usage、退出码 2`。

### dsh-deep-ptc-mode 1.19.8 — 周期探针长度不得超过重复窗口的一半(#360)

**问题**:`repeatProbeChars`（max 2000）与 `repeatWindowChars`（min 1000）各自合法，但组合成
`window < 2 * probe` 时 `findRepeatingTail` 立即返回，字节级重复检测永久失效；n-gram 旁路仍在，
面板看不出异常。

**修法**:`applyRuntimeSettings` 合并后夹住跨字段约束，把探针压到 `max(16, floor(window/2))`。

**验证**:新增 `test/issue-360-schema-crossfield.test.mjs` 2 条（先红后绿：1000/2000 → 探针 500 且
不变式成立；16000/2000 原样保留）。

### dsh-deep-ptc-mode 1.19.7 — 数字 runaway 按原文长度记账(#344)

**问题**:检测器用 `String(Number(token)).length` 记账：`0001` 被算成 1 个字符（gap 高估、run 提前结束、
digitRatio 少算），而 `\d{1,4}` 又匹配不到 5 位以上数字（epoch 秒、毫秒 id）——两种情况都静默失明。

**修法**:正则改为 `\d+`，token 保存原文并全部用 `raw.length` 记账。

**验证**:新增 `test/issue-344-number-runaway.test.mjs` 4 条（先红后绿：四位零填充、10 位 epoch 均命中；
普通短列表、run 后有正文仍不命中）。

### dsh-deep-ptc-mode 1.19.6 — G1-C 的步数上限改为闭区间(#350)

**问题**:判定用 `stepInTurn + 1 >= max`。步号 1 基，`+1` 是即将执行的步号，于是第 max 步也被拦下：
上限填 60 实际只跑 59 步，填 10 只跑 9 步。

**修法**:改为 `> CONFIG.g1cMaxStepsPerTurn`——第 max 步放行、第 max+1 步拦截。

**验证**:新增 `test/issue-350-g1c-boundary.test.mjs` 3 条（先红后绿：第 max 步放行、第 max+1 步拦截、
上限 10 时第 9/10 步放行）。

### dsh-deep-ptc-mode 1.19.11 — 清空数字框回退默认、布尔严格判型(#359)

**问题**:面板清空数字框提交 `''`，`Number('')` 是 0（有限数），于是被夹到 schema **最小值**——
用户以为「清空=恢复默认」，实际拿到最激进的一端（如空转阈值 18→5）。布尔项写 `"false"`/`0` 反被当成开启。

**修法**:`clampNumber` 对空串/空白/null 直接回退默认；`flag` 只认真正的 boolean。

**验证**:新增 `test/issue-359-empty-number.test.mjs` 3 条（先红后绿：清空回退默认、合法值照常、
非布尔不被当成开启）。

### dsh-deep-ptc-mode 1.19.10 — web_fetch 目标键保留 query(#351)

**问题**:URL 分支的键是 `origin + pathname`，`?page=1..4` 四个页面塌成同一目标，G2-A 会拦掉
正常翻页取证；而同文件的 `read` 分支特意把 offset/limit 放进键，两处口径相反。

**修法**:键改为 `origin + pathname + search`（fragment 仍不参与）。

**验证**:新增 `test/issue-351-fetch-query-key.test.mjs` 4 条（先红后绿：四个 page 四个键、
同 URL 同键、fragment 不参与、read 的 offset 仍分页）。

### dsh-deep-ptc-mode 1.19.9 — 围栏奇偶判定看全文(#343)

**问题**:`insideUnclosedCodeFence` 只看最后 4000 字符的 ``` 奇偶。写一个几百行的文件（很常见）时，
开围栏早已落在窗口外，判定为「不在围栏内」，启发式于是在块中间截断——正是该函数要避免的后果。

**修法**:对全文计奇偶。

**验证**:新增 `test/issue-343-fence-fulltext.test.mjs` 3 条（先红后绿：9KB 未闭合块识别为 true、
闭合块 false、边界形态不变）。

### dsh-deep-ptc-mode 1.19.12 — 同一步的「有过成功」不被后续失败覆盖(#347)

**问题**:`stepHadSuccess.set(d.step, !err.error)` 对每条结果无条件覆盖，同一步的成败等于**最后一条**：
并行工具批次（或先读成功再读不存在）被记成零产出，4 步即触发 G1-A；反向也错（先失败后成功被记成有成功）。

**修法**:只有成功才置 true，失败不把已为 true 的步改回 false。

**验证**:新增 `test/issue-347-step-success.test.mjs` 3 条（先红后绿：成功→失败仍 true、失败→成功 true、
只有失败才是 false）。

### dsh-deep-ptc-mode 1.19.13 — governor 钩子总是装配，档位运行期生效(#354)

**问题**:持久化档位为 `off` 时装配期整体跳过三条钩子；面板把档位改回 g1g2 只改 `CONFIG.mode`，
钩子并不存在——面板显示「已保存」而 G1/G2 完全不执行，直到重启。

**修法**:钩子总是装配；实际拦截由 `enforces()` 每次判定读 `CONFIG.mode`（off/shadow 不拦），
`soft-cut-suppressed` 的升级动作补上同一道闸。

**验证**:新增 `test/issue-354-mode-live.test.mjs`（先红后绿：off 装配后三条钩子存在、pre-step 运行但不 reject）。

### dsh-deep-ptc-mode 1.19.14 — mode=off 时治理服务拒绝受理(#356)

**问题**:`denyToolCategory` / `rejectStep` 在档位 off 时仍回 `accepted:true` 并写日志，但 off 下没有
钩子会消费拦截——调用方据 accepted 判定「已阻断」，实际什么都没发生。

**修法**:两个服务入口在 off 时返回 `{accepted:false, reason:"governor-disabled…"}`，
与 soft-cut 的能力门同一口径。

**验证**:新增 `test/issue-356-services-gate.test.mjs` 2 条（先红后绿：off 拒绝受理、g1g2 照常受理）。

### dsh-deep-ptc-mode 1.19.15 — off 下已受理的拦截不再执法(#356 review)

**问题**:#356 只挡了**受理**口。g1g2 下受理的类别 deny / pending reject，在用户运行期切到 off 后
仍会被 always-registered 的钩子消费并执法——「完全关闭（不拦截）」的档位语义在存量请求上不成立。

**修法**:`tools/pre-execute` 的 stall-2 deny 分支与 `agent/pre-step` 的 pendingReject 消费分支补
`CONFIG.mode === "off"` 闸（与 soft-cut-suppressed 同款）；off 下落 shadow 观测日志。
accept 门注释限定为跨步引擎自身受理路径。

**验证**:`test/issue-356-services-gate.test.mjs` 增至 3 条（先红后绿：g1g2 受理 → 运行期切 off →
pre-execute 不再 deny）。

### dsh-deep-ptc-mode 1.19.16 — 失衡引号不再无限屏蔽其后句末标点(#357)

**问题**:开引号（`“ ‘ 「 『`）入栈时不检查是否真有配对闭引号，流式未吐或漏写就让栈永不为空，
其后所有 `。！？` 被屏蔽、整段尾部并成一句——`hasExplicitConclusion` 再也匹配不到结论标记，
过渡软切的结论锚点静默失效；引号内的 `files'` 还会被当成新开引号，把真正的闭引号挡掉。

**修法**:只在「后续确实存在闭引号」时入栈；尾随撇号不再受「栈空才认」限制。

**验证**:新增 `test/issue-357-quote-balance.test.mjs` 4 条（先红后绿：未闭合引号不屏蔽、成对引号仍屏蔽、
撇号不影响配对、失衡引号后结论标记仍可识别）。

### dsh-deep-ptc-mode 1.19.17 — 引号配对先校验，失衡整段不屏蔽(#357 review)

**问题**:1.19.16 只用「后面存在闭引号」判断是否入栈。两个开引号共用一个闭引号（`漏了一个“然后又说“这里。有配对”`）、
或嵌套顺序错乱（`“外层『内层。结束”之后』`）时，栈仍然无法回到空，其后所有句末标点继续被屏蔽——
#357 声称修掉的后果在这两种常见形态下仍然存在。

**修法**:`maskQuotedSentenceStops` 先做一次配对校验（按顺序压栈/弹栈；匹配不上的闭引号或栈未清空即失衡），
失衡则整段原样返回、不屏蔽（安全方向）。顺带修正 `isTrailingApostrophe` 的过期注释。

**验证**:`test/issue-357-quote-balance.test.mjs` 增至 6 条：新增多开共用一闭、嵌套错乱两条（旧实现整段并成一句、
结论标记识别不到）；撇号用例换成 issue 原文的双撇号形态（旧实现 1 句 → 新 3 句，可反向验证）。

### dsh-deep-ptc-mode 1.19.18 — 语义指纹桶键用全文指纹(#348)

**问题**:语义桶键取「首个 3 词 shingle 的哈希」。固定开头（"i will now …"）的 6 步语义完全不同的推理
全部落进同一个桶，且 Jaccard 门对它们永不运行——G1-B 软停一个每步都在读不同文件、持续推进的回合。

**修法**:未命中既有桶时 `bucketKey = "s:" + fp`（整段规范化文本的哈希），shingle 集仍存入供后续比对。

**验证**:新增 `test/issue-348-fingerprint-bucket.test.mjs` 2 条（先红后绿：共享开头的 6 步不触发 G1-B；
真正相同的 6 步仍触发）。

### dsh-deep-ptc-mode 1.19.19 — 字符轨逐个候选校验(#341)

**问题**:字符轨只看最高频的那一个 gram：散布型高频术语（覆盖率/上下文稳定性不合格）直接
`return null`，排在后面的真循环短语从不被查看——该尾窗的字符轨整段失效。词轨早就逐候选迭代
（"覆盖率不足只跳过该候选"），字符轨没照做。

**修法**:新增 `pickHighestNonStopwordGramExcept(gramCount, seen)`，字符轨按频次降序逐个候选
校验（频次/覆盖率双口径/上下文稳定，均与词轨同口径），上限 `NGram_CHAR_CANDIDATE_LIMIT = 40`
（被拒术语的子串会吃预算）。

**验证**:新增 `test/issue-341-char-gram-iterate.test.mjs`（先红后绿：散布术语 + 尾部密集循环必须
产出判定而非 null）。

### dsh-deep-ptc-mode 1.19.20 — 字符轨逐个候选校验 + 密度闸(#341)

**问题**:字符轨只看最高频的那一个 gram：散布型高频术语（覆盖率/上下文稳定性不合格）直接
`return null`，排在后面的真循环短语从不被查看——该尾窗的字符轨整段失效。词轨早就逐候选迭代
（"覆盖率不足只跳过该候选"），字符轨没照做。

**修法**:新增 `pickHighestNonStopwordGramExcept(gramCount, seen)`，字符轨按频次降序逐个候选
校验（频次/覆盖率双口径/上下文稳定，均与词轨同口径），上限 `NGram_CHAR_CANDIDATE_LIMIT = 40`
（被拒术语的子串会吃预算）。

**验证**:`test/issue-341-char-gram-iterate.test.mjs` 增至 4 条（先红后绿 + 反向验证）：
散布术语 + 尾部密集循环命中且 maxGram 为循环短语（旧实现整窗 null）；纯循环不变；
只有散布术语时不把术语前缀选为切断短语（旧断言恒真，实测旧实现即切在 TERM 前缀）；
**编号清单（70 步同一句话只有序号变化）→ null**（迭代放宽后此前必命中——review 实测的误报回归）。

**review 修正**:① 逐候选放宽曾把合法编号清单判成循环（覆盖率 5% 卡线 + 上下文恰好稳定）——
新增密度闸：span/occurrence ≤ gram×4（实测真循环 ≈ 9/5，清单 ≈ 38/5）；② 原 `pickHighestNonStopwordGram`
成死代码，删除；③ 第 2 条断言恒真（TERM 8 字 vs maxGram 5 字），改为前缀断言并实测旧实现确实切在 TERM 前缀。

### dsh-deep-ptc-mode 1.19.21 — 连词级联豁免按邻近性判别(#345)

**问题**:`CASCADING_PATTERNS.some(p => p.test(tail))` 只要 160 字符尾窗任意位置有 "and/so/but/because + now/next/then"，
就放弃切割——与末尾真正的中文转折无关的英文从句会让该切的切不掉。

**修法**:记录 transition 起点，只在「连词紧邻该 transition」时豁免（末尾锚定的 `CASCADING_LEAD_RE`，
回看 24 字符）。

**验证**:新增 `test/issue-345-cascade-adjacent.test.mjs` 5 条：中段有连词、末尾中文转折仍切；连词紧邻则不切；
顿号分隔同效；**英文四种级联形态仍不切**（review F2 的回退防护）；无连词照常切。旧实现下 2 条红
（顿号、英文级联），其余为回归护栏。

**review 修正**:① 英文侧级联豁免曾整体失效（transition 模式把 `next/let me` 吃进匹配，锚点落在连词之后）——
锚点改到「跳过前导分隔符」处，四种形态实测恢复不切；② 前导分隔类补 `、；;。`；③ 原
`CASCADING_PATTERNS` 零调用者，连同导出删除（spec 已同步）。

### dsh-deep-ptc-mode 1.19.22 — 命令类工具名单包含 zsh(#366)

**问题**:macOS 上 terminal 包装把 bash 工具改名为 `zsh`，而 governor 的两处命令类名单仍是
`pwsh/bash/sh`——`targetKey` 落到通用分支：管道/分号尾段不再并入同一目标、`cd <dir> &&` 前缀不再剥离，
zsh 会话里 G2-A/G2-B 的重复目标检测系统性失灵。

**修法**:新增 `SHELL_TOOL_NAMES`（含 `zsh`），两处名单改用它。

**验证**:新增 `test/issue-366-zsh-shell.test.mjs` 4 条（旧实现下 3 条红：管道同键、分号同键、与 bash 同口径；
第 4 条防过修）。

### dsh-deep-ptc-mode 1.19.23 — 预设注册失败时回滚，并保留旧签名重试(#363)

**问题**:refresh 先注销旧定义再注册新定义；`register` 抛错（重复/空 id）时旧定义已被注销且无人恢复——
`deep-ptc` 从 `agentPresets` 名册消失；且 `detect()` 在刷新完成前就推进了 `previous` 签名，
失败后签名不再变化，轮询与事件都永不重试。

**修法**:记住上次成功注册的定义，注册失败即回滚（回滚失败才上报）；`previous` 只在刷新成功后推进。

**验证**:`test/issue-363-preset-rollback.test.mjs` 4 条：注册失败后调用序列 `v1, v2, v1`（旧实现红，缺回滚）；
正常换版 `v1, v2` 且旧定义被 release；首次失败不回滚；dispose 与失败 refresh 交错时不重新注册。

**review 修正**:① `safeMode = false` 保持在 `refreshed()` 之前（挪到成功后会让安全模式的定义一直留在名册）；
② 同一签名连续失败 3 次后停止重试，直到输入再变——避免永久性冲突变成每 30 秒一轮的 churn 与 error 日志。

### dsh-deep-ptc-mode 1.19.24 — 钩子里的 next() 只调一次(#353)

**问题**:`tools/pre-execute` / `agent/pre-step` 的 catch 在 body 抛错后又调一次 `next()`；
cordis 对每个 listener 只允许一次，第二次抛 `next() called multiple times`，把原始错误替换掉
（pre-execute → 整批工具失败，pre-step → 整回合 error），承诺的 fail-open 根本没生效。

**修法**:新增 `memoizeNext(next)`，两个钩子入口包一次，catch 里复用同一 promise（已转发就吞掉）。

**验证**:新增 `test/issue-353-single-next.test.mjs` 2 条（pre-execute 一条旧实现下红——`next()` 返回值的
getter 抛错正是"next() 之后失败"的真实形态；pre-step 一条为回归护栏，已注明不反向验证）。

**review 修正**:`memoizeNext` 增加 `forwarded()`，catch 区分「已转发→吞掉」与「未转发→照常转发」
（原实现无条件吞掉会把下游真实失败也算作放行）；pre-step 兜底返回 `{kind:"enter",messages:[]}`
而非 `undefined`；断言收紧为 `next.calls() === 1`。

### dsh-deep-ptc-mode 1.19.25 — 注入模型的通知文案跟随 copyLocale(#358)

**问题**:默认 zh 下唯一结论锚点写死英文；切 en 后 G1 软停/硬拦的规则说明与前缀仍是中文，英文收尾指令还反向要求“用中文总结”。

**修法**:新增双语锚点标题字典，`renderAnchor` 接收 locale；G1 规则说明/前后缀/收尾要求统一进入 COPY 字典，软停 notice 与硬拦 reason 按 locale 生成；恢复默认中文硬拦的 `[PLUGIN_ID]` 前缀；英文收尾改为“用本次对话的语言”。

**验证**:新增 `test/issue-358-copy-locale.test.mjs` 6 条（锚点语言、英文软停+硬拦、G1-A 行为与 G1-A/B 文案、中文默认、被抑制软切原因），旧实现 2 条红；既有 locale 契约同步更新。review 修正：G1 文案收归 COPY 单源、恢复中文硬拦前缀、补英文句间空格、软切升级原因与语义终判后缀本地化。

### dsh-deep-ptc-mode 1.19.26 — 失速治理设置页跟随宿主语言(#362)

**问题**:面板语言只由 `navigator.language` 一次性决定，宿主语言变化不跟随；三处说明/按钮/提示写死中文，英文界面中英混杂。

**修法**:绑定并注册宿主 locale 服务；删除浏览器语言判定与模块级 shell；硬编码文案收进双语字典。

**验证**:更新 `test-governor/client.test.mjs`，新增 en/zh 标题、三处词典位点与渲染层无硬编码断言；旧实现 3 条红。

### dsh-deep-ptc-mode 1.19.27 — 明示自动续跑设置当前内核不支持(#355)

**问题**:宿主内核不消费 `autoResume`，但两个设置项仍宣称会自动重试续跑/强制换动作，用户以为生效而硬拦后回合直接 blocked。

**修法**:保留 schema/default/载荷以兼容既有持久化与公开契约，label/hint 双语明确“当前内核不支持、此项不生效”。

**验证**:`test-governor/copy.test.mjs` 新增公开 schema 契约（旧文案下红），并锁定默认值 3/true 防误删。

### dsh-deep-ptc-mode 1.19.28 — 保存期间锁定控件与重新读取(#364)

**问题**:保存请求在途时控件仍可编辑，「重新读取」也能并发触发；响应回来整份覆盖草稿，这段时间的输入被静默丢弃。

**修法**:所有控件与重新读取按钮在 saving 时禁用；onChange/load 在途直接忽略；persist 幂等上锁并只在草稿未被改动时写回服务端结果。

**验证**:`test/issue-364-saving-lock.test.mjs` 5 条（保存中全禁用、在途编辑不丢、失败保留草稿、迟到 GET 不覆盖新值、重复保存只发一次），旧实现红。**review 修正**:增加读请求代际与草稿版本，堵住旧 GET 覆盖已完成保存；恢复 #362 的 `ctx.effect?.` 容错，避免本 PR 越界收紧宿主兼容。

### @michengai/dsh-agency-agents-fork 1.4.1 — 并入本仓作为第八个 bundle(#316)

**来源**:MichengAI/dsh-agency-agents(上游,Apache-2.0)的本地化 fork,原以 `link:/root/dsh-agency-agents-fork/main` 装进本机 profile,无 git remote、从未发布。fork 改动:允许专家子代理继续下派(`maxDepth: 3`)、移植 dsh-task-dispatcher 的全局拆解纪律段(`agency:discipline`,逐条改写为 summon_expert 词汇)、包名改 fork 名、自绘 client UI 原语(本机宿主 0.2.2-rc.5 无 `dsh-client-ui-primitives`)、捆入 zod 依赖。

**并入时的裁剪**(`#316` 实测):

- `devDependencies` 裁至空(上游 30 个 @deepseek-ai alpha 包 + react/vitest/playwright,与 workspace install 不兼容,且宿主版本不匹配);`scripts.test` 改 `node --test` 冒烟(exports 存在性、patch 包名、lib 可解析,`test/smoke.test.mjs` 4 条)。上游 vitest/playwright 套件文件保留但**不接线**——没有依赖装不起来。
- `lib/` 是上游 tsdown 构建产物,原样随包发布;本仓不做构建。
- fork 的 8 个本地提交历史不进本仓(文件复制);原 checkout 保留在 /root/dsh-agency-agents-fork。
- 根 workspace 增配 `autoInstallPeers: false`:安装时自动装 peer 会去解析 npm 上不存在的 `@deepseek-ai/dsh-type-meta`,404 卡死整个 workspace install(实测)。

**验证**:冒烟 4 条绿;`verify-packages` `workspace ok: 8 bundles`;wiring 契约 `test/agency-fork-wiring.test.mjs` 3 条(先红后绿);全量 `pnpm test` 见 PR。

### dsh-inventory 0.15.37 — 仓库管理页按 ui-kit 液态玻璃设计重做(#499)

**背景**:用户要求参照 `kurumi1ksllq/ui-kit` 的 UI 设计，把工具管理面板里的仓库管理页（跨机同步/清单仓库管理）改一次。

**设计语言**(从 ui-kit 源码 `tokens.css` / `neutral.css` / `liquid-glass.tsx` 读出)：液态玻璃面板（`backdrop-filter: blur + saturate` + 半透明底色 + 细描边）、弹簧物理动效（`cubic-bezier(0.16,1,0.3,1)`）、圆角 token（6/10/16px）。

**改动**:`SyncPanel` 的三个卡片（配置卡、差异卡、操作卡）从实底卡片改为液态玻璃面板——新增 `S.glassCard` 样式 token 与 `.inv-glass-panel` CSS 类，含 `prefers-reduced-transparency` 降级；控件圆角对齐 10px。功能逻辑、路由、API 调用、交互行为不变。

**验证**:新增 `test/client.test.mjs` 断言 SyncPanel 渲染出 `inv-glass-panel` 类且功能元素仍在；`ui-detail.test.mjs` 补充 `inv-glass-panel` 入 `NON_FOCUSABLE`；`test/support/react-runtime.mjs` 补 `useRef`。client 套件全绿（50 条）。

### dsh-inventory 0.15.38 — 整个工具管理面板统一为可见的液态玻璃质感(#500)

**背景**:#499 把同步页三张卡片改成了液态玻璃，但用户重启后**看不到任何变化**。

**根因**:液态玻璃依赖"背后有内容可模糊"。DSH 面板背后是纯色底，于是 ① `backdrop-filter: blur` 模糊纯色 = 纯色，零效果；② 半透明填充与页面底色混合后≈原色甚至更淡；③ 边框被稀释到 60%、阴影降到 8%,实际比原卡片**更淡**。改动在视觉上等于没做。

**修法**:玻璃的可感知性改由**边缘与厚度**承担——`S.card` 升级为:纵向微渐变(2%→6%,制造曲率)+ 13% 主色描边(明暗主题都可见)+ 顶部内高光(`inset 0 1px 0`)+ 四周内描边(玻璃厚度)+ 明显外阴影。**`backdrop-filter` 不使用**:纯色背景上它模糊不出任何东西,`saturate(180%)` 还会把卡内按钮与徽章推成发光的过饱和边缘，额外合成层在半透明子元素边缘留下光晕（用户实测反馈后移除，见 0.15.39）。所有界面共用 `S.card` 一处，总览/工作区/搜索提供方/提示词/凭据保险库全部自动统一。

**验证**:`test/client.test.mjs` 新增 `assertGlassSurface`（断言**不得**使用 backdrop-filter、渐变两端 2%/6%、13% 描边、inset 高光、13%/40px 外阴影、16px 圆角），改坏 `S.card` 即红;新增"总览页每张卡片都是同一玻璃表面"用例;`workspace detail` 用例改用 `inv-card` 语义标记而非硬编码 14px 圆角。client 套件 52/52、ui-detail 9/9 全绿。

### dsh-inventory 0.15.39 — #500 审查收尾：标记分离、死 token 清理、护栏改为渲染断言(#501)

**背景**:#500 合并后独立审查提出 7 条，核验后全部属实/采纳。

**修法**:① 删 `S.glassCard` 别名（三处改用 `S.card`）——两个名字共享同一可变对象，只会在将来某处写入时静默改掉全部界面；② 两处内嵌块（提示词编辑器、提供方统计网格）的 `className` 从 `inv-card` 改为 `inv-inset`，使 `inv-card` 精确表示"玻璃卡"；③ 删 `S.insetCard` 上已无意义的 `backdropFilter:'none'`；④ 删死 token `C.card`，`S.card` 改用 `C.text`/`C.base` 模板字符串，色值回到单源；⑤ 删 `prefers-reduced-transparency` 兜底——已无透明可降，且只作用于同步页三张卡；⑥ 补 `assertGlassSurface` 量化断言（渐变两端 2%/6%、描边 13%、外阴影 13%/40px）。

**关键修复**:内嵌块护栏原本正则匹配样式表源码，**改坏调用点仍全绿**；现改为渲染断言（导航到提示词视图查 `inv-inset` 块）。实测：把 `90-prompt.js` 复原成 `...S.card` + `inv-card` → 测试红（`got 0`），恢复后绿。

**验证**:client 52/52、ui-detail 9/9 全绿；全量 11 条失败与基线完全一致（Windows 环境性）。

### @michengai/dsh-agency-agents-fork 1.4.3 — maxDepth 死路径修复 + 启用漂移统一

**补记**:该版本发布时漏写本段，内容据提交 `988b6cb` 回填。提交主题自称 `(#490 #480)`，但对应规格文件其实是 `issue-478-agency-enabled-drift.md` 与 `issue-479-agency-maxdepth-dead-path.md`，而 #480 是 dev-flow 的凭据依赖——此处按事实记，不照抄主题里的号。

**修复**:默认配置下原生 Agent Team 模式的 `maxDepth` 死路径打通；专家与团队的启用状态在两处配置间的漂移收敛到单一来源。

### dsh-credential-vault 0.6.20 — POST /export 增加 bearer token 鉴权(#489)

**补记**:该版本发布时漏写本段，内容据提交 `f682380` 回填。

**修复**:导出接口原先无鉴权，能访问面板的进程即可把整库凭据导出；现要求自定义头 `x-vault-token`（跨站请求无法自带自定义头，且没有 CORS 预检）。**未完全消除风险**：令牌由同源 `GET /export-token` 直接发放，同源脚本多一次 GET 即可取到；未配置令牌时 `hasExportToken` 按设计放行（`lib/api.mjs:44`）。本条只记 0.6.20 实际做了什么，不宣称鉴权完备。

### dsh-deep-ptc-mode 1.19.29 — 补齐 locale/icon 显示元数据(#484)

**补记**:该版本发布时漏写本段，内容据提交 `c6a8d40` 回填。

**改动**:补齐宿主插件页所需的 locale 与 icon 声明，使该 bundle 在插件列表里正常显示名称与图标。

### dsh-ecc-skills 0.6.4 — 补齐 locale/icon 显示元数据(#484)

**补记**:该版本发布时漏写本段，内容据提交 `c6a8d40` 回填。

**改动**:与 deep-ptc 同批补齐 locale/icon 声明；`dsh.plugin.json` 的版本同步（0.6.3→0.6.4）在 tag 之后才落地，故另发 0.6.5 收口，见下条。

### dsh-inventory 0.15.36 — prompt-inject state 缺令牌时回落 DEFAULT_TEXT(#488)

**补记**:该版本发布时漏写本段，内容据提交 `5c34eb8` 回填。

**修复**:提示词注入状态缺少令牌时不再留空，回落到内置 `DEFAULT_TEXT`，消除因状态被覆盖导致的重复注入。

### dsh-websearch-failover 0.8.1 — tool-web 重启用 + 打包声明补齐

**补记**:该版本发布时漏写本段，内容据提交 `e139069` 回填；相关规格为 `issue-481-websearch-tool-web-disabled.md`、`issue-483-bundle-metadata-gaps.md`、`issue-484-websearch-packaging-gaps.md`（仓库里没有 #485 的规格文件，初稿误引，已删）。

**修复**:tool-web 重新启用；补全打包声明漏项；兜底路径加约束；补 locale 元数据。

### dsh-ecc-skills 0.6.5 — 清单版本与 package.json 对齐(#502)

**问题**:`dsh-ecc-skills@0.6.4` 的 tag 打在 `dsh.plugin.json` 仍写着 0.6.3 的提交上，随后 `dc1b8ef` 才把清单同步过来——于是「tag 名 = 该提交里声明的版本」这条自洽性被破坏，版本纪律的回溯基线失去锚点。

**修法**:`package.json` 与 `dsh.plugin.json` 一起推进到 0.6.5（`verify-provider.mjs` 硬校验两者相等）。

**验证**:`node packages/dsh-ecc/scripts/verify-provider.mjs` 通过；`scripts/check-bundle-versions.mjs` 对该包不再报「基线不升版」。

### dsh-task-graph 0.1.1 — routing section order 21000→21080 避开撞号(#502)

**问题**:路由注入段的 order 取 21000，与 dispatcher 的 21000 撞号，与 dev-flow 的 21050 / skill-surface 的 21100 也挤在一个窄区间里，段的相对顺序依赖宿主对同号项的处置。

**修法**:`ROUTING_SECTION_ORDER` 改为 21080，注释里写明四个段的占用位置；`index.js` 头部注释同步。

**依据**:路由段的改动来自 `d4c67bc`；#502 只负责升版与记录。

**验证**:`packages/dsh-task-graph` 全套测试通过；`scripts/check-bundle-versions.mjs` 不再报基线未升版。

### dev-flow 0.9.2 — cmd.exe 启动器对 cmd 元字符 fail-closed + slug 闸收紧(#504)

**问题**:`lib-git-status/run.js` 为让 `.cmd`/`.bat` 版的 `gh` 在 Windows 上可 spawn，改用 `cmd.exe /d /c gh ...args` 启动。`shell: false` 只约束 Node 的参数拼接，`cmd.exe` 自己会重新解析命令行，`&`/`|`/`>`/`^` 在其中是命令分隔符。`gh.js` 的 slug 闸 `^[^/\s]+/[^/\s]+$` 只挡 `/` 与空白，`&`/`|`/`>` 全部放行——而 slug 来自 workspace 的 git remote（`owner/repo`），参数可被拼接出第二条命令。

**修法一（fail-closed）**:`run.js` 新增 `CMD_METACHARACTERS`（`&|<>^()%!"`）检测；当走 `cmd.exe` 启动器时，若 `file` 或任一 `args` 含元字符，直接拒绝启动（resolve null），不进入 `cmd.exe`。产品自身的 gh/git 参数（flags、`--repo owner/repo`、JSON 字段列表）都不含这些字符，只挡注入形态。

**修法二（slug 闸收紧）**:`gh.js` 的 `repoArgs` 字符类从 `[^/\s]` 收紧为 `[\w.-]`，只放行真实 `owner/repo` 携带的字符，挡掉所有 cmd 元字符。

**依据**:修复在分支 `issue-504-cmd-arg-injection`；`run.js` 的 fail-closed 与 `gh.js` 的 slug 闸是两个独立的闸，各配反向验证测试（去掉修复即变红）。

**验证**:`packages/dev-flow` 全套测试通过；`review-p1.test.mjs` 新增 Windows fail-closed 测试、`gh-repo-arg.test.mjs` 新增 slug 元字符测试；`scripts/check-bundle-versions.mjs` 不再报 dev-flow 基线未升版。

### dev-flow 0.9.1 — credential 引用降级为条件性 + Windows 下 gh 启动修正(#502)

**修法一（契约）**:`FLOW.md` 与 `lib/contract.mjs` 里的前置自检从「先查凭据保险库」改为「**若 credential 工具可用**，先查凭据保险库」——契约不再假设 vault 插件一定在场；没装 vault 的环境里，原文会把 agent 指向一个不存在的工具。

**修法二（Windows）**:`lib-git-status/run.js` 在 PATH 上把 `gh` 解析为 `.cmd`/`.bat` 时改用 `cmd.exe /d /c` 启动，原生 `.exe` 照旧直接 spawn；此前 Windows 上这类包装器会静默失败。**已知代价（不是安全改进）**：`shell: false` 只约束 Node，`cmd.exe` 仍会重新解析命令行——参数里的 `&`/`|`/`>` 会被当成分隔符（实测 `cmd.exe /d /c echo a&ver` 会执行 `ver`），而 `gh.js` 的 slug 闸只挡 `/` 与空白。这条路径目前**不是**注入安全的，已另立 #504 跟踪；本条不含任何安全承诺。

**依据**:契约改动来自 `64cd7bb`（#480）；Windows 下 `gh` 启动与测试脚手架来自 `025994c`（提交主题属 inventory #499，dev-flow 的改动同批带入，对应 #498）。#502 只负责发版与记录。

**验证**:`packages/dev-flow` 全套 268 条通过（0 失败，5 条因无宿主运行时跳过）；`scripts/check-bundle-versions.mjs` 不再报基线未升版。

### dsh-deep-ptc-mode 1.19.30 — README 版本字样与包版本重新对齐(#502)

**问题**:两个 README 的版本行与 `plugin_manager` 安装片段停在 1.19.28，正文的「当前版本」段又停在 1.19.1（落后 8 个 minor），包已是 1.19.29——安装片段指向一个**已发布但落后**的版本（1.19.28 有 tag，不是不存在的版本），`docs-contract` 的版本契约恒红。

**修法**:`README.md` / `README.zh.md` 的版本行、安装片段与正文「当前版本」段（中文 3 处、英文 2 处）统一改为 1.19.30，并一并把包版本从 1.19.29 推进到 1.19.30（README 在 `files` 里，改了就要升版）。#502 只负责发版与记录。

**验证**:`test/docs-contract.test.mjs` 的「the deep-ptc READMEs state the version the package actually has」转绿；`scripts/check-bundle-versions.mjs` 对该包不再报基线未升版。

### @michengai/dsh-agency-agents-fork 1.4.4 — 三段提示词改 ctx.effect 直接注册(#514)

**问题**:`agency:discipline`/`agency:experts`/`agency:teams` 三段此前经 `ctx.inject(['systemPrompt'], scope => scope.effect(() => scope.systemPrompt.section(...)))` 注册。`ctx.inject` 创建的 fiber 销毁时，其 `scope.effect` 注册的 section 的 disposer 绑在 fiber 上，一并被移除，落得"工具在场、三段全无"——agent 永远看不到"该召唤专家、该拆解任务"的说明书，因而从不自动把任务分配给 Agency 专家。task-dispatcher 用 `context()` 注册，不受此影响，所以只有它的段落渲染了。

**修法**:三段改为 `ctx.effect(() => ctx.systemPrompt.section(...))` 直接注册，与宿主 `dsh-persona` 同款（`dsh-persona/lib/index.js:36`）；section 生命周期与插件自身一致，不再因 fiber 销毁而丢失。（注：`dsh-deep-ptc-mode` 的纪律段仍用 `ctx.inject` 包裹，不是同款；它是否同样受影响本次未验证。）`src/index.ts` 与构建产物 `lib/src-CPtSZfTc.js` 同步。

**验证**:`test/prompt-sections.test.mjs` 的注册方式结构契约从 `ctx.inject` 改为 `ctx.effect`（先红后绿，红时失败为 `section agency:discipline must be registered inside ctx.effect`）；agency 全套 8/8 通过。

### dsh-task-dispatcher 0.9.6 — 委派措辞不再声称「唯一通路」(#514)

**问题**:delegation-text 的「角色化委派是给子 agent 换专才视角的**唯一通路**」与本会话 agency 纪律段要求「领域专才**优先 `summon_expert`**」冲突。两段指令冲突时，模型倾向跟随更强势的「唯一通路」措辞，这是"专家从不被自动召唤、只走 review 角色委派"现象的第二个成因。

**修法**:措辞改为「通路之一」，并明确「若本会话挂有 Agency 专家目录（`summon_expert`/`summon_experts` 在场），领域专才优先走专家召唤」；`delegate_role` 的适用场景收窄为没有对应专家、需要继承当前会话完整工具组合、或任务明确要求通用角色视角。zh/en 同构同改。

**验证**:`role-routing.test.mjs` 新增措辞契约（先红后绿，红时失败为 `the text must not claim role delegation is the only specialist route`）；dispatcher 全套 76/76 通过。

## History

> 归档说明(2026-11-29,#314):原 Unreleased 段整体并入本段顶部,共 114 条(自 dsh-inventory 0.15.6 至 dev-flow 0.3.0)。归档时 7 个包的当前版本(inventory 0.15.6 / deep-ptc 1.19.1 / vault 0.6.8 / websearch 0.7.0 / dispatcher 0.9.5 / dev-flow 0.9.0 / skill-surface 0.4.7)均已打 tag,无未发布改动被一并归档。
>
> 归档说明(2026-11-09,#149):原第二个 Unreleased 段(#96-#105 及更早的未归档条目,共 19 条,由 7b17dea 引入)整体并入本段顶部;
> 其中 0.1.1/0.3.1 两条与当时第一段逐字相同,删除第一段副本,各保留一份;下文 0.2.1 条目的「(unreleased)」字样系历史遗留状态标签,归档时一并去除。

### dsh-inventory 0.15.6 — syncApply 透传 skillRoot + 悬空技能链接可修复(#306)

**问题 A(syncApply 丢弃选项)**:`syncApply` 给 `applyItems` 重建 options 时漏掉了 `skillRoot`、`overwrite`、`env`。`skillRoot` 被丢后 `skillRootOf` 回落到**真实的** `~/.agents/skills`——调用方以为隔离了,实际写进了用户目录;`overwrite` 到不了 vault 冲突检查,`env` 注入同样失效。

**问题 B(悬空链接)**:`linkSkillToRoot` 用 `existsSync` 判断路径占用,而它**跟随符号链接**:指向已删 vault 的悬空链接被判为"空位",于是 `symlinkSync` 抛 EEXIST、`cpSync` 又拒绝覆盖非目录——重装在同一路径上前脚说空、后脚失败。

**修法**:① `syncApply` 透传三个选项;② 占用判断改 `lstatSync`,悬空链接(ours)删掉重指并返回 `repaired: true`,能解析的链接照旧不动。

**验证**:`issue-306-skill-link.test.mjs` 2 条(旧实现全红);dsh-inventory 全量**连续两轮 596/596 绿**,且真实 `~/.agents/skills` 两轮后仍为空。

### dsh-deep-ptc-mode 1.19.1 — escapeRegExp 单源(#278 C 项)

**问题**(ralph round-20 的系统性归纳 C 项):`sleep-lint.mjs` 与 `official-names.mjs` 各有一份**逐字相同**的 `escapeRegExp`。两处都拿工具名构造 RegExp,而工具名可含 `(` / `[` / `*` —— 正是 #274 在 inventory 修过的那类缺陷。两份实现意味着修一次只修一半。

**修法**:抽 `lib/regex-escape.mjs` 单源,两处改为 import;非字符串入参抛 `TypeError`(以前会被 `String()` 静默转成能匹配 "undefined" 的模式)。

**验证**:`regex-escape.test.mjs` 4 条契约(元字符逐字匹配、`a.c` 不匹配 `abc`、字符类内 `-`/`]` 仍字面、非字符串拒绝);deep-ptc 全量 230/230 绿。

**#278 其余各项的处置(结论:不抽)**
按 issue 自己的原则「先让至少两处真的用上,不要提前抽象」逐项核实:
- **A 原子写**:inventory 已抽成 `atomic-write.js` 并被 3 处使用(#290);vault 2 处、websearch 2 处各在自己的包内,跨包 import 会把两个独立发布的 bundle 耦死。
- **C fillTemplate**:websearch 已单源(#274)。
- **E resolveInsideRoot**:全仓只有 1 处真实需要(#265/#286 已就地修),不满足「两处」。
- **F withTimeout**:三处语义确实不同——`withTimeoutAbort` 要把 abort 传到 socket、`sync-publish` 是纯 race、`gate` 是回调+clear+unref。强行统一会改变行为,不做。

### dsh-inventory 0.15.5 — 工作区视图:共享项目根只扫一次 + 继承声明标注来源(#277 R18 F1/F2)

**问题 A(R18 F1,中·性能)**:DSH 把 project root 解析为最近的 `.git` 祖先,所以同一仓库下的多个工作区(worktree)解析出**完全相同**的 project skill roots。`collectWorkspaces` 却按工作区逐个扫描:一个仓库 5 个 worktree 就把同样的目录扫 5 遍。实测两工作区同一根时扫描次数为 4(2 工作区 × 2 roots),正确应为 2。

**问题 B(R18 F2,低)**:`planMount` 会向上搜索 `.dsh/mcp.json`,于是没有自己声明的工作区被展示父目录的服务器,视图却当成它自己声明的——用户看不出「这台机器上谁声明的」。

**修法**:① 按解析后的 project root 缓存扫描结果,嵌套工作区复用;② `readWorkspaceMcp` 返回值新增 `declaredIn`(真正声明所在目录)与 `inherited`(是否继承),工作区卡片 hint 显示「继承自上级目录: <路径>」。

**验证**:`issue-277-r18-workspaces.test.mjs` 3 条(旧实现全红:扫描 4 次、缺 declaredIn、缺 inherited);既有 `workspaces.test.mjs` 18 条未回归;dsh-inventory 594 用例(2 条为 #306 的环境性失败,已单独验证绿)。

### dsh-credential-vault 0.6.8 — 提示索引按文件时间戳缓存(#277 R14 F2)

**问题**(ralph round-14):system-prompt 的 `text()` 在**每次装配**时调用 `store.listMeta()`,而它每次都重新读 `vault.json` + JSON.parse + 全量排序。deep-ptc 会话的提示每轮装配(~90 KB),即每轮一次同步读盘,而索引只在用户改保险库时才变。

**修法**:`listMeta()` 按 `(mtimeMs, size)` 记忆化——未变的保险库只花一次 `stat`,改过的(哪怕条目数不变)下次调用立即可见。新增只读诊断字段 `store.stats.listMetaReads`,让调用方可证「装配不再逐轮重解析」。

**验证**:`issue-277-r14f2-listmeta-cache.test.mjs` 6 条;其中读盘计数一条在禁用缓存时变红(已实测)。vault 包全量 250/250 绿。

### dsh-inventory 0.15.3 — 会话日志撕裂尾帧拒绝(#277 R13 F2)

**问题**(ralph round-13,`readSessionEvents` 截断尾帧):崩溃中断的追加会让会话日志尾帧残缺;zstd 对轻度截断还会"成功"解出变短文本(实测 node 24:剪 2 字节 → 解出少 1 字节的半行)。旧实现把这两种情况都静默吞掉,半行进入事件解析,半写事件被当作真数据。

**修法**:`decodeSessionBuffer` 增加 `torn` 报告(尾帧解码失败 **或** 解码文本不以换行结束——纯 JSONL 路径同规则);`readSessionEvents` 网关遇 torn 抛 `SESSION_TAIL_TRUNCATED`。读=拒绝并报告,不静默截断。解码器本身保持纯函数(垃圾帧→空文本契约不变)。

**验证**:`decode-session.test.mjs` 8 条(3 条新:#277 R13 F2 撕裂尾帧网关拒绝、成功解码但半行仍判 torn、纯 JSONL 半行 torn);dsh-inventory 全量 589 绿。

### dsh-inventory 0.15.4 — 自更新回滚时说明 install/build 外部状态未回滚(#277 R8 F3)

**问题**(ralph round-08):`performUpdate` 的 `undo` 只做 `git reset --hard`。`pnpm install` 与 client 构建写入的是 git 之外的状态(`node_modules/`、重新生成的 `client.js`),reset 不碰它们。结果:失败信息只说 "checkout restored",读起来像"什么都不用做",而实际是「旧提交 + 新安装」的混合树,下次启动加载的代码该提交根本没有。

**修法**:`undo(why, leftover)` 显式列出未回滚项并在错误里写明「未回滚,请重新运行 pnpm install 后再启动」。install 失败标 `node_modules`;build 失败标 `node_modules` + `client.js (generated)`。新增 `runInCommand` 注入点,测试可让 install/build 失败而不需要真实 pnpm。

**验证**:`issue-277-r8f3-undo.test.mjs` 2 条(install 失败 / build 失败,旧实现红);update 相关 41 条全绿。

### dsh-inventory 0.15.0 — 脱敏口径统一 + RegExp 注入修复(#269 #274)

**问题**(原始 #269/#274,ralph round-05/14/19):脱敏五处不一致——`redactValue` 超过 12 层深度原样返回(深层 secret 明文发布);`scanForSecrets` 的 env 标志不穿透数组与嵌套对象(系统性少报);`SAFE_ENV_VALUE` 的 `/i` 放行 16 字符内混合大小写短凭据;`summarizeConfig` 的 URL 脱敏漏 userinfo(`https://user:token@host`);vault `publicFields` 注释承诺「never secret or preview」却只剔 preview/hasSecret。另:`plugin-tool-index.js` 用未转义工具名构造 `new RegExp`,工具名带 `(`/`[`/`*` 时整次快照构建 500。

**改法**:`redactValue` 深度超限整体替换为 `<REDACTED>`(fail closed);env 块规则穿透数组与嵌套对象(scan 与 redact 同规则);`SAFE_ENV_VALUE` 去 `/i`、单词白名单不再含数字;`summarizeConfig` URL 先脱 userinfo 再脱查询参数;`publicFields` 显式剔除 `secret`;抽 `match-tools.js` 的 `escapeRegExp` 给 `plugin-tool-index.js` 共用。

**验证**:新增 `test/redact-unify-269.test.mjs` 7 条反向验证(深度 13 打码、env 数组短凭据、scan==redact 抽样属性、短混合凭据、userinfo、publicFields、元字符工具名),改回旧实现全红。

### dsh-credential-vault 0.6.7 — publicFields 不再漏 secret 键(#269)

见 dsh-inventory 0.15.0 条目;该修复位于 `lib/resolve.js` 的 `publicFields`。

### dsh-websearch-failover 0.7.0 — 冷却合并写/模板美元注入/AUTH 收窄/retryAfter 上限/负余额(#271)

**问题**(原始 #271,ralph round-02/15):并发搜索的 state 写是旧快照整体覆盖,面板刚清除的冷却被并发搜索"复活"(读改写未串行化);custom 适配器与 balance 的 `fillTemplate` 用 `replaceAll`,值里的 `$&`/`$'` 是替换模式可注入;`AUTH_RE` 对任意状态码的正文生效,5xx 页面带 "authentication" 字样就把提供方锁一整天;`retry_after: 999999999` 原样接受,可停用数年;余额 `remaining` 为负时原样进面板。

**改法**:新增 `lib/template.mjs` 的 `fillTemplateVars`(回调式替换,无美元模式),core 与 balance 共用;state 写入改 `writeStateChanges`(读磁盘最新值→套用本次变更集→写回),search 的成功删除/失败冷却/过期清理与 `clearCooldown` 全部走变更集,长网络操作不再需要持锁;`AUTH_RE` 只在 401/403 路径生效;`parseRetryAfter` clamp 到 86400s;`normalizeBalance` 把负 remaining clamp 到 0。probe-bundle 的 MODULES 清单补 `template`。

**验证**:新增 `test/websearch-271.test.mjs` 6 条反向验证(元字符原样输出、500 正文不判 auth、401/403 仍判、999999999→86400、负 remaining→0、合并写不复活删除),旧实现全红。

### dsh-deep-ptc-mode 1.19.0 — 暂停守卫堵住带值选项前缀与 GNU timeout 绕过(#275)

**问题**(原始 #275,ralph round-04):`commandPause` 的前缀扫描把 `sudo -u x` 的取值 `x` 当命令名,`sleep` 藏在后面漏判;`nice -n 10 sleep 60` 同理;GNU `timeout 60 sleep 30` 只认 Windows `/t` 形态,整体漏判。守卫的全部意义是"不许前台空等",这些绕过是模型自然写出来的。

**改法**:新增 `VALUE_OPTIONS` 表(带一个取值的常见选项,`-u x`/`-n 10` 跳过两个 token;`--` 后视为位置参数);`timeout DURATION CMD` 识别为 wrapper——被包命令不等待则整体不算前台暂停(`timeout 60 make` 放行),等待则被 DURATION 截顶(`timeout 10 sleep 5m` 判 10s);Windows `timeout /t` 分支保持。

**验证**:`pause-cases.test.mjs` 新增 15 条(6 条绕过形态旧实现红,9 条不误伤);139 例全对,reachability 10 条回归绿。

### dsh-inventory 0.15.1 — skill-toggle 混合换行修复 + 行尾注释保留(#272)

**问题**(原始 #272,ralph round-17):`splitFrontmatter` 给整个块选一个 EOL 再 split,混合换行文件(Windows 编辑器改过几行)把相邻两行并成一行——disable 时旧 flag 没删、新 flag 又追加(重复),enable 时 splice 把下一行一起吞掉;重写 flag 行时行尾注释被丢。写入是 `writeFileSync` 非原子。

**改法**:逐行保留各自的行结束符(`{text, eol}`),拼回时逐行恢复;重写 flag 行只规范值部分,注释原样接回;`setSkillEnabled` 改走 #270 的 `atomicWrite`。`isSkillDisabled` 同步适配行对象。

**验证**:新增 `test/skill-toggle-272.test.mjs` 5 条(混合换行 disable/enable、纯 LF enable 回归、注释保留、原子写无 .tmp 残留),旧实现下 3 条红。

### dev-flow 0.9.0 — 面板五条:远程分支/缓存上限/计数一致性/href 白名单(#276)

**问题**(原始 #276,ralph round-03/11):`branchesOf` 的 remote 判定看 `remotes/` 前缀,但 `%(refname:short)` 输出 `origin/main`,恒 false;snapshot 缓存 Map 无上限(Session×工作区泄漏);staged/unstaged 从截断后的 `changes` 统计,超过 maxChanges 时与 dirty 不一致;`pr.url`/`issue.url`/`card.url` 直接作 href,`javascript:` 可注入。statusSha 透传(R11 F1)经核对已在先前 review 收尾中修复,本批以测试锁定。

**改法**:format 加 `%(refname)` 字段,remote 按 `refs/remotes/` 前缀判定;缓存加 `CACHE_LIMIT = 32` 的插入序 LRU(命中重插提升);staged/unstaged 在 `pushChange` 时累加,不依赖截断数组;client.js 加 `safeHref`,只放行 `http(s)://`。

**验证**:新增 `test/issue-276-followup.test.mjs` 4 条反向验证(旧实现全红);snapshot/issues-data/snapshot-flow 36 条回归绿。

### dsh-skill-surface 0.4.7 — hostApi 失败不再永久缓存(#277)

**问题**(原始 #277 R6 F2,ralph round-06):`hostApi()` 把 rejected promise 存进 `pending`,一次瞬时失败(profile 重载中)永久禁用技能注入。

**改法**:pending 被拒时自清,下次调用重新尝试;`setHostApi` 注入通道不受影响。

**验证**:`test/host-api-retry.test.mjs` 1 条(两次失败的 rejection 是不同 Error 实例 = 第二次真的重试了;旧实现是同一实例)。

### dsh-inventory 0.15.2 — 更新参数注入面 + 会话日志大小上限(#277)

**问题**(原始 #277 R8 F1/F2、R13 F1,ralph round-08/13):`runCapture` 每 chunk 全量重算 `Buffer.byteLength(stdout)`,O(n²);`performUpdate`/`moveCheckout` 的 remote/ref 不拒前导 `-`,`git fetch` 可被注入选项;`readSessionEvents` 整读无限大会话日志。

**改法**:字节计数改 running total(每 chunk 加 `chunk.length`);target/remote/ref 拒绝前导 `-`;`readSessionEvents` 加 `MAX_SESSION_BYTES`(512MB,可注入小上限)拒绝路径,错误带 `SESSION_TOO_LARGE`,绝不静默截断。

**验证**:`test/issue-277-leftovers.test.mjs` 3 条反向验证(旧实现红);decode-session 既有 5 条回归绿。

### dsh-inventory 0.14.9 — 关键配置原子写,cordis.patch.yml 与 plugin-sync.json 不再被截断(#290)

**问题**(原始 #270):两处关键配置直接覆盖写。`cordis.patch.yml` 决定宿主能不能起来,中断时被截断就是「宿主起不来」;`plugin-sync.json` 存仓库地址与 token,非原子写本身制造损坏,而且 `{ mode: 0o600 }` 只在创建时生效,已存在文件的权限不会被收紧。

**改法**:新增 `lib/atomic-write.js` 的 `atomicWrite(path, data, { mode, fs })` —— 同目录临时文件 → `fchmod` → `rename` 覆盖,失败时删临时文件再抛原错;临时名带随机后缀,同毫秒并发不撞名。`writeState` 与 `writePatchEnabled` 改走它。

**验证**:新增 `test/issue-290-atomic-write.test.mjs` 4 条(注入只让写失败的 fs,断言目标文件保持原内容且不留临时文件;已存在 0644 文件写入后权限纠正为 0600;`writeState` 部分更新不丢字段;`writePatchEnabled` 不留临时文件)。换回 `writeFileSync` 时对应断言变红。

### dsh-inventory 0.14.8 — plugin-sync.json 损坏时不再清零 repo/token(#288)

**问题**(原始 #267):`lib/sync-state.js` 的 `readState` 读到坏状态文件(截断 / 非法 JSON / 顶层不是对象)时返回默认值,默认值随后又被 `withMachineId` 写回同一个文件,于是 `repo` 与 `token` 永久清零 —— token 只存在这个文件里,repo 丢了也不知道往哪同步。

**修复**:读失败改走 `quarantineState`:先把原文件 rename 成 `<原文件名>.corrupt-<时间戳>` 备份,**再**返回默认值 + `corrupt: true`;该路径不写回原文件,机器 id 只在内存里铸。rename 失败只吞错,原文件留在原处、标记照旧。只有个别字段类型错的文件不算损坏(逐字段兜底后 repo/token 仍在),不动文件。`corrupt` 只作返回标记,不进状态文件。

**验证**:新增 4 条(截断 JSON 备份逐字节相同、顶层非对象同样处理、单字段类型错不清零不留备份、rename 失败不崩且原文件不变),并把既有「garbage 文件」用例改为断言 `corrupt === true`。反向验证:改回「默认值覆盖」→ 4 条变红。只做读侧,原子写属 #290。

### dsh-inventory 0.14.7 — bootstrapRepoClone 补齐 mkdir/explainError,首次克隆不再抛 ReferenceError(#287)

**问题**(原始 #266):`lib/sync-apply.js` 的 `bootstrapRepoClone`(无底座时的一次性 shallow clone)引用了两个未定义标识符:`await mkdir(...)`(文件里导入的是 `mkdirSync`)与 `explainError(...)`(从未定义)。新机器首次同步走自动克隆这条路必抛 `ReferenceError`,错误信息还不是可读的引导语。

**修复**:建目录改用 `mkdirSync(repoRoot, { recursive: true })`;失败文案改走同文件已定义但从未被调用的 `describeCloneFailure` 并补全分支 —— 缺 git 二进制 → 提示安装或配置 `options.gitBin`;超时 → 提示重试或加大 `timeoutMs`;stderr 命中鉴权特征 → 「鉴权失败,请检查 token 或仓库地址」;其余带退出码 + stderr 尾三行。

**验证**:`test/sync-apply.test.mjs` 新增 4 条(`options.gitBin` 注入假 git 脚本,不碰网络):克隆成功落盘、已有底座不动、缺 git 报中文而非 ReferenceError、远端不可达报「退出码 128 + stderr」且清场可重试。反向验证:改回未定义标识符时三条变红。

### dsh-inventory 0.14.5 — clone 传输的清单路径必须落在克隆根内(#286)

**问题**(原始 #265):`lib/sync-remote.js` 的 `fetchViaClone` 用 `readFileSync(join(dir, path))` 读清单,而 `path` 来自用户配置。写 `../../etc/passwd` 或绝对路径就能读到克隆目录之外的文件;克隆内容里指向外部的符号链接同样能读出去。

**修复**:新增 `clonePath(dir, rel)`,先按 `resolve` 判字面是否越界,再用 `realpath` 判软链解析后的真实路径是否仍在克隆根内。越界时 `fetchViaClone` 返回 `unsafePath: true`,`fetchManifestText` 立即报错返回 —— 不重试别的 ref、不降级到别的传输,也不让这个错误被说成「清单尚未发布」。

**验证**:`test/sync-issue-286.test.mjs` 6 条,覆盖 `../x`、`../../etc/passwd`、`/etc/passwd`、软链外指四种拒绝 + 正常路径;反向验证已实测。

### dsh-credential-vault 0.6.6 — 错误面加固:畸形 iv/tag 不再泄露字段、残留暂存文件不再卡死轮换(issue-289 / #268)

**背景**:#268 审查发现两处错误面问题。①`openEnvelope` 对畸形 iv/tag 抛原始 `TypeError`(`ERR_CRYPTO_INVALID_AUTH_TAG` 等),而本包的设计是「单一错误、无 oracle」——TypeError 泄露了「哪个字段先坏了」,可用于区分「密码错」与「密文损坏」。②`rotateKey` 用独占写 `vault.json.new`,上一次轮换中途退出留下的暂存文件让之后每次 rotate 都 `EEXIST` 崩溃,且不说明原因。

**改法**:①把 key 派生、iv 解析、AAD、tag 解析、解密收进同一个 try,任何非 `EnvelopeError` 的异常折叠成与解密失败完全相同的 `EnvelopeError('decryption failed')`。②rotate 在独占写暂存文件前先清掉残留——store 创建时的 D4 恢复已给过它一次被采纳的机会,走到 rotate 还没被采纳说明它换不上,删除不丢有效状态。

**验证**:新增 `test/issue-289-envelope-oracle.test.mjs`(错密码/畸形 iv/畸形 tag 同一种错误)与 `test/issue-289-rotate-leftover.test.mjs`(残留文件下 rotate 不 EEXIST 且凭据不丢);包全量 243/243 通过,两处实现还原时对应测试分别变红。

### dsh-task-dispatcher 0.9.5 — 移除 ecc 名册依赖,空名册明确报不可用(issue-279)

**背景**:对比 MichengAI/dsh-agency-agents 后,用户选择「只清理」:删除本仓库 ecc-agent-presets 包。#226 起该包不在 dsh.profile.bundles、133 个 preset 从未注册,删除对运行时零变化;「依赖保留待重启用」的部署状态随本包删除一并终止。

**改法**:①删包与全部引用(profile 依赖 / lockfile importer / scripts 清单 / 文档计数 8→7);②role_search 对空名册(只剩内置组合)明确报告「无委派角色,功能不可用」,替代误导性的「No role matched ... to list all 0 roles」;③撤下依赖 ecc 名册的测试(real-roster / synonyms-live / english-baseline),role-routing 保留文本契约。

### ecc-agent-presets — 包已移除(issue-279)

收纳 133 个 ECC preset 的 bundle(issue-151)整体删除。#226 起不在 dsh.profile.bundles(2026-11-11 的启用止于 #226 移出 bundles),133 个 preset 从未注册;删除对运行时零变化。历史条目保留如下。

### dsh-deep-ptc-mode 1.18.0 — 单次 run_code 时限放宽到 30 分钟 + 分批续跑约定(#236)

**问题**:`run_code` 单次程序的硬时限来自 `ptc-runtime` 这一行的配置,而 `@deepseek-ai/dsh-base` 声明该行时**不带任何 config**,于是 `dsh-ptc-runtime-node` 的 loader 默认值(默认 120s / 上限 600s)生效。前台阻塞的工具(如 `ralph`)整个循环跑在一次程序里,长目标在 600s 被截断,重新调用又从第 1 轮开始——实测 20 轮审查里最慢一轮 577s,9 个子会话都停在「round 1 of 20」。`foregroundSeconds`(5–600)与它无关:那只设 shell executor 行,改它不会放宽 `run_code`。
**修复**:本包 `cordis.patch.yml` 按行 id 覆盖 `ptc-runtime`,**只抬上限**(`maxTimeoutMs`),默认值保持宿主原值——程序的时限同时也是它不可插话的窗口,抬默认会把每段普通程序的静默期一起拉长。要长预算就显式传 `timeoutMs`(工具描述会印出默认值与上限)。同时把「一次程序有硬时限且不可插话、需要时显式传 `timeoutMs`、跨程序要分批并用编号交接文件续跑」写进注入规则(`lib/rules.mjs`)与中英 README,文档里**不写具体毫秒**(只留在 patch 里)。契约测试用宿主自己的 patch 层组合一遍真实 base 声明,行被改名时会红而不是静默失效。不修改也不包装官方 `dsh-tool-ralph`。

### dsh-deep-ptc-mode 1.17.3 — 第 13 个工具不再静默顶掉第 1 个(#249)

**问题**:`lib/tool-policy.mjs` 的 `load` 里写着 `if (row.selected.size > 12) row.selected.delete(...)`,`12` 没有名字、没有注释、没有配置、也不回传给调用方。第 13 次 load 把第 1 个挤出 `selected`,`load` 的返回值却仍把它算进 `loaded`、note 仍承诺「Deferred names … will appear in full in the next host SDK」;下一次 `sdkDefinitions` 按 `selected` 过滤,被挤出的工具就此消失,而模型以为自己加载过它,于是去调用一个宿主侧不存在的工具。deferred 分支同样会挤人,同一句承诺对它也不成立。

**修复**:上限提成具名常量 `SELECTED_TOOL_LIMIT = 12`(注释写明来源:上游 1.7.3 导入时带过来的数,约束生成的 SDK 段落),所有入选用同一个 `select()` 收口,挤出的名字逐条记进新字段 `evicted`;返回值新增 `evicted` 数组,note 在真挤出时改口成「这些名字已从本次 SDK 移除,需要时请重新 load」并列出名字,deferred 的承诺只在确有 deferred 名字仍被选中时才说。同时保证返回值与 `selected` 一致:`loaded` 只保留仍被选中的 schema,同一批里被后续名字挤掉的也进 `evicted`。既有字段(loaded/unavailable/deferred/nextStep/note)名字与形状不变,只新增 `evicted`。

回归测试(`test/tool-compatibility.test.mjs`):连续 load 到第 13 个 → `evicted` 为 `['external_0']` 且 note 带名字与「重新 load」;被挤出的名字不在下一次 `sdkDefinitions` 里、重新 load 能拿回(并把再次被挤的那个也报出来);未超限时 `evicted` 为空(不误报)。

### dsh-skill-surface 0.4.6 — 技能提醒先筛目录再切上限(#248)

**问题**:`shortlist()` 先按 curated 顺序切到 `MAX_NAMES`(3) 个,`index.js` 才用目录里真实存在的名字过滤。ui 域的 curated 第 4 个 `accessibility` 因此永远进不了候选——若这台机器只装了它,过滤后为空,这一轮连提醒都不出现,无日志也无降级(#218 建立的宿主提醒在最该提醒的 UI 轮次静默失效)。
**修复**:把 `available` 传进 `shortlist`,先按目录过滤再切上限;上限仍约束一条提醒最多列几个名字。回归测试:目录只有 `accessibility` 时仍产出提醒并点名它;目录齐全时仍不超过 3 个名字。

### dsh-deep-ptc-mode 1.17.2 — #258 review 遗留:引号配对改成直接找伴、未闭合围栏内不再更严、尾向判据认任意字母(#260)

**问题 A**:`maskQuotedSentenceStops` 的「引号预算」与消耗口径不一致——预算只过滤词内撇号,消耗时还会把词尾所有格(`files'`)当撇号。于是所有格在预算里算了一个可配对引号、消耗时又不扣,它之后的落单引号照样开栈、照样吞句号。**修复**:删掉预算,改成在需要开引号时直接向后找「能闭合它的同伴」(承诺跳过词内撇号);`files'`、`doesn't`、`'quoted text.'` 三种形状各自归位。

**问题 B**:`hasPseudoToolCall` 对未闭合围栏内的内容要求「名字 + 参数 + 闭合」三件套,比围栏外更严——正文里出现一个孤立 ```` ``` ```` 之后,只带 `<function name=` 的真调用不再命中。**修复**:未闭合围栏内复用同一套判定;闭合围栏的内容仍不参与(文档示例)。

**问题 C**:数字失控的尾向判据用 `[A-Za-z\u4e00-\u9fff]`,假名/谚文/西里尔等语言的说明文字不算「正文」,合法列表后接一句日文仍被当失控截断。**修复**:改用 `\p{L}`。

### dsh-inventory 0.14.4 — 远端「没发布」按每个传输各判 + 挂载超时只记 timeout(#238 #251 #252)

**问题 A(#238)**:`lib/sync-remote.js` 只有一个共享的 `missingFile`,每个传输都给它赋值:raw 报 500 之后,紧接着 contents API 的 404 又把它翻成 true。注释写着「每个传输都 404 才算没发布」,实现是「最后一个说话的赢」。**修复**:raw / contents API 各记各的 `notFoundRaw` / `notFoundApi`,两者都是 404 才判没发布(默认分支重试也按各自传输记);5xx、403、传输崩溃都只是「没读到」。

**问题 B(#251)**:走到 missing 分支时 `attempts`(每一次传输的状态码、git clone 的真实报错)不再拼进 error,404 被「凭据为空/过期、ref 写错、path 写错、真的没发布」四种原因共用。私有仓库无 token 时 raw 与 contents 双双 404 → 面板显示「尚未发布」、`syncApply` 安静地「无需安装」。**修复**:missing 分支的 error 带上全部 attempts;clone 报鉴权错(`could not read Username` 等)且「本次没带 token」或「用同一个 token 探仓库被拒」时以「鉴权失败」报错并保留 attempts——后者才覆盖「token 填了但过期/无权限」,因为 GitHub 对这两种情况在 raw 与 contents API 上都回 404;clone 报分支不存在时回到 ref 建议;本地 `EACCES/EPERM/ENOENT` 不再被当成凭据错。服务层把判定理由透传为 `emptyReason`,`syncApply` 在远端没有清单时直接报原因而非逐项「清单里没有这一项」,**发布路径新增空底座确认**——只有仓库本身读得到(`repoAccess=ok`)才允许把双 404 当成「首次发布」写入,否则拒绝写入以免以空底座覆盖其它机器的分节;空舰队结论也会清掉上一次的失败横幅。顺带把 `gitBin` / `clone` 两个 seam 在 `fetchManifest` 里接上(以前传了也不生效)。

**问题 C(#252)**:`gate.js` 的 `withTimeout` 超时后 `resolve(undefined)`,调用方随后照旧写 `mount agent=…` 成功行——日志里既没有失败状态,又谎报了一次成功。**修复**:超时分支写 `status=timeout` 并抑制成功行;正常分支的成功行补 `status=ok`,而「plugin 返回了但没有 fiber」写 `status=nofiber`(它与超时同形,以前同样被算成挂上了);失败分支补 `status=error`,巡按 `mount .* status=` 就能一次读完三种结局。

回归测试:raw 500 + api 404、raw 404 + api 403 都不判 `notFound`,双 404 才判且 error 带两次 404;token 空 + 全 404 + clone `could not read Username` → 鉴权失败而不是「未发布」(`fetchManifestText` 与 `syncStatus` 各一条);clone 报分支不存在时回到 ref;syncApply 无清单时报原因;gate 超时只有一行 `status=timeout` 且无成功行,正常挂载只有一行 `status=ok`。

### dsh-deep-ptc-mode 1.17.1 — 三处误判合法文本:数字列表/示例代码/撇号(#239 #240 #241)

**问题 A(#239)**:`detectNumberRunaway` 在第一个合格 run 处直接返回,从不看它是否贴着文本尾部——中段的种子数组、端口表被当成「计数失控」,`trimTo` 落回列表开头,把其后正文(含结论)一起截掉;真失控时又会从更早的合法列表处切。重复检测器 `findRepeatingTail` 一直是尾向的,只有这个检测器漏了。**修复**:要求 run 之后不再出现字母/汉字(模型一旦恢复成句就说明它停了),并取最后一个符合条件的 run。该检测器属 confirmed-repeat 桶,按既有契约不做围栏豁免(精确重复无论出现在哪都切)。

**问题 B(#240)**:强模式 `/<tool_call>…<\/tool_call>/` 不要求块内出现 function/parameter 名字信号,任何成对标签都算「已完成的调用尝试」,且围栏从未参与判定——回答「怎么调用工具」时贴的示例代码被切断并归因「你的调用没被执行」。**修复**:该模式要求块内出现 `<function name=` 或 `<parameter name=`;`hasPseudoToolCall` 只看闭合围栏之外的内容(文档示例不参与判定),未闭合围栏内的内容仍参与、但只认「名字 + 参数 + 闭合」三件套——避免正文里一个孤立围栏就把其后判定永久关掉。

**问题 C(#241)**:`maskQuotedSentenceStops` 把英文撇号当引号开合,一个 `doesn't` 里的撇号就让栈里永远挂着待闭合项,其后所有句号被掩成占位符,`splitSentences` 不再断句——锚点把铺垫当结论、软切闸被拒。**修复**:前后都是字母的 `'` 按撇号处理、不参与开合(词尾所有格 `files'` 在没开引号时同样按撇号处理);引号预算与消耗用同一套过滤,且只有后面确实还有同种引号可配对时才当开引号,落单的引号按字面处理。

### dev-flow 0.8.3 — #254 review 遗留三项:截断不再吃掉列表 / 缺失证据不再诬告 stale / 板面也报截断(#256)

**问题 A**:#243 的截断提示走的是 `ghHintText`,而 `PrCard` / `IssueCard` 是「有提示就只渲染提示」——一旦命中上限,已经抓到的 200 行 PR/issue 一行都不显示,比修前更差。**修复**:截断不算失败提示,列表照常渲染,列表末尾追加一行说明(与 `StashCard` 的「已显示 / 总数」同形)。

**问题 B**:#244 只给卡片加了「合并证据暂不可用」,但 `stale` 仍按 `flow.stage !== evidence` 判——合并查询超时后,卡片同时显示「状态过期」与「证据暂不可用」,两句互相打架。**修复**:合并证据未知且 `.flow` 写 `done` 时不再判 stale。

**问题 C**:板子从同一批有上限的列表画出,却只有 PR / issue 卡带截断提示,列头只显示 `cards.length`。**修复**:`buildTaskBoard` 透传 `truncated.{prs,issues}`,板面显示同一句说明。

**问题 D(注释)**:`runCommand` 在致命模式下的 spawn error 由 `null` 变成 `undefined`(现仓无致命调用者),已在该函数注释里写明。

### dsh-websearch-failover 0.6.2 — truncated 透传真值 + 余额探测超时同源 + 4xx 不再误判冷却(#245 #246 #247)

**问题**:①`core.search` 算出了 `truncated`,宿主层却写死 `truncated: false`,模型永远看不到「结果被提供方截断」(#245);②余额探测内部写死 8s 上限,`doRefresh` 根本没把 `defaults.timeoutMs` 传下去,超时又被塞进 `status: 'error'`,面板只剩下一个「未知」(#246);③失败分类先看正文关键词再看状态码,400/422 正文里出现 `exceeded` / `api key` 就被判成 quota(1800s)或 auth(86400s),而重试同样的请求永远好不了(#247)。
**修复**:①`truncated: result.truncated === true`,而 core 的口径改成宿主契约那句「seam 真丢了结果」——**请求被夹到 50 条、且提供方填满了这个更窄的窗口**才算真;只是「填满请求」不再置真(否则默认 `limit=4` 的每次搜索都会让模型去细化一个背后没东西的查询)。夹紧仍写进 `plugin.log`(`limit clamped 100 -> 50`),宿主 `WebSearchResult` 只有 `sources` / `truncated`,没有 notes 字段。②余额探测的上限顺序与搜索一致(行内 `timeoutMs` → `defaults.timeoutMs`),超时单独给 `status: 'timeout'` 并保留 `detail`;dsh-inventory 面板把 error/timeout 的原因显示出来,并且不再把余额探测失败画成「冷却」。③429/402/401/403 之外的 4xx 一律 `bad_request`、不写冷却(408/425 属可重试,仍按 `error` 进冷却)。回归测试:requested 100 / 62 行 → `sources=50` 且 `truncated=true`;requested 4 / 1 行 → `false`;上限 60ms 且端点不响应 → `status=timeout`、`detail` 带原因;行内 400ms 覆盖默认 60ms;400「size exceeded」/ 400「api key」/ 422「exceeded」均无冷却,408 仍冷却,429/401 冷却不变。

### dsh-inventory 0.14.3 — 余额探测失败原因上屏(#246)

**问题**:工具管理页的余额列只读 `remaining` / `total` / `unit`,宿主探到的失败原因 `balance.detail` 从不显示,探测超时看起来和「没有余额接口」一模一样。
**修复**:`providerBalanceText` 在 `balance.status` 为 `error` / `timeout` 时用「余额读取失败 · <原因>」而不是「未提供余额接口」;两者都走中性状态(`providerStatus` 不再把 `balance.status === 'error'` 映射成「冷却」——冷却只由 `cooldown.active` 决定)。其余渲染行为不变。

### dev-flow 0.8.2 — 面板四处静默失败改为可见(#242 #243 #244 #250)

**问题 A(#242)**:`fileDiffOf` 以 `maxBuffer = maxBytes*4` 读 diff,一旦超过就由 `runCommand` 丢掉已读内容并返回 null,于是超大改动渲染成「没有改动」(实测 1.69 MB 的 diff → `diff.length=0`、`truncated=false`),未跟踪路径还会退化成一整段「新增文件」。**修复**:新增 `runCommandCapped`(读满 `maxBytes+1` 即停并返回 `{stdout, capped}`),`fileDiffOf` 据此给出 `truncated:true` 并保留真实前缀;`capped` 时不再走未跟踪文件渲染。

**问题 B(#243)**:`gh pr list` / `gh issue list` 写死 `--limit 30` 且完全静默——第 31 个开放 PR/issue 整张卡不存在,列头只是显示一个更小的数字。**修复**:上限提到 200(`OPEN_LIST_LIMIT`),查询满额时快照带 `prsTruncated` / `issuesTruncated`,面板显示「列表已达单次查询上限」。

**问题 C(#244)**:合并 PR 查询超时返回 null,任务板用 `Array.isArray(...) ? ... : []` 折成空数组,「问不到」与「确实没有」合流——已完成的分支被打回 dev 列,其 `.flow` 同时被判 stale。**修复**:保留 null 语义(`mergedPrsUnknown`),有分支但无开放 PR 的卡片标 `mergeEvidenceUnknown` 并在证据行说明;该查询超时从 15s 提到 30s(它是三条里最重的)。

**问题 D(#250)**:`needsUser` 先截断到 3 条、再用截断结果回填 `card.action`,第 4 条之后的卡片动作为 null,条带上也没有「还有 N 条」。**修复**:截断只作用于条带,`card.action` 用完整列表回填,板子带 `needsUserTotal`,条带显示「还有 N 条未列出」。

### dsh-task-dispatcher 0.9.4 — delegate_role 启动 spec 摊平(#237)

**问题**:`delegate_role` 交给宿主 `subagents.startActivation()` 的 spec 把 `prompt`/`parent`/`maxDepth` 埋在 `request` 子对象里,而宿主 `SubagentActivationSpec` 是三者的顶层字段(读取点 `dsh-subagent/lib/index.js:1479/1492/1557`(parent/prompt)与 `:3019/3024`(provider/parent.id))。宿主读 `spec.parent.id` 直接抛 `TypeError`——在当前宿主契约下 `delegate_role` 必然失败。**修复**:spec 摊平为 `{ provider, label, ...request, parent, maxDepth?, signal, delivery }`;测试断言从 `seen.request.*` 改为 `seen.*`,并新增「spec 不得带 `request` 键」「`seen.parent.id`」「`seen.prompt` 为数组」三条,改回嵌套形状即红。

### dsh-deep-ptc-mode 1.17.0 — 治理器设置路由补源站校验 + 归因盲区警告(issue-234)

**问题 A(安全)**:治理器设置 POST 路由(`/plugins/stall-governor/settings`)经 `ctx.webServer.register` 注册、绕过 /api 授权层,却**没有同源校验**——本仓库其它四个 bundle 的状态变更路由全都做了该检查,唯独此处缺失。任意网页可在用户浏览时跨站 POST,改检测阈值、关闭命令执行纪律块或切换注入语言。
**修复 A**:补上与其余四份逐字等价的 `isForbiddenOrigin`(cross-site / Origin 空或不可解析 / Origin≠Host 一律 403;无 Origin 的 curl 与同源 fetch 放行),并把该第 5 份拷贝纳入仓库级 `test/copy-drift.test.mjs` 契约(改坏任一份即红)。

**问题 B**:工具归因失败的 external 工具被当 official、永不隔离,且**日志层面完全静默**(目录结果里仅有 `layer: unattributed` 标注)。修复:该工具**失败时**按工具名警告一次(派发不警告;插件自己的 `deep_ptc_tools` 排除),生产路径经 `ctx.logger.warn` 输出,并有走 `installToolCompatibility` 公开入口的测试守护。

### dsh-websearch-failover 0.6.1 — 余额探测移出互斥区(issue-234)

**问题**:`doRefresh` 在锁内做网络探测(上限 8s),并发的搜索 stats 写入被挡在锁外。**修复**:探测在锁外、RMW 留在锁内(锁内重读),并加「新读数才覆盖」守卫——探测出锁后两次并发 refresh 可能乱序落盘,旧读数会覆盖新读数(评审实测指出)。回归测试两条:慢探测(1000ms)期间并发搜索不被阻塞(修复前实测等满 1004ms);先慢后快两次并发 refresh,最终余额是新值。

### dsh-skill-surface 0.4.5 — 提醒回声守卫改为行级(issue-234)

**问题**:`looksLikeNudge` 命中即丢弃整个文本块——用户消息里引用提醒格式时,同一条消息里的真实任务一起消失,nudge 不再触发。**修复**:`stripNudgeLines` 只剔除提醒行,保留其余文本;纯引用块仍整体丢弃。

### dsh-credential-vault 0.6.5 — defineTool 兜底与 dispatcher 拷贝对齐(issue-234)

**问题**:同一份兜底实现被两个 bundle 各写一遍,判空口径已经分叉——vault 用 `length === 0`,dispatcher 用 `trim().length === 0`,于是纯空白串在两边判定相反(契约测试实测)。
**修复**:vault 改为 `trim()`(更严,与 dispatcher 一致);`test/copy-drift.test.mjs` 改为同一输入矩阵(缺失/null/纯空白/正常)比对两份实现。

### dsh-inventory 0.14.2 — prompt-inject 的 origin 守卫纳入契约(issue-234)

**内容**:`lib-prompt-inject.js` 是本包第二份 `isForbiddenOrigin`(第一版契约测试漏了它)。本次只做形态对齐(多行 if 改单行)并纳入 `test/copy-drift.test.mjs`;清单同时改为「仓库扫描集合必须等于钉死清单」,第七份出现时自动红。

### 仓库级 — 重复实现契约测试(issue-234)

新增 `test/copy-drift.test.mjs`:全部六份 `isForbiddenOrigin` 与两份 defineTool 兜底实现纳入契约。各 bundle 必须独立可 `link:` 安装,无法跨包共享模块,故用测试把「一处修了其余不动」的风险变成测试时的失败。纯测试改动,免升版。

### ecc-agent-presets 0.1.1 — preset 名册收缩哨兵反转(issue-226)

**问题**:主 profile 此前挂 5 个白名单委派 preset(architect/planner/code-reviewer/security-reviewer/build-error-resolver)+ 133 个 ECC preset,组合树 preset patch 行共 142(另含 dsh-deep-ptc-mode 运行时注册的深度PTC,不在 patch 行内);用户要求只留四个内置(standard/ptc/minimal/cordis)与 dsh-deep-ptc-mode 运行时注册的深度PTC模式。

**改法**:①部署哨兵反转——主 profile 不得再挂白名单 5 行;②README 白名单段落改退役说明;③部署侧删 profile 补丁白名单块(-1049 行)并从 bundles 移除 ecc-agent-presets(依赖保留,可随时重启用);复验组合树 preset 行 = 4。

### dsh-credential-vault 0.6.4 — 审计日志自截断 + 导入备份有界(issue-232)

**问题**:`trimAudit` 只在 HTTP API 请求后调用,纯 `credential` 工具路径(模型高频 use/reveal)下 `audit.log` 无限增长;`applyImport` 每次导入留一份全量 `vault.json.bak-*`,无上限累积。
**修复**:`appendAudit` 每 25 次写自检并截断(保留全部 reveal 记录);导入备份只保留最近 5 份。

### dsh-websearch-failover 0.6.0 — `--timeout` 真正生效 + 可手动解除冷却(issue-232)

**问题**:CLI `--timeout` 接受参数但 `core.search` 不接收,静默无效;auth 类冷却 86400s 无任何出口,只能手改 state 文件。
**修复**:`core.search` 接受 `timeoutMs` 并优先于配置默认值(回归测试:配置默认 60s、请求 150ms,断言搜索在 5s 内返回;去掉该优先级时实测等满 60s 才失败);新增 `clearCooldown` + `POST /api/clear-cooldown` + 面板「解除冷却」按钮(仅冷却中显示)。

### dsh-inventory 0.14.1 — 更新流程的构建判断修正(issue-232)

**问题(比原报告更严重)**:`needsBuild` 对 `packages/dsh-websearch-failover/lib/` 的任何改动返回 true,而该目录是**被 git 跟踪的源码**(在 `files` 里、已提交),不是构建产物;随后执行的 `pnpm build:websearch` **在本仓库根本不存在**——实测 `Command "build:websearch" not found`。结果是凡改动落在 `packages/dsh-websearch-failover/lib/` 的更新都会走 undo 路径(只改 README 等不命中该前缀的改动不受影响)。
**修复**:`needsBuild` 只对真正生成的部件(`dsh-inventory/client/`)返回 true;新增根脚本 `build:inventory-client`,更新流程改调它。

### dsh-deep-ptc-mode 1.16.1 — 提问超时上限不再被字符串绕过(issue-232)

**问题**:`ask_user_question` 的超时守卫要求 `typeof args.timeout === 'number'`,传 `"9999"` 即完全跳过上限。
**修复**:先归一化(数字字符串按数字处理)再判上限。

### dsh-inventory 0.14.0 — MCP gate 搜索上限收紧 + 插件更新异步化(issue-230)

**问题 A**:gate 从会话 cwd 向上找 `.dsh/mcp.json` 的默认是走到根(`Infinity`)——克隆一个自带深层 `mcp.json` 的仓库,命中即对所有新会话静默挂载声明里的任意 stdio 命令,全程无确认。
**修复 A**:默认上限收紧为 **16 层**(真实工作区都在其仓库根之下);更深的依赖可在 gate 行 config 显式写 `searchParentLimit`(0 = 只看 cwd,负数 = 走到根)。README 已补说明。

**问题 B**:插件更新路由(`lib/plugin-update.js`)全链路 `execFileSync`,`pnpm install` 上限 300s——点「更新」期间整个宿主事件循环冻结。
**修复 B**:gitIn/runIn/checkSyntax 全部改为 spawn + timeout + maxBuffer 的异步实现(failure-as-value 语义保持;与旧实现的差异:超时/超限时失败原因写明 timeout/maxBuffer 而非笼统退出码),更新期间事件循环可响应;新增可响应性回归测试(runUpdate 注入面 + timer 延迟采样,反向验证:同步阻塞替身下测试实测变红)。

### dsh-websearch-failover 0.5.3 — search 的 stats 写入串行化(issue-230)

**问题**:旧代码丢写的根因是 `runtime` 在 `await coreSearch`(网络等待)之前读出、之后整份写回——RMW 跨越了 await,写回过期快照,连带覆盖面板 refresh 写入的余额;stats 段也没走 #103 加的互斥队列。
**修复**(两层,都在):①search 成功/失败两条路径的 stats RMW 改为**锁内重读**当前盘上状态再写回(行为修复的承重件);②该段与 refresh/resetStats 并入同一把 `refreshMutex`(防御性收敛)。并发回归测试入 test-host-plugin;反向验证如实说明:回退为「预读旧快照」式实现时测试变红(实测 6 并发丢 2 次),mutex 本身可摘除而测试仍绿——防丢靠锁内重读,mutex 保证与 refresh 的串行次序。

### dsh-task-dispatcher 0.9.3 — 注入文本对齐宿主 Team 工具面(issue-225)

**问题**:zh/en 分档 bullet 仍写「组队(`spawn_teammate` + 任务板)」,而 `spawn_teammate`
已在宿主 0.2.1-rc.2 移除(官方 upgrade guide:agent-team-subagents)——指引指向不存在的工具。
宿主现行机制:teammate 用标准 `subagent` 工具创建,共享任务板是 `team_task_create/list/get/update`
(CAS + revision);且宿主 README 明确「任务更新不会唤醒成员、不会结束 `wait_agent`、不投递消息」。

**改法**:①zh/en 组队条款改为 `subagent` 派成员 + `team_task_*` 任务板;②补「任务更新不唤醒成员,
需要谁行动必须 `send_message` 点名」;③README 的 spawn_teammate 注记改为现状描述。
**测试**:triggers.test.mjs 增 2 条守护(文本禁现 `spawn_teammate`、必须点名 `team_task` 与
send_message 唤醒条款),均做反向验证(改坏实现分别变红);包内 91 条全绿。

### dev-flow 0.8.1 — 前置自检 vault-first:gh 未认证先查凭据保险库(issue-224)

**问题(本会话实证)**:FLOW.md 前置自检写明「gh 未认证 → 输出命令让用户自己在终端执行」,
而整条纪律链(常驻契约/FLOW.md/委派纪律)零提及凭据保险库——lead 在库里有 github token 的情况下
仍照条款向用户要 `gh auth login`。行为层 bug:纪律把 agent 指向用户而不是库。

**改法**:两条注入通道同批统一——①FLOW.md 前置自检的 gh 条款改为 vault-first;②**每轮常驻契约**
(lib/contract.mjs 硬规则段)的环境前置条款同样改为「先查凭据保险库」(0.8.0 起契约随每轮注入,
本会话实证它正是 lead 在库里有 token 时仍向用户要 gh auth login 的直接触发源)。均写明
`GH_TOKEN=$DSH_CRED_*` 经 shell 工具调用使用(注入只达 shell 调用,不在 run_code 的 process.env,
与 0.6.2 的 note 口径一致);库里没有可用凭据才把交互式登录交给用户。契约测试锁死条款
(FLOW.md 测试 + lintContract 新 marker「凭据保险库」,删即红);契约渲染 1134/1600 字符预算内。

### dsh-credential-vault 0.6.3 — 指针 required:true + 交互式 CLI 登录先查库(issue-224)

**问题(goal 取证)**:#220 的三行指针是 deep-ptc 会话里唯一可达的保险库指引,但它(a)是 optional
context——minimal 系组合(includeRuntimeContext:false)下子代理完全看不到;(b)未点名交互式 CLI
登录这个高频翻车场景(gh/docker/ssh),指引用词只覆盖「向用户要密钥」。

**改法**:指针注册加 `required: true`(子代理也看得到);文案逐个点名 `gh auth login`/`docker login`/
`ssh-add`——先查库,库里没有才把登录命令交给用户;补 `GH_TOKEN=$DSH_CRED_*` 实例。4 条契约测试
锁死(文案退回/注册丢 required 各自红)。无机制改动。

### dsh-deep-ptc-mode 1.16.0 — deep_ptc_tools 搜索三层合并 + 声明式工具归属(issue-223)

**问题(独立对抗验证 + 主上下文源码复核)**:① `deep_ptc_tools` 的 `search` 按 external→official→unattributed
逐层短路,一层命中即 return——官方 subagent 系命中后,unattributed 层的 `role_search`/`delegate_role` 被遮蔽
(实测 `search('delegate role subagent dispatch')` 只回官方 3 条,自然语言委派查询看不见角色工具);②工具归属靠
源码刮取且只读包入口文件,task-dispatcher 注册在 lib 经辅助函数间接调用 → role 工具 unattributed →
observe() 永不隔离,依赖损坏窗口期(如 js-yaml 悬空)反复盲调无保护。

**改法**:① search 合并为**单一排序结果**,逐条带 `layer`/`provider` 标注,任一层命中不再遮蔽其它层
(隔离排除语义不变,unattributed fail-open 契约保留);② `official-names` 新增声明式归属:读取 bundle
package.json 的 `dsh.toolNames`,刮取保留为不声明 bundle 的回退。配套声明见 task-dispatcher 0.9.2 与
skill-surface 0.4.4。**顺序约束**:归属与搜索合并必须同批——只修归属会把 role 工具变 external 从 SDK 隐藏,
而官方层短路依旧,反而制造「既看不见又搜不到」的真死锁。测试 34→37 条(合并语义/声明归属/声明工具可隔离)。

### dsh-task-dispatcher 0.9.2 — package.json 声明 model-facing 工具名(issue-223)

`dsh.toolNames = ["role_search", "delegate_role"]`:deep-ptc 的声明式归属直接读取,不再依赖源码刮取
(注册在 lib/role-tools.mjs 经 registerRoleTools 间接调用,入口文件零注册字面量,刮取恒空)。无代码变更。

### dsh-skill-surface 0.4.4 — package.json 声明 skill_get(issue-223)

`dsh.toolNames = ["skill_get"]`:fallback loader 以展开语法注册(`register({ ...LOADER_BASE, ... })`),
源码刮取认不出;声明后归属与隔离保护生效。deep-ptc 组合下该 loader 因 `when: !hasOfficialLoader` 不注册,
运行时无影响;声明只补齐归属通道。无代码变更。

### dsh-credential-vault 0.6.2 — deep-ptc 使用指引修正:use/get 说明精准化 + context 通道短指针(#220)

**问题(实测取证)**:issue #220 报告 deep-ptc 会话「hint 段缺席 + DSH_CRED_* 注入失效 → AI 试错后多次走
reveal 逃生门」。取证(session-2fb16c46/860e5dd2/b9ef7417 的 session.v4.jsonl.zstd + 2026-11-18 本机实测)
推翻两条机制断言:hint 段其实已装进系统提示(92,580 字符,3% 处,被大提示淹没);零明文注入通道经
`await tools.bash` 实测可用(injected-nonempty),run_code 进程环境按设计本来就没有该变量。真实缺口是
**指引不精确**:use 的 note 只说「injected into each shell call」,模型在 run_code 的 process.env 里
测错表面,误判通道失效退回 reveal(audit.log 十二次记录)。

**改法**:`use` 的 note 写准三件事(变量经模型 shell 工具调用注入;run_code/PTC 进程环境按设计没有、
勿用 process.env 验证;shell 工具里仍找不到 = 通道未接通,停下告知用户而不是退回 reveal);`get` 的
note 点明 reveal 是审计过的逃生门;新增 `dsh-credential-vault:pointer` context 注册(order 20900,
三行静态文案,落在模型确实遵循的运行时上下文快照里,完整 section 与索引不动);hint 规则 3 与 README
「提示词约定」同步措辞。测试假 ctx 补 `context()`,新增 4 个红绿测试(231/231 全绿,node24 套件口径,与 CI 一致)。

**边界**:不改 env-injection 注入机制与 hint section 结构;不动宿主与 deep-ptc-mode。

### dsh-inventory 0.13.0 — 技能目录收窄:模型可见 catalog 269 → 16(#221)

**问题(实测)**:`~/.agents/skills` 的 269 个技能被全量挂进每个会话的 catalog,抽查 418 个
注入过 catalog 的会话,**只有 31 个(7.4%)加载过 skill**;session-b2d5841c 八轮 162 次工具
调用 0 次 `skill`,用户明说「在必要时刻加载skill」后仍为 0。上游 `docs/subsystems/skills.md`
确认没有自动加载,正文只能由模型主动调,瓶颈在 catalog 规模而非提醒力度。

**改法**:新增 `lib/skill-selection.js`(`planSelection`/`applySelection`,复用
`skill-toggle.js` 的外科式 frontmatter 编辑)与 `bin/skill-catalog.mjs`
(`--root/--keep/--keep-file/--restore/--dry-run/--json`,退出码 0/1/2)。把无关技能标成
`disable-model-invocation: true`:模型看不见,用户仍可用 `/名字` 调,内容不删不移动,
`--restore` 一键还原。根脚本 `pnpm skill:catalog`。

### dsh-skill-surface 0.4.3 — nudge 自报家门 + 委派注入提示(#218)

**问题(实测)**:session-3e82a079 全转录里 skill-nudge 正常触发 3 次,但 skill 工具调用 0 次。
lead 把 nudge 一行裸文本标注为 "leaked instruction / stray instruction" 丢弃(L306/L554/L647),
又在 16 次 delegate_role 提示词里写死「不要调用 skill/web_search」(L172/L501/L612/L751/L1226)——
机制正常,行为层整条链路被掐断。根因之一:nudge 不带来源,模型只能猜。

**改法**:渲染行前加机器前缀 `[宿主提醒·skill-surface] `(来源写进文本,归因不再依赖记忆);
行尾追加「;委派时可用 skills: 同名点名注入。」把委派通路的用法一并教掉。
`NUDGE_MAX_CHARS` 120→160:实测 UI 域 worst-case 行 140 字,旧上限会把 NUDGE_SUFFIX 截断,
反而破坏回声守卫(looksLikeNudge 依赖前后缀完整)。echo guard 本身不变。

### dsh-task-dispatcher 0.9.1 — 委派纪律:加载技能 ≠ 探索宿主(#218)

**问题(实测)**:同会话里首次委派的子代理跑去研究宿主实现而空手而归后,lead 自创
「不要调用 skill/web_search」连坐令并复制了 16 次,整棵代理树的技能通路被禁写死。
委派纪律里没有区分「按名加载技能(一次调用,无副作用)」与「顺着工具实现翻宿主源码(禁止)」。

**改法**:zh/en 注入段各加一条 lane:`skill` 是按名取指南文本的一次调用,允许且鼓励;
禁的是翻宿主实现;委派提示词禁写连坐令;收到 `skill-nudge` 宿主提醒先按名加载或写明不加载的理由。
契约测试钉住条款(删即红)。

### dsh-task-dispatcher 0.9.0 — 工具探测假阴性:子 agent 用 globalThis.tools 判「无 skill 工具」(#216)

**问题(实测)**:session-e46310c1 派出的 delegate_role 审查子 agent 在 run_code 里用 `globalThis.tools` 探测工具,
得到 `typeof send_message === 'undefined'`,据此在审查报告里断言「本会话无 skill 工具可加载 react-patterns」,
全程没有尝试加载任何 skill。但 PTC 运行时的工具注册表是 run_code 的**作用域内绑定 `tools`**,不挂 globalThis——
同款运行时实测 `typeof tools.skill === 'function'` 而 `globalThis.tools === undefined`。假阴性,结论整个错误。

**改法**:dsh-task-dispatcher 注入段(zh/en 同构)新增「工具探测」纪律:探测用作用域内 `tools` 对象,
`globalThis.tools` 恒为 undefined,不得作为「工具不存在」的证据;结论必须来自对作用域内 `tools` 的一次实测。
契约测试钉住条款(删即红)。

### dsh-task-dispatcher 0.8.0 — 补回两条被误删的规则:禁止 `--no-verify` / dev-server 端口与 PID(#214)

**问题(自查发现)**:#211 把提示词搬进插件后,我按「只删重复」瘦身了 `~/.dsh/AGENTS.md`,
结果把两条**只存在于全局、任何插件都没覆盖**的规则一起删掉了:

- 禁止 `git push --no-verify`,禁止跳过任何 git hook
- 启动 dev-server 前先确认端口未被占用;长驻进程须后台化并落盘 PID

逐条 grep 实测:dispatcher 注入文本、仓库 AGENTS.md、deep-ptc 纪律段三者都没有这两条。
这正是 #211 要消灭的缺陷类型(规则只活在全局 → 换台机器就没了),只是这次是自己制造的。

**改法**:两条搬进注入段(zh/en 同构),并加进 `test/owned-clauses.test.mjs` 契约(删即红)。
全局文件保持精简,只留本机路径/约定/宿主运维。

### dsh-task-dispatcher 0.6.0 — role_search 的两个中文同义词是死的,示例角色清一色 reviewer(#210)

**问题(实测)**:#207 把 `role_search` + `delegate_role` 提为**唯一**换角色通路,于是它点名的每个概念都必须真能命中。
实测 18 个 SYNONYM 键,`迁移` 与 `工程` **零命中**:根因是 `migration`/`engineering` 只出现在 description,
而 #196 的设计是映射词只匹配 role id(防 `架构`→architect 把 13 个 reviewer 全拉进来)。
注入文本还点名「迁移」这个领域,等于教模型去查一个必然空手的概念。

**同时**:8 个示例角色里 6 个是 reviewer/architect、0 个实现类角色 —— 与「主动并积极地创建子 agent 干活」的诉求相反,
读起来像「派人来评审」而不是「派人来做」。根 `README.md` 也仍在教「按任务内容选 `agent_preset`」,与包内 README 矛盾。

**改法**:

- `迁移` → `data-engineer` + `database`;`工程` → `platform-engineer` + `api-platform`(全部实测命中,且不过宽)。
- 示例角色重排为 3 实现(frontend-developer / api-platform-engineer / tdd-guide)+ 3 评审 + 2 规划。
- 新增 `test/synonyms-live.test.mjs` 五条契约:每个键至少命中 1 个角色 / 每个键不得命中超过名册 1/3 /
  文本点名的领域词必须真有角色 / 示例必须覆盖 实现+评审+规划 三类 / 根 README 不得出现 `agent_preset`。
- 测试名册改为**运行时名册**(ECC 133 + profile 5);此前只读 bundle,导致合法 id `planner` 被判为不存在。

### dsh-task-dispatcher 0.7.0 — 提示词由插件自带:质量红线/检索纪律/效率细则从全局 AGENTS.md 搬进注入段(#211)

**问题(用户指出)**:「所有提示词注入都应包含在插件内,而不是全局 agents.md,否则插件装到别的设备就完全失效。」

核实后确实如此,而且比措辞错误更严重:`~/.dsh/AGENTS.md` 的「工作方式:速度与质量优先」整段与
本包注入的段落是**同一份内容的两份拷贝**(三问、分档、硬触发、反逃生口均重复),而**检索纪律、
质量红线、效率细则三项只存在于全局文件**——换台机器装上插件,这三项一条都不会有。

两份拷贝已经漂移:全局那份还写着「按任务内容选 `agent_preset`」「`/plan`」「`refactor-clean`」,
而插件那份已按 #207 全部改对。

**改法**:把缺失条款补进 `renderDelegationText` 的 zh/en 同构字典——

- **质量红线**:子任务自包含(目标/输入/验收)、汇总核对冲突重复遗漏、无法验证标「未验证」、委派失败兜底补做。
- **检索纪律**:零命中 ≠ 不存在(符号链接不下钻)、出处双源交叉、易失证据先落盘。
- **效率细则**:先读后写、独立调用并发发出、长输出按需展开。

新增 `test/owned-clauses.test.mjs` 三条契约:每条应自带条款必须出现在注入文本(删即红)、
en 渲染同样齐全、注入文本**不得引用** `AGENTS.md` 或 `~/.dsh` 这类机器本地路径。

新增 `docs/prompt-injection-inventory.md`:新设备安装后应得到的注入清单,含可复制的自检命令;
并列出全局文件里哪些段现在可以删(需用户确认,不在本 PR 自动做)。

### dsh-task-dispatcher 0.5.0 — 删掉 agent_preset 这条空壳通路,注入文本只教 delegate_role(#207)

**问题(两条路实测对比)**:注入文本里的 ROUTING 表教模型「按子任务内容选择 `agent_preset`」,
而本仓库 #194 的 README/spec 早已写明 preset 是**完整插件组合**、不是人格标签。本会话各真派一个子 agent:

| 通道 | 工具数 | read/write/edit/grep/glob | 角色人格 |
|---|---|---|---|
| `subagent({})`(继承) | 56 | 有 | 无 |
| `subagent({agent_preset:'code-reviewer'})` | 28 | **全无** | **无** |
| `delegate_role({role:'code-reviewer'})` | 齐全 | 有 | **有** |

即:插件自己推荐的那条路派出去的是空壳,另一条路才是好的。模型按文本走坏路 → 用户看到「委派功能没生效」。

**改法**:ROUTING 表换成 ROLE 表,8 个示例 id 全部取自 `ecc-agent-presets` 真实名册;文案明确「用 `role_search` 找 id、用 `delegate_role` 派出」,
并写明「不要指望用 `subagent` 换角色」。新增 `test/role-routing.test.mjs` 四条契约:注入文本不得出现 `agent_preset`、必须点名两个工具、
示例 id 必须在真实名册里、示例必须少于全量(说明它不是白名单)且给出枚举全部角色的方法。

### dsh-deep-ptc-mode 1.15.0 — 移除 `allowedAgentPresets`,让坏路不可达(#207)

**问题**:白名单唯一作用就是让 `dsh-tool-subagent` 把 `agent_preset` 参数 spread 进 schema(`presets.choices` 有值才出现)。
参数还在 = 空壳路还在,只是「不推荐」,挡不住模型选它。

**改法**:删 `DELEGATION_PRESET_WHITELIST` 常量与 derive 期的打点,spawn 侧 `tool-subagent` 行原样继承官方声明;
`scripts/check.mjs` 同步删掉「必须带白名单」的断言,改为「该行与官方逐字相同」。
`test/delegation-whitelist.test.mjs` 反向锁定:model.mjs 不得再出现 `allowedAgentPresets` / 白名单常量、derive 输出行必须与快照逐字相等、
`report.wrapped` 不得再声称做过白名单打点。`upstream`/`execution` 两条测试的 `wrapped` 期望同步收窄。

### dsh-deep-ptc-mode 1.14.0 — 让 agent 看得见 skill,把「该不该加载」交回 agent(#206)

首版发布。当版行为:**误把「宿主装了该包」当作「loader 真的可调」**(静态源码扫描),
即 1.14.1 修正的那个缺陷。保留此条是为了让 tag `dsh-deep-ptc-mode@1.14.0` 有对应记录;
细节见下一条。

### dsh-deep-ptc-mode 1.14.2 — 中文兜底接到 deep-ptc 实际走的通道(轴1 P1-2 修正)

**轴1 的 P1-2 是致命的**:中文意图兜底只加在 `skill_get` 的 `listing()` 里,
而 deep-ptc 组合下 `skill_get` 被 `when: !hasOfficialLoader` 隐藏 —— 本 issue 的
全部证据都发生在这个组合里,**兜底表一次也不会执行**。实测
`deep_ptc_tools({action:'skills', query:'跑测试'})` → `{total:0}`。

修法:`skills` 动作在**零词法命中**时,动态加载 `dsh-skill-surface/intent-map` 并给出候选。
- **可选依赖**:包不在就跳过,词法结果照旧(与这一层的 fail-open 姿态一致)。
- **必须从 profile 解析**:裸 specifier 会失败(deep-ptc 不依赖 skill-surface,
  ESM 从本模块位置解析),改用 `createRequire(ctx.baseUrl)`。
- **候选必须存在于本次 catalog**:复用 `entries` 校验,陈旧行点不出未安装的技能。
- 为此给 `dsh-skill-surface` 加了 `./intent-map` 子路径导出。

同时修 P2-5:发现行从 353 字符压到 **194**(spec 承诺「几十字量级」,原测试阈值 400 太松),
并新增断言**最终 section 文本**而不只是 helper 返回值。

### dsh-deep-ptc-mode 1.14.1 — 让 agent 看得见 skill,把「该不该加载」交回 agent(#206)

> 本包改动:新增 `skillDiscoveryLine(loader)` 与策略接线。

**双轴 review 轴2 的 P1 修正(1.14.1)**:初版写「只有 loader 真的注册了才注入」,**这句是假的**。
当时判的是 `directory.namesOf()`,而它是**静态源码扫描**——实测
`toolDirectory(() => undefined, {base}).namesOf('@deepseek-ai/dsh-tool-skill')` 在
`getLoader()` 返回 `undefined`(什么都没挂)时照样返回 `['skill']`。
即:官方 skill 行被禁用、真实加载器是 `skill_get` 的组合里,提示仍会写 `tools.skill`。
改为**每轮读运行时注册表**(`ctx.tools.definitions`),loader 不在则整行不出现;
`skill_get` 那一支因 `skillProvider` 只可能来自官方行而不可达,一并去掉。
测试也换了:初版喂 stub `namesOf`,断言的是 stub 输出而非注册状态(测试名 `really registered` 不自证);
现在喂真实 registry,反向验证(退回静态扫描)实测变红 1 条。
顺带修掉一个我自己的 bug:`failOpen` 返回的是**包装函数**,初版直接当值用,探针永远读不到真实数据。

实测(2026-11-14,418 个会话)推翻了 #201 的一个隐含假设:**「agent 不爱加载 skill」是错的**。
在本会话(deep-ptc 组合)实测 `await tools.skill({name:'security-review'})` 成功返回 12,610 字正文,
但生成式 SDK 段只列了 `tool_search`/`tool_describe`;`tool_search({query:'skill'})` 返回空;
目录里还挂着本会话并不存在的 `skill_get`。**工具是活的,发现链是断的。**

同时实测:目录越长加载率越低(≤20 条 7%,>200 条 2%);跨语言检索不可用
(中文 query 走 `deep_ptc_tools(action=skills)`,跑测试/鉴权/数据库迁移等 7 个常见请求**全部 0 命中**;
自研 BM25 同样失败,「部署到生产环境」甚至命中 `openclaw-persona-forge`)。

因此本轮**不实现任何自动挑选算法**,只做两件事:

1. **dsh-deep-ptc-mode 1.14.0**:新增 `skillDiscoveryLine(loader)`,在工具协作策略里点名 agent
   **实际可调**的加载器,并要求它**自问**当前任务是否属于专项工作。**只有 loader 真的注册了才注入**
   ——点名一个调不到的工具正是 #206 测到的故障。该行是一条判断指令,不是技能正文(测试锁死 <400 字且无 markdown 标题)。
2. **dsh-skill-surface 0.4.0**:新增 `lib/intent-map.mjs` 中文意图兜底表。仅在 `skill_get` 的
   query **零词法命中**时提供候选,**每个候选必须存在于当前 catalog**,陈旧行不会点名未安装的技能。
   它是兜底,不是搜索引擎;判断权仍在 agent。

反向验证(每条实测变红):去掉 loader 存在性判断 / 把发现行改成注入正文 / 不校验 catalog /
去掉候选上限 / 去掉非字符串守卫 —— 均按预期变红。

**未验证**:本机唯一的 node 是 `/usr/bin/node` v18.19.1(仓库 `engines` 要求 ≥22)。
用 `node --test test/*.test.mjs test-governor/*.test.mjs test/gitbash.test.mjs test/test-t4ptc.mjs`
在 `packages/dsh-deep-ptc-mode` 下实测 **# fail 6**(失败文件:delegation-whitelist / execution /
reachability / test-t4ptc / tool-compatibility / upstream,均为含 `import ... with { type: 'json' }`
的模块),根 `test/*.test.mjs` 另有 `scripts-test-globs.test.mjs` 因缺 `fs.globSync` 失败。
这些失败在 main 基线上同样存在(已用 `git stash` 对照),与本改动无关。
**审查者曾报告 PATH 上有 node v24.15.0 且 192/192 全绿,本机复现不了**:`which node` 与
`/usr/bin/node` 都是 18.19.1,未安装 nvm 或其他版本。该结论**未验证**。

生效需用户手动重启 DSH。

### dsh-skill-surface 0.4.0 — 中文意图兜底映射(#206)

首版发布。当版 `frontend` 意图为平铺列表(未做栈区分),即 0.4.1 修掉的那个缺陷。
保留此条是为了让 tag `dsh-skill-surface@0.4.0` 有对应记录;细节见下一条。

### dsh-skill-surface 0.4.2 — 注入歧义消解 + 子路径导出(轴1 P1-4)

**P1-4 成立**:兜底表把裸 `注入` 当强词,而 `domains.mjs` 早已用 `exclude` 消歧。
实测同一 query 两表相反:`ctx.inject 的注入顺序` → intent-map 给 security 技能,
domains 给空。已把 domains 的 per-word 排除表搬过来(只静音 `注入` 这个词,
同句其他信号照常计分),并补 3 条测试锁死两个方向。

新增 `./intent-map` 子路径导出,供 deep-ptc 可选加载(见 1.14.2)。

### dsh-skill-surface 0.4.1 — 中文意图兜底映射(#206)

`skill_get` 的 query 走词法匹配,而技能描述是英文、用户提问是中文:实测 272 条 catalog 上,
跑测试 / 单元测试 / 样式 / 鉴权 / 数据库迁移 / 部署 / 代码安全审查 **全部 0 命中**。
新增 `lib/intent-map.mjs`(8 个意图、约 70 个中文词 → 技能名),**仅在零词法命中时**提供候选。

- **每个候选必须存在于当前 catalog**:陈旧行不会点名未安装的技能(测试:表里写 `python-testing`,
  catalog 没有 → 不返回)。
- **候选上限 5**:这是提示,不是阅读清单。
- **它是兜底,不是搜索引擎,也不自动注入正文**:判断权仍在 agent——这是与 #201「不做自动注入」一致的结论。

反向验证:不校验 catalog / 去掉上限 / 去掉非字符串守卫 —— 均实测变红。
第一版的上限与空文本测试**抓不住问题**(去掉上限仍 6/6 绿),已改为让 catalog 覆盖全部表内技能、
并断言候选数恰好等于上限。

**自查发现的缺陷(提交前修掉)**:第一版 `frontend` 意图把 4 个技能写成一个平铺列表,
于是「用 vue 写个组件」会**先推 `react-patterns`** —— 与 `domains.mjs` 早已用 `stacks` 解决的
问题同型(给 Vue 任务推 React 技能正是让人忽略提示的噪声)。改为栈感知:
react/jsx/tsx/next → react 族,vue/nuxt → vue 族,其余 → generic。新增 3 条测试,
反向验证(去掉栈区分)实测变红 2 条。

### dsh-skill-surface 0.3.1 — 卡片标题如实反映行为 + 无 agent 时不再抛 WeakMap(#203 / #204)

两条都出自 #201 / PR #202 的 review 发现。**注**:该轮 P2 只写在 PR #202 的 review 记录里,
`docs/specs/issue-201-skill-loader-single-hit.md` 对 `presentCall`/标题/`WeakMap` 零提及(grep 计数 0),
所以此处不写「记入 spec」——那不可核对。两条的独立凭证是 issue #203 与 #204 本身。

1. **#203 卡片标题**:`skill_get({query})` 单命中时实际返回的是**技能正文**(#201 引入),
   但 `presentCall` 的标题无条件写 `List skills`,`rawInput` 也不带 query ——
   会话记录里显示"列技能"、模型收到的却是正文,排查时被误导。改为与 `execute` 分支对齐的三态:
   `{name}` → `Load skill <name>`;非空白 `query` → `Search skills: <query>`;无/空白 query → `List skills`。
   **不采纳**「区分单命中 → `Load skill <name>`」:presentCall 是纯同步 pending 态呈现器
   (`dsh-tools/lib/types/schema.d.ts:227-232`),拿不到 catalog,`execute` 的单命中判定要异步 snapshot
   才能得出,那既破坏纯函数契约又引入时序问题。
2. **#204 WeakMap 抛错**:`bodyFor()` 无条件 `injectedSkills(agent).add(...)`,而 `injectedSkills`
   以 agent 为 `WeakMap` 键,无 agent 时抛 `Invalid value used as weak map key`。
   `{name}` 路径**改动前就抛**(既有问题),`{query}` 单命中是 #201 引入的**回归**。
   改为 `if (agent !== undefined)` 守卫:记账的唯一消费者是按 agent 抑制重复 nudge,
   无 agent 时没有那个会话可记账,跳过即语义正确(伪造共享占位键会跨会话串味)。
   可达性低(`hasOfficialLoader` 在无 agent 时返回 `true`,工具不注册到那种 scope)。
   **轴1 review 补**:初版只修了一半 —— `lookupFor()` 仍无条件调 `workingDirectory.ensure`,
   而宿主实现第一行就读 `agent.session`(`dsh-working-directory/lib/index.js:91-93`),无 agent 时在
   到达 `bodyFor()` 之前就抛 `reading 'session'`。初版测试绿是因为 stub 把 `ensure` 写成
   `() => '/work'`,掩盖了真实形状(与 #201 那次「stub 保留 content 导致空正文漏测」同类)。
   现按官方写法守卫 `ensure` 调用本身(`dsh-tool-skill/lib/index.js:869`),并把 stub 改成宿主真实形状。
3. **标题长度/换行**:宿主要求 title 是短的单行 header(`dsh-tools/lib/types/presentation.d.ts:49-52`),
   复用本包既有的 `clampLine`(上限 120)并折叠换行;`rawInput` 保留 query **原文**(不 trim,detail 视图不该改写用户输入)。
   **轴2 补**:上限与换行折叠最初只加在 query 分支,而 `name` 也是模型提供的文本——实测
   `{name:'x'.repeat(300)}` 产出 311 字符 title、`{name:'a\nFAKE LOG LINE'}` 的 title 含换行(可伪造日志行)。
   现统一施加到三个分支(`rawInput` 仍保留原文),并补 203-3a/203-3b 覆盖。

反向验证:标题改回固定 `List skills` → 203-1 红;去掉守卫 → 204-1/204-2 红;
query 分支去掉空白判断 → 203-2 红;让 query 压过 name → **只有 203-4** 红(`{name}` 单独传入时没有 query,不受影响)。均实测。

### dsh-skill-surface 0.3.0 — query 单命中直接返回正文(#201)

**需求**:三轴对抗审查确认的三个现存缺陷(不是新功能)。

**做法**:
1. `skill_get({query})` 过滤**恰好命中一个**技能时,直接返回该技能正文,不再回只含一行的索引。
   走与 `name` 完全相同的路径(`isModelInvocable` 校验、`injectedSkills` 记账、`capped()` 大小上限),
   两条路径共用 `bodyFor()`,避免行为漂移。命中 0 条 / ≥2 条 / 无 `query` 仍然是索引。
   依据:实测 3 个会话调 `skill_get({query})` 拿到索引后就停手,正文从未进入上下文。
2. 修正 `userText` 的失真注释:原文称子会话任务是 `form:"relay"` 中转消息,
   实测 407 个会话里子会话首步任务消息是 `source.kind="user"`、无 `form`;relay 仍保留为兼容分支。
3. `lib/domains.mjs` 的 `注入` 从 security 的 `strong` 降为 `keywords`,并新增 `exclude` 短语表
   (`ctx.inject` / `提示注入` / `点名注入` 等)。依据:49 个含"注入"的历史委派里只有 2 个是安全语义;
   `efcad7d8` 因"点名注入"被误判为安全域。`SQL 注入`/`命令注入` 等攻击短语保留为强信号。

**双轴 review 后修正(两处我自己引入的缺陷)**:

1. **P0 空正文**:第一版把 `snapshot()` 的行直接交给 `bodyFor()`,而 `dsh-skill` 的 `toSummary()`
   **丢掉 `content`**(`lib/index.js:491-499`),真实宿主上单命中返回的是空正文,还会把该技能
   记为"已加载"从而抑制后续 `skills:` 注入。改为 `skills.get()` 重新取全文,并**再次校验**
   `isModelInvocable`(快照与重取之间策略可能变化)。测试 stub 同步改成宿主真实形状(剥掉 content),
   否则这条路径永远测不出来——这正是它第一版漏过全部 72 条测试的原因。
2. **exclude 整句丢弃**:第一版命中排除短语就 `continue` 整句,导致
   `修复提示注入漏洞,顺便加固鉴权`、`鉴权 与 点名注入`、`做一次安全审计:依赖注入、命令注入都要查`
   等**真实安全任务全部漏判**——比原问题更严重。改为**词级消歧**:排除短语只静音它针对的那一个词,
   同句其他信号照常计分。另补 `sql注入`/`xss注入` 无空格写法为强信号(中文更常见)。

**反向验证**:11 个变异体全部实测变红,包括 P0 回归(把重取改回渲染摘要行)、删掉加载记账、
空 query 走正文路径、重取时跳过 modelInvocable、`注入` 加回 strong、删掉词级静音、
静音过宽、去掉无空格攻击短语、绕过大小上限。第一轮曾有两个变异体存活
(`注入` 加回 strong / 删掉 exclude),原因是两机制互相掩盖,补隔离测试后才生效。

**测试**:包内 60 → 77 条。

**不做**:"委派时自动推断并注入技能正文"。三轴审查结论:目标人群为空
(256 个委派里 251 个是只读任务,98 次 domain 命中里 90 次落在只读审查员)、
对照基线 26.5% 中 16/19 来自已移除的 `dev-flow` 技能(剔除后 2/49 vs 8/256,差距消失)。

### dev-flow 0.8.0 — Git 面板从左侧栏移到右侧栏(#197)

**需求**:面板原本是左侧栏入口 + 占满主区的整页(`sidebar.panellist` + `main`),用户要求移到右侧栏。

**做法**:改挂右侧栏 tab 类型,走宿主的两段式契约——`ctx.sidebarRightTabs.register` 声明类型(kind `git-status`,id `dev-flow/git-status`,priority `builtin`),再在 `sidebar.right.pane.tab` / `.title` 两个 keyed 座位注册正文与标题。**key 必须是类型的 `id` 而不是 `kind`**:用 kind 当 key 不报错、只是永远不显示,与 #161 的 patch 行静默失效同型,因此新测试把这条身份关系钉死。guide 入口卡 order 40,排在文件(10)/终端(20)/浏览器(30)之后。

**布局**:右侧栏最窄 300px,八列横向并排(每列 240px)等于全部藏进横向滚动条。任务板改为纵向堆叠,一个节点一行,只有一条竖直滚动轴;页面 padding 与标题字号按栏宽收小。

**删除**:`retainedSessionId`(从会话列表反查「主视图保留的是哪个会话」)——`sessionId` 现在由宿主的 session 作用域直接注入;`back` 文案与「返回对话」按钮(收起右侧栏本身就是返回)。`dsh.client.inject` 从 layout/sidebar/locale 收敛为 sidebar-right/locale。

**修掉一个渲染期崩溃**(既有缺陷,`git blame` 指向 2026-11-03 的 `dsh-git-status` 时代,`main` 上同样可复现):
面板有 6 处把消息参数塞进 `t(key, a, b)` 的第二实参。宿主的 `translate()` 对函数型词条会执行
`template.replace(...)`,于是 `TypeError: template.replace is not a function` —— renderer 的错误边界兜住后,
整个标签页退化成空壳。正是本 PR 想消灭的「看起来是空的」。同文件里正确的一段式写法(`t(key)(a, b)`)
一直存在,已统一。**新测试桩改为逐字复刻宿主 `translate()`**,不再同时兼容两种调用形状——
原桩把宿主不接受的形状认证成了绿。六个调用点各有反向验证(改回旧写法 → 1~4 红)。

**测试**:`packages/dev-flow` 235 条全绿(新增 12 条)。`test/client-right-sidebar.test.mjs` 的反向验证(实测 `fail` 口径,每条都变红后恢复):

- 正文座位 key 从类型 `id` 改回 `kind` → **17 红**(`client-board` 的座位查找连带整文件失败)
- 左侧栏入口写回 → 1 红
- 板面改回横向滚动 → 1 红(首版只断言「树里有某个 column 容器」,加一个诱饵容器即 0 红;已改为锚定 `data-board` 容器本身)
- 类型 `id` 退化成 `kind` → 1 红;guide order 40 → 35 → 1 红(README 写死的两个字面量现在都有守护)
- 注册移出 `ctx.effect` → 1 红(否则卸载后 tab 类型与座位泄漏)
- `dsh.client.inject` 多挂/漏挂/写回旧数组 → 各 1 红(改为集合相等,与 `dsh-inventory` 同强度)
- `ctx.layout` 依赖重新出现 → **7 红**(删掉四个夹具里 7 处 `layout` 死桩后;此前只有 1 个文件抓到)

三个既有夹具(`client-board` / `client-render` / `e2e-board`)从找 `main` 改为找右侧栏座位,并让 `effect` 桩真正执行回调并登记 disposer(否则新注册路径根本到不了 `register`)。

### dev-flow 0.7.1 — Git 面板查不到 GitHub 数据(gh 缺 `--repo`)+ 已合并窗口过小(#199)

**问题**(实测):右侧栏任务板把早已合并的 issue 显示成「开发中」,并给卡片标「状态过期」。本机 `~/.gitconfig` 有 `url.https://ghfast.top/https://github.com/.insteadOf https://github.com/`,于是:

```
$ git remote -v
origin  https://ghfast.top/https://github.com/kurumi1ksllq/DSH-plugins.git
$ gh pr list --state open
none of the git remotes configured for this repository point to a known GitHub host.
```

`gh` 靠读工作区 remote 判断查哪个仓库,镜像改写后认不出主机便整条拒绝执行。`lib-git-status/gh.js` 的四个查询都没带 `--repo`,于是全部返回 `null`:`getSnapshot()` 实测 `issues: null`、`mergedPrs: null`、dev 列 **23 张**(全部来自本地残留的 `issue-*` 分支)、done 列 **0 张**。

而 `remotesOf()` 读的是 `git config --local`(**不受** `insteadOf` 改写),slug 一直解析正确——只是没被用来指定查询目标。次要缺陷:已合并 PR 只查最近 20 条,本仓库有 86 条。`gh pr list` 按 **createdAt** 倒序,所以漏掉的是「创建得早」的 PR——实测 20 的窗口恰好漏掉 `issue-154-*`(PR #155)与 `issue-158-*`(PR #159),dev 列残留的正是这两张。

**做法**:新增 `repoArgs(slug)`,四个查询全部带 `--repo <owner/repo>`;`snapshot.js` 把 `repoSlug` 的计算提前到 forge 查询之前并透传给 `checksOf`;合并窗口 20 → 导出常量 `MERGED_PR_LIMIT` = 200。

**测试**:新增 `test/gh-repo-arg.test.mjs`(现 13 条)——假 `gh` 桩在缺 `--repo me/repo` 时复现真 gh 的那句报错并 `exit 4`,`--version`/`auth status` 无条件成功(宿主事实,不是仓库查询)。反向验证按「只回退修复、保留导出」做:定向破坏端口解析→1 红、`forgeRemoteOf` 忽略 upstream→2 红、去掉 slug 形状闸→1 红、`prChecks` 丢 slug→1 红、合并列表在 JS 里截断回 20→1 红、snapshot 回退 origin-only→1 红。(对 main 原样跑会 import 失败,因为新导出不存在,那不是有效的反向验证口径。)另加一条 README 文档契约,删掉 `--repo` 说明段落即红。

**实测(本仓库,修复前后各跑一次)**:`issues` `null` → 2 条、`mergedPrs` `null` → 86 条、dev 列 23 → 1(真实的在做任务)、done 列 0 → 22。dev 列的绝对值取决于本地还留着多少 `issue-*` 分支,关键是修复后只剩真正在做的那张。

**review 后补三处**(轴 A 报 3 条 P1,均复现属实):① `https://github.com:443/me/repo` 被解析成 `443/me/repo`——原本只坏一条深链,slug 开始指名查询目标后会变成「查一个不存在的仓库」,比不传更糟;② 门禁接受任意 remote 而 slug 只读 origin,origin 非 GitHub 时门禁放行却拿不到 slug;③ 强制 origin 会覆盖 gh 自己的选择(实测 gh 2.62.0 优先 `upstream`,fork clone 的 PR 在上游)。已抽出唯一出口 `forgeRemoteOf`(门禁与 slug 同源)、按 `upstream → origin → 任意可解析` 排序、并给 `repoArgs` 加「只放行恰好 `owner/repo`」的闸。新增 6 条测试覆盖这三条路径,逐条反向验证(定向破坏实现后各自变红)。
**看到新数据需要两步**(轴 A 提醒,否则修复容易被误判无效):① 宿主进程重新加载 dev-flow 的新代码——旧进程里的旧 `gh.js` 不会因文件改动自动生效;② 打开面板后点一次工具栏「刷新」(走 `?refresh=1` → `force: true` 绕过 30s 缓存)。面板没有轮询,只重启前端会看到「刷新了还是老样子」。

> 教训:`gh` 的失败是**静默**的(返回 `null` 而非抛错),面板照常渲染,只是证据层空了。这类「降级得太平滑」的失败只能对着真实仓库看结果才发现,单元测试若喂手写快照永远抓不到——所以这次的测试桩特意复现的是**外部命令的失败模式**,而不是内部函数返回值。

### dsh-task-dispatcher 0.4.2 — role_search 支持中文检索(中英同义词表 + 词边界匹配)(#196)

**问题**(实测):`role_search("安全")` 返回 `No role matched`。线上 133 个 ECC preset 的 id 与 description **绝大多数为英文**(实测 `安全` 命中 0 次;仅 3 行描述含中文,且无安全类),中文操作者按纪律文本「不确定角色 id 就先 `role_search`」发中文查询会直接落空。

**做法**:一张中英同义词表(数据)+ **词边界匹配**(算法)。第二项是 review 逼出来的——初版用子串匹配,实测 `ci` 命中 83/133 行(其中 **81 行来自 "speciali**ci**zing"**)、`doc` 5 行里 1 行真、`build` 命中人类学家("builds culturally coherent societies")。子串匹配让表变成**错误答案**的来源,比零命中更危险。

- 覆盖 18 个中文概念,每个目标词实测在真实名册中以词边界出现。
- **映射词只匹配角色 id**,用户手打的词才匹配描述——描述里每个 `-reviewer` 都提到 "performance",只按描述匹配会把 12 个 reviewer 拉进「性能」(实测 17 → 1)。
- 收窄泛词:代码 41→3、工程 26→4、构建 21→10、审查 27→23。
- `部署` 补 `devops`/`sre`/`infra`:原先 3 条里没有一条是部署专家,名册里的 `devops-automator` 与 `sre-site-reliability-engineer` 全漏。
- **英文行为锁进 fixture**:从 main 取 22 条英文 query 的真实结果做基线。词边界改造后其中 4 条变化,逐条核对**全是伪命中消失**(api 不再匹配 fastapi、go 不再匹配 django、rust 不再匹配 strategist、test 不再匹配 latest)。

**测试**:77 条全绿(新增 14 条)。反向验证(`fail` 口径,基线 0):① 清空同义词表 → 3;② 映射到不存在的词 → 1;③ 展开时丢掉原始词 → 1;④ 破坏 CJK 判定 → 1;⑤ 加纯 ASCII 键 → 1;⑥ 后端映射到 frontend/react → 1;⑦ 部署砍掉 devops/sre → 1;⑧ 恢复子串匹配 → 1;⑨ 让映射词也匹配描述 → 1;⑩ 英文结果截断到 5 条 → 3(基线 fixture 生效)。

> 三轮 review 的教训,逐条都变成了测试:① 只断言「表里有东西」不锁语义(初版 后端→frontend 是 0 红);② `some` 应为 `every`(死词 `backend` 因此过关);③ 英文零回归写成 `f(q) === f(q)` 是同义反复(把英文结果截断到 5 条仍全绿)。

**边界**:不做分词、模糊音、繁简转换。否定前缀未特殊处理——`不安全` 仍会展开出 security(已记录,后续可加)。133 个 preset 一行未动。

### dsh-task-dispatcher 0.4.1 — 委派触发条件改成可数硬条件(#195)

**问题**(实测):用户问「现在会按任务自动拆解并派发吗」,答案是**不会自动,只是建议**。证据(改动前渲染文本实测计数):软措辞「应当」1 处、「宁可」1 处、「建议」**0** 处;「必须」「强制」各 **0** 处——整段没有一条强制条款。governor 实时配置是 `mode: "shadow"`(仅观测不拦截)。原触发条件「≥3 个同类独立单元」不可数、靠自我评估,且没堵住「我先看看再说」这个逃生口——仓库自己记过这种事故(issue #186:20 个文件的任务全程单线程,首次委派迟到 24.7 分钟)。

**做法**:只改文本,不动 governor 档位、不加拦截规则。

- **分档改成先数再决定**:命中任一可数条件就必须拆——要改 **≥3 个文件**;要动 **≥2 个包或模块**;要跑 **≥2 个互不依赖的验证**(两套测试、两个仓库的检查)。
- **新增「堵掉逃生口」**:「我先读一遍看看」「先摸清情况再动手」**不构成**跳过拆解的理由。**广度探索**可以分出去(摸清仓库结构、找候选实现、调研外部资料),但**即将修改或审查的文件必须亲自己读全**——只拿子 agent 摘要去改/审,就没有依据核对冲突、重复与遗漏。**例外只在未命中任何可数条件时成立**,命中任一条就一律按可数条件执行,不得援引例外。
- **新增「扇出不改变授权」**:子 agent 跑在同一文件系统上,破坏性操作(`rm -rf`、删数据、drop/truncate、force-push、重启宿主)**仍然**要先向用户说明并确认;「已经派出去了」不构成授权。
- zh/en 对称改写,两份字典 bullet 数保持一致。

**测试**:63 条全绿(新增 7 条)。反向验证逐条实测,统计口径统一为 `node --test` 的 `fail` 计数(基线 0):① 删 zh 可数阈值 → **1**;② 删 zh 逃生口 bullet → **3**;③ 删 en 阈值 → **1**;④ 删 en 逃生口 bullet → **2**;⑤ 单独删「读也要分出去」→ **1**;⑥ 单独删「唯一例外」→ **1**;⑦ 把「必须拆」弱化成「可以考虑拆」→ **1**;⑧ 极性反转(「→ 拆」改「→ 不拆」)→ **1**;⑨ en 极性反转(「3 or more」改「at most 3」)→ **1**;⑩ 纯措辞改名(语义不变)→ **0**(不应误报,符合预期)。

> 统计口径教训:初版用 `grep -c ✖` 把每条失败用例计了两次(明细行 + 汇总行),得出虚高的 3/23;review 用 `fail` 计数复现出真实值。今后本仓反向验证统一用 `grep -E "^ℹ fail"`。

> 测试强度教训:只断言「数字出现」在极性反转时仍绿(「→ 拆」改「→ 不拆」0 红)。现每条阈值都与方向同句绑定,并显式禁止反向措辞。

**边界(如实说明)**:这仍是**提示层**的硬化,不是系统强制。模型读了可以不听;真正拦截需要把 `stall-governor` 从 `shadow` 调到拦截档并新增规则(那是独立改动,且 governor 默认 shadow 的原因是「并存顺序未在双引擎核实实测」)。本次不做。

### dsh-task-dispatcher 0.4.0 — 按角色委派子 agent:role_search + delegate_role(#194)

**问题**(源码 + 实测):用户希望 `ecc-agent-presets` 的 133 个角色成为**子 agent**,由主 agent 按需拆分任务。但 preset 是「一个 agent 的完整插件组合」,不是人格标签。DSH `0.2.2-rc.1` 实测:挂 `agent_preset: planner` 的子 agent 只有 **27** 个工具且 `read/write/edit/glob/grep` 全无、`subagent` 也没有;继承父组合的子 agent 是 **57** 个、样样齐。根因是 `dsh-web-app` 把 `tool-fs`/`tool-fs-search`/`tool-skill`/`tool-goal`/`tool-subagent` 等全部 `disabled: true` 交给 preset 自带,而 133 个 ECC preset 每个只声明一行 `@deepseek-ai/dsh-persona`(实测 133/133)。于是「委派给 preset X」拿到的是只有 bash 的空壳。

**做法**:新增两个宿主平面工具,不碰 preset、不碰下拉、不改 DSH 运行时。

- `role_search({query?, limit?})`:按关键词在已注册 preset 里找角色(id + 一句话职责),排除 5 个内置完整组合。
- `delegate_role({role, prompt, description?, cwd?})`:**不传 `agentPreset`** → `composeFrom` 让子 agent 继承父组合(保住全部工具),角色 persona 原文作为开场消息注入。
- persona **不复制**:运行时用 `ctx.agentPresets.readDocument(role)` 读注册表里的官方定义,本仓库零重复存储。**读回时用与写入相同的 schema**(`JSON_SCHEMA` + `!!js` 标签):用 `DEFAULT_SCHEMA` 会把单行 `2026-11-12` 解析成 Date 对象,导致存在 persona 却报「declares no persona text」。
- provider 优先 `spawn`,缺失时取第一个不继承父上下文的。
- **深度闸显式转发**:宿主的深度闸是拿 `request.maxDepth` 做比较,**不传等于不限**(`child-agent.js:31-40` 的 `if (maxDepth !== undefined && …)`),而读配置的 `resolveMaxDepth()` 只有官方 `subagent` 工具调用。所以这里显式取 `subagents.resolveMaxDepth()` 填进 request——否则宿主平面上的这两个工具会让子 agent 无界递归。
- 纪律文本新增一条「角色化委派」lane(zh/en 对称),说清它与 `subagent` 的唯一区别:子 agent 收到角色简报,工具一样齐全。

**为什么人格走首条消息**:`0.2.2-rc.1` 的 `SubagentStartRequest` 没有 `persona` 入参;durable descriptor 虽然带 `persona`,但那只在**冷恢复**时回灌(`manager.js:1233`),新派发不读它。随任务文本进入是版本无关、不依赖内部符号的做法。社区插件 `dsh-agent-teams` 0.1.29 走另一条路(覆盖 `deployment:persona-prefix` 槽位,需 `registerContinuableSetup`;该符号在本机 0.2.2-rc.1 运行时里搜不到,**未验证**)。

**测试**:56 条全绿(新增 43 条)。反向验证逐条实测,基线 0 红:① 往 `buildDelegationRequest` 注入 `agentPreset` → **5** 条红;② 删掉 roleBriefing 的「工具齐全」承诺 → **3** 条红;③ 删掉 zh 角色 lane → **2** 条红;④ 不转发 `maxDepth` → **3** 条红;⑤ 把 persona loader 换回 `DEFAULT_SCHEMA` → **1** 条红。

**真实名册测试**:`test/real-roster.test.mjs` 直接读 `packages/ecc-agent-presets/cordis.patch.yml` 的 133 行,而不是自造 roster。起因是初版用自造的**中文** description 让 `role_search('安全')` 变绿,而线上 133 行 description 全是英文、该查询实际零命中——测试绿但验收项不成立。现测的是现实:英文关键词命中、中文查询零命中(作为已记录边界,工具的空答案会提示改用英文)、文档里点名的角色 id 真实存在。

**边界**:不修改 133 行 preset、不修改 UI(注册表无 hidden 字段,`list()` 全量返回,「注册但对下拉隐藏」不可行——用户已接受下拉显示);`DELEGATION_PRESET_WHITELIST` 与 `ROUTING` 不动。新增依赖 `js-yaml@4.3.2`(与 `ecc-agent-presets` 同版本)与 `peerDependencies: @deepseek-ai/dsh-tools`(宿主运行时包,照 `dsh-credential-vault` 先例)。**已知副作用**:两个工具注册在宿主平面,`dsh-tools` 的 `view()` 会把 global 层工具继承给所有 scope,因此一个组合层面禁用了 `subagent` 的子 agent 仍看得见 `delegate_role`(源码推断,未在活会话实测)。

### 仓库级工具（无版本号）— 版本门规则3 改成 diff-based + inventory 测试 scratch 清理(#145)

仓库级工具与测试，不属于任何 bundle，无版本号变更。

- **规则3 此前在正常 PR 流程里 100% 放行**（实测）：`scripts/check-bundle-versions.mjs` 的实现是两层前置条件——当前版本没打 tag 时只 push 一条 note、永不失败；打了 tag 才查 `git status --porcelain`。所以「已提交的代码改动 + 没升版」exit 0，「未提交的改动」才被拦。注释里的 "since its last tag" 在代码里没有对应物。
- **重写为相对上一个自洽 release tag 的 diff**：基线 = `git tag --merged HEAD --list '<name>@*' --sort=-v:refname` 里第一个**其提交的 manifest 确实声明该版本**的 tag；变更集 = `git diff --name-only <baseline>` + `git ls-files --others`（吞掉原来的 porcelain 检查）；含非测试文件且版本未变即失败。
- **错位 tag 不再当基线**：本仓有 3 个 tag 打在 manifest 仍声明上一版的提交上（`dsh-inventory@0.12.2`→0.12.1、两个 websearch），取「最新 tag」会算错基线、把漏升版判成通过。
- **纯测试改动免升版**（此前只是惯例，现在由机制保证）：`test/`/`tests/`/`__tests__/` 目录 + `*.test.mjs`/`*.spec.mjs`/`test-*.mjs`。`test-governor/` 不整目录豁免——它在 `files` 里会随包发布。文档改动仍要升版（#180 惯例）。
- **新增 `--root DIR`**（照 `verify-packages.mjs` 的先例）：没有它规则3 只能靠 import 私有函数来测，违反仓库「禁测私有函数」的硬规则。
- **测试 scratch 清理**：`dsh-inventory` 的 **17 个测试文件**补 `scratchRegistry` + `after()`（`host-route.test.mjs` 的 17 处 `mkdtempSync` 也在内——它原有内联 `rmSync` 但覆盖不到失败路径）。实测本机全量跑一次残留从 **249 个目录降到 0**，517 测全绿。
- 另修：`plugin-update.test.mjs` 的 `scratchRegistry` 块最初被插到多行 `import {` 中间导致语法错，已移到 import 块之后；`host-route.test.mjs` 的 `mkdtempSync` 有嵌套括号，首版正则漏包 1 处，已改用括号配平。

> 边界：规则3 收紧**不会**让历史提交因它变红——实测 `9efbf72` 上规则3 失败 0 条（基线退到 0.12.1 时 `isHigherVersion(0.12.2, 0.12.1)` 为真，条件不成立）。但历史提交仍会因**规则4**（CHANGELOG 条目缺失）变红，那是既有状态、与本 PR 无关。

### dsh-task-dispatcher 0.3.0 — 委派纪律补上四条实测缺陷(#185-#188)

四条 issue 来自同一次会话复盘(`session-9dcf2a20`),共享同一段 `COPY`,合并一个 PR 处理。

- **`workflow` 不再是无条件死条款(#185)**：deep-ptc preset 把 `workflow-ptc` 与 `tool-workflow` 都设为 `disabled: true`(继承上游 ptc preset),而该会话的 SDK 里确实没有 `workflow` 工具——原文却写着「≥3 个同类独立单元 → `workflow` 扇出」。现改为条件式：有则用 pipeline/parallel,没有则用 N 个自包含的 `subagent` 并行发出,效果等价。
- **三问绑到载体(#186)**：事故会话里 `todo_write` **可用却 0 次调用**,而原文本的三问是纯抽象要求。现改为「开工第一件事:用 `todo_write` 写进首个任务列表」,并带降级(无该工具时写进首条回复)——否则就复制了 #185 的病。停手线同时补上可数信号「同类文件改到第 3 个」,与原有「>8 次调用」取或。
- **两条结果通道分开(#187)**：原文本对「派出子代理之后该怎么办」只字未提,而 `wait_agent` 的 noProgress 文案全部在讲 Team member。事故里模型据此判定「子代理已死」,在 subagent 正跑时又 `spawn_teammate` 两个做同样的 review,白跑 226 秒。现补：已派出的 `subagent` 不出现在 `list_agents`/`wait_agent` 里,结果以 inbox 通知自动到达;同一份工作不要同时用两档。
- **等待与轮询纪律(#188)**：事故里等待期 13 步 / 243 秒零产出,`gh pr checks 184` 同参数重复 12 次,39 个多工具 root call 里仅 1 个用 `Promise.all`。现补：轮询优先后台 job + `job_output`；必须前台轮询时**沿用 ⑧ 的 2 次重试上限、间隔不超过 5 秒**——初版曾写「3 次 / 10s 起翻倍」，与同 prompt 里 discipline8 的「最多 2 次」冲突，且 10s 会被暂停守卫直接拒绝（`MAX_PAUSE_SECONDS = 5`）；独立只读调用用 `Promise.all` 并行。

**边界(不假装闭环)**:`wait_agent` / `spawn_teammate` / `subagent` 的工具描述与 `spawn_teammate` 的 `agent_preset` 支持都在 DSH 运行时包内,不在任何 git 仓库,本仓库改不到。已逐条写成 `docs/specs/issue-187-upstream-request.md`。

测试 5 条新断言,**每条都绑定到具体 bullet**(先切出含关键词的那一条再匹配)——对整段做松散正则会命中相邻 bullet 的同款措辞,删条款仍绿。反向验证逐条实测:删 `todo_write` 降级语 / 删去重句 / 删 inbox 句 / 删 `Promise.all` 句,各自变红。

### dsh-inventory 0.12.5 — MCP 行与技能行的开关不再被卡片裁掉(#178)

- **两处行容器补 `flexWrap: 'wrap'`**：`client/95-panel.js` 的 MCP 行与技能行结构相同、都缺换行。行内徽标与开关全是 `flexShrink: 0`，固定宽度之和在窄列里必然超出；超出的部分既不换行也不产生横向滚动，直接落进 `S.card` 的 `overflow: hidden`，于是行尾开关被静默裁掉——既看不见也点不到。
- issue 只点名 MCP 行，但技能行是**同一个结构、同一个缺失的不变量**（行容器同样是 `display: flex` 且无换行，子元素同样 `flexShrink: 0`），只修一处会漏一半。
- 测试：新增一条遍历渲染树里所有 `role="switch"` 的节点、断言其直接父容器 `flexWrap === 'wrap'` 的用例。反向验证逐处可查：只删 MCP 行的 `flexWrap` → 只有 MCP 那个开关报错；只删技能行的 → 只有技能那个报错。
- 已知限制（写进 spec 边界）：`flexWrap` 保证「可换行」因此不会被卡片横向裁掉，但不保证单个超宽徽标也不溢出；开关**不保证留在首行、也不保证在最右**——它后面还有 spinner / vault / 隐藏按钮，`marginLeft: auto` 只能把它推到所在那一行的右侧。长行里开关落到第二行是常规结果，不是极端情况。
- 未动：`S.card` 的 `overflow: hidden`（圆角裁切与动画依托）、`S.row`、`S.page` 与 rail 宽度。

### dsh-inventory 0.12.4 — 会话实证在 deep-ptc 会话里不再恒为空(#177)

- **路径 bug（更致命的那条）**：`index.js` 拼 `join(dshHome(), '.dsh', 'sessions')`，而 `dshHome()` 本身已返回 `.dsh` 目录，于是实际读的是 `$DSH_HOME/.dsh/sessions`（不存在）。所有会话实证读取都返回空——补了事件源也看不出效果。改为 `join(dshHome(), 'sessions')`。
- **事件源**：采集器只认 `tool/call`，而 deep-ptc 会话里外层 `tool/call` 只有 `run_code`，真正的 `skill` 加载落在 `tool/ptc-dispatch`（`arguments` 已是对象）。现两类事件都收。
- **注释纠错**：原注释写「`tool/ptc-dispatch` 被有意忽略——外层 `tool/call` 已经点名它们」，与事实相反。
- 测试：新增 4 条（dispatch 产生证据 / 两类事件源对称 / 畸形 dispatch 不炸 / **端到端从 `$DSH_HOME/sessions` 读到会话边**）。最后一条是唯一能抓住路径 bug 的用例——把路径改回去时只有它变红，把事件门改回去时四条全红，两条根因分别被锁住。
- **`skill_get` 也算加载**：仓库早已在 `dsh-skill-surface/lib/handoff.mjs` 定义 `LOADER_TOOLS = {skill, skill_get}`。原先只认 `skill`，等于让用了 fallback 加载器的会话继续恒为空。
- **失败的加载不开窗**：照 handoff 先例在 dispatch 上过滤 `isError === true`——一次没成功的加载没往上下文里放任何东西，把它后面 8 次调用记成该技能的工具链是假证据。
- **补同步解码缓存**：修复前路径不存在、这段代码代价恒为 0；修复后它真的开始读 12 个会话文件(12.4 MB)，同步解码实测 892 ms，而面板刷新与 sync/preview、sync/publish 都会强制重建。加 `(path, mtime, size)` 缓存后冷 1232 ms → 热 205 ms。热路径那 ~200 ms 与会话无关(空 DSH_HOME 实测 182 ms)，是扫包扫技能的固有成本。
- 测试隔离补全：端到端用例原先只隔离 3 个 `DSH_*`，但 `apply()` 还读 `DSH_PROFILE_DIR` / `DSH_BUNDLED_SKILL_DIR` / `DSH_PLUGIN_REPO`，实测会把真实 profile 编进快照；现 6 个全部指向临时目录。断言也从「对序列化 JSON 做子串匹配」改为「解析后断言 `evidence.sources` 与 `count`」。

### dsh-deep-ptc-mode 1.13.3 — 把从未执行过的 test-t4ptc 接进门禁(#182)

- `test/test-t4ptc.mjs` 有 10 条 `node:test` 用例，但从未出现在本包的 `scripts.test` 里——任何一次改动都能在它不跑的情况下全绿。
- 由 #182 新增的覆盖率守卫抓出（它断言每个 `test/` 下的 `.mjs` 都被本包某条 glob 命中）。现已接进脚本，测试数 177 → 187。
- 无实现代码变更。

### dsh-websearch-failover 0.5.2 — scripts.test 真正覆盖全部离线套件(#182)

- **门禁不再空转**：旧脚本只跑 host / 集成 / 互斥三个套件，末尾那句 `node --test test/*.test.mjs` 匹配 0 个文件却 exit 0。现改为 `node --test test/mock-failover.mjs test/test-*.mjs`，真正覆盖 10 个文件 29 个测试。
- **不把辅助模块算成测试**：`test/probe-bundle.mjs` 是零断言的共享模块(被 host 与集成套件 import)，用 `test/*.mjs` 会让它变成一条假通过的测试；新脚本按 `test-*.mjs` 精确取真测试。
- **测试不再写真实 HOME**：`test-t4web.mjs` 两处 `apply()` 未传 `logPath`，缺省会落到 `$DSH_HOME/websearch-failover/plugin.log`。门禁一旦覆盖它就会污染运行者的 HOME，现改为写测试自己的临时目录。
- **临时目录不再堆积**：`mock-failover` / `test-runtime` / `test-host-plugin` / `test-integration` 各补一个 `process.on(exit)` 清理钩子。
- **新增防复发守卫**：`test/scripts-test-globs.test.mjs` 断言每个包 `scripts.test` 里的 `node --test` glob 至少匹配 1 个文件，且根 `package.json` 的每个 `pnpm --filter <name>` 都能对上真实包名。根 `test:websearch` 曾写成已改名的 `websearch-dsh-plugin`，`pnpm` 输出 "No projects matched" 仍 exit 0。
- **glob 覆盖两种命名**：`test-*.mjs` 只是本包的历史命名，全仓其余 7 个包都用 `*.test.mjs`。脚本改为 `test/mock-failover.mjs test/*.test.mjs test/test-*.mjs`，否则按惯例新建的测试会静默漏检。实测加一个 `cache.test.mjs`，测试数 29 → 30。
- **顺带修出第三个漏跑**：守卫的覆盖率断言抓出 `dsh-deep-ptc-mode/test/test-t4ptc.mjs`（10 条用例）从未被执行，已补进该包脚本（177 → 187）。
- 反向验证：把 `lib/core.mjs` 的冷却判断改坏后，旧脚本四个命令全部 exit 0(全绿)，新脚本 exit 1 / 1 条红。同类还有 order 归一化、client 模块 id、过期冷却清理三处。

### dev-flow 0.7.0 — 任务板「需要你出手」收敛为意图 + 合并两类(#157)

- **NEEDS_USER_KINDS 只剩两项**:`intake-confirm`、`merge-gate`。删除 `no-ci`、`ci-red-escalated`、`review-pending-decision` 三个条目——它们自 #154 起由 agent 自决,留在这里只会训练用户忽略这条横幅。CI 三态、CI 自修轮次、review 状态仍显示在卡片证据行上。
- 连带清理:`client.js` 三个不再出现的 `need_*` 文案(zh/en 各一份)、`task-board.js` 已无消费者的 `CI_MAX_ROUNDS` 导出。
- 测试:`task-board`/`t4-df`/`client-board` 改为断言「词表封闭为两项」,并保留「状态仍可见」的卡片断言。

### dsh-inventory 0.12.3 — README 对齐现状(#180)

- 提示词注入的来源改为本包 `prompt-inject` host 半区(原 `@local/dsh-prompt-inject`,0.10.0 并入);安装段改成 monorepo `link:` + `dsh.profile.bundles` 接线;去掉写死的测试用例数。无代码变更。

### dsh-deep-ptc-mode 1.13.2 — README 回到当前版本线(#180)

- 版本头与安装片段从 1.7.3 更新到 1.13.2;新增 1.8–1.13 的变更摘要(中英);`TEST_REPORT.md` 标注为 1.7.3 时期的历史快照。无代码变更。

### dsh-websearch-failover 0.5.1 — README 对齐 0.4.0 布局 + 清理死脚本(#180)

- 安装段改指 monorepo `link:`;删除 0.4.0 已退役的 `plugin/`、`scripts/build-plugin.mjs`、`scripts/install.mjs`、`test-install` 等描述;测试清单按实际执行方式更新;`HANDOVER.md` / `doublecheck-report.md` 标为历史快照。
- `package.json` 删除 6 个指向已删除文件的死脚本(`test:install`、`build`、`build:check`、`plugin:dry`、`plugin:install`、`plugin:uninstall`)。除此之外无代码变更。

### dsh-credential-vault 0.6.1 — README 安装/测试段对齐(#180)

- 安装段改成 monorepo `link:` + `dsh.profile.bundles` 接线;去掉写死的测试数;补 0.6.0 的凭据级 TTL 说明。无代码变更。

### dsh-inventory 0.12.2 — 控件可辨识度与加载态布局(#179)

- **控件看得出是控件**：在原有 12% 浅底之上补 1px 细描边、文字改用主文字色，悬停加深描边与底色、按下微缩；分组标题升级为主文字色且保持无框，靠左侧箭头表示可展开。此前两者字号、颜色、无描边全部同款，用户分不出"能点的"和"只是标题的"。
- **`.inv-btn` 补悬停/按下反馈**：返回、刷新、分组标题这类图标/文字按钮此前只有焦点态，鼠标划过毫无变化。其中分组标题原先内联写了 `background: transparent`，会压掉样式表里的悬停底色 —— 本次把底色交给 CSS，悬停才真正画得出来。
- **加载态与错误态改用同一套两栏外壳**：以前只有数据到位后才出现左侧导航栏与滚动容器，打开面板会先竖排再跳成两栏。现在 nav + 导航栏 + `inv-scroll` 在第一帧就位，骨架/错误条落在将来出内容的位置；数据未到时导航栏不显示计数（测试双向守住：加载无计数、就绪有计数）。
- 测试：新增两条契约——「加载/错误与就绪外壳同构（导航栏标签逐一相等、滚动容器与骨架在位、错误态保留可点重试）」与「控件带描边+底色、标题用主文字色、`.inv-btn` 有 hover、切换件与折叠头结构互斥」。

### dsh-inventory 0.12.1 — 工具管理页 UI 细节打磨(#170)

- **修复「交互反馈从未生效」**:控件底色/文字色/位移原先写在内联样式里,优先级高于样式表,导致 `STYLES` 里三条 `:hover`/`:active` 规则(开关按压、隐藏按钮悬停、导航悬停)一秒都没执行过。现按 `inv-chip` / `inv-chip-on` / `inv-primary` / `inv-link` / `inv-ctrl` / `inv-hide` 类基态承载外观,内联只留尺寸与排版;开关滑块位移改用自定义属性 `--inv-x`,按压缩放 `scale(0.94)` 才能叠加。
- **焦点可见性(WCAG 2.2 SC 2.4.11)**:焦点环不再给所有元素强塞 `border-radius: 10px`(会把胶囊开关、导航项的环画错形状);卡内行改为内嵌 `outline-offset: -3px`,不再被 `overflow: hidden` 裁掉半圈;提示词编辑器补焦点态与 placeholder 颜色。
- **排版**:标题 `text-wrap: balance`、说明与行副标题 `text-wrap: pretty`;徽标数字补 `tabular-nums`;次级文字去掉叠在弱色上的 `opacity: 0.75`(对比度 ≈3.0:1 → ≈4.8:1);面板根补字体平滑。
- **控件质感**:骨架屏改 shimmer(reduced-motion 下静态);开关轨道内描边、滑块阴影收敛;开关与图标按钮用伪元素扩命中区;搜索框聚焦抬升 + caret/placeholder 着色;滚动条细化与 `::selection`;卡片改分层 label 色阴影;警示条同色系描边与着色图标;圆角收敛为 10/8/999 三级;「已隐藏技能」只弱化文字不弱化开关。
- **测试**:新增 `test/ui-detail.test.mjs`(6 条公开行为契约:焦点覆盖、焦点环形状、状态属性归 CSS、reduced-motion 覆盖、禁 `transition: all`、排版契约),删规则即红;渲染桩抽到 `test/support/react-runtime.mjs` 共用。
- **边界**:布局、栏目、文案、宿主 API 均未改;MCP 行徽标溢出裁掉行尾开关属断行问题,留后续 issue。

### dsh-skill-surface 0.2.1 — 领域触发两处缺陷(#175)

- **认出 PTC 加载**：deep-ptc 里模型调 `skill` 走 `tool/ptc-dispatch`（`arguments` 已是对象），而「已加载」判定只认 `tool/call` —— 导致该 preset 下加载过的技能下一轮仍被点名。现在两类事件都认。
- **回声抑制**：子 agent 回报会引用那句提示，父会话原先会把它当新输入再触发一次。含 nudge 标记的文本不再触发。
- 两条都有反向验证用例：删掉 dispatch 分支 → F1 红；删掉回声守卫 → F2 红。

### dsh-skill-surface 0.2.0 — 领域触发：开工时点名相关技能(#172)

- **背景**：一次真实会话里用户要求「优化页面的 ui 细节」，目录中有 `make-interfaces-feel-better`，但全程 29 次工具调用、0 次 `skill`。诊断结论是「觉得没必要查」，不是「看不到 / 找不到」。
- 新增 `lib/domains.mjs`：7 个领域的**策展短名单** + 中英关键词，不做检索排序（宽松匹配对同一句话命中 123 条，噪音只会让提示被无视）。
- `agent/pre-step` 注入一行（代码内 clamp 到 120 字符）：同领域**一个强信号或两个弱信号**才触发；每轮最多一次；**本会话**已加载过该领域技能则不发。
- 「已加载」同时认两条路径：本包注入的 `skill-invocation` 消息，以及模型自己调 `skill`/`skill_get` 留下的 tool call——只认前者会让 nudge 反复点名刚读过的技能。增量扫描，不重放整段历史。
- 委派子会话收到的 relay 消息也算任务陈述（否则最需要提示的那批 agent 听不到）。多领域命中时跳过已加载的领域、继续看下一个，不再整条吞掉。
- 短名单里的名字必须在当前目录里真实存在且 `modelInvocable`，否则丢弃；全丢则整条不发。**一次最多点名 3 个**；前端领域按 react/vue 分栈，不会让 React 项目去看 `vue-patterns`。
- 对两种加载器都生效：有官方 `skill` 指向 `skill`，只有本包 `skill_get` 的指向 `skill_get`。
- 新增 `test/domain-trigger.test.mjs`（7 条）：含「回放用户原话必须命中」与「20 条普通消息误触发 ≤2」的噪音预算。

### dsh-deep-ptc-mode 1.13.1 — 缺依赖时按前置跳过(#167/#168)

- 新增 `test/support/prerequisites.mjs`：ESM 优先、CJS 兜底探测可选前置，skip 时给出可操作理由。
- 新增 `test/prerequisites.test.mjs`：探针双向自检——能解析的必须报「有」，解析不到必须报「缺」。恒返回理由的探针会静默跳过所有套件而门禁仍绿，这两条断言就是防它。
- `settings-ui` / `tool-controls-ui`：缺 `react`、`react-test-renderer` 时以一条 skip 呈现，而不是加载期崩溃。
- `upstream`：17 条里 15 条需要 YAML 解析器，缺 `js-yaml` 时跳过；另外 2 条（peer 声明检查、指向性验证）照常运行。
- `execution`：3 条 composition 用例读仓库内 fixture，前置收窄为 `js-yaml`，不依赖「已安装宿主声明」（那是 peer，CI 不装）。
- 根 `test/verify-clean.test.mjs`：只把 `node_modules` 那一条断言改成条件（附 diagnostic），泄漏检查照常运行。
- 效果：无依赖 worktree 里 deep-ptc 177 测 / 153 过 / 0 红 / 24 跳过；依赖齐备时 177/177 全过、零跳过；仓库契约两种环境都是 87/87。

### dsh-skill-surface 0.1.1 — 不再挂第二个 tool-skill(#160)

- **修复 #159 上线事故**：宿主平面重复挂载官方 `tool-skill` 会让被遮蔽的实例发布"空目录替换消息"，把 standard/ptc 会话的 270 条技能目录清空。本版删除该行，并加回归断言禁止再次出现。
- **只补发现**：保留官方 `dsh-skill-filesystem` 于 global 层，改用独立 `providerName: skill-surface-filesystem` 消除跨层同名歧义。
- **加载通路改为自持**：新增 `skill_get`（不带参数列目录、带名字取正文）与一段 `systemPrompt.context` 提示；两者都硬判 `ctx.tools.get('skill', agent)`，已有官方 loader 的 agent 完全不受影响。
- **保留**：`skills: a, b` 派活握手与既有注入预算/去重行为不变。

### dev-flow 0.6.1 — bundle patch 写成「修改」形态,两行插件从未挂载(#161)

- **根因**:`cordis.patch.yml` 用裸 `- id: dev-flow`(patch 层语义=修改已存在的行),而这两行是新增行;宿主 `applyEntryPatches` 报 `entry "dev-flow" not found` 后 `continue`,于是插件从未运行:#154 的常驻契约与 `git-status` 面板因此静默失效。(技能目录里搜不到 dev-flow 是另一条独立死因——当时的死链;0.6.0 起已无 skill 注册路径,不在本 issue 解释范围。)
- **修复**:改为 `- insert:` 形态(与其余 7 个 bundle 一致)。
- **回归守卫**:`test/patch-form.test.mjs`(形状,任何环境都跑)+ `test/patch-mounts.test.mjs`(宿主真实 `applyEntryPatches`,含裸行负例、insert 不去重用例)。改回裸行 → 本机 3 条红;无宿主树的环境为 2 条(语义用例 skip 并打 diagnostic)。
- 新增跨 bundle 守卫:`scripts/verify-packages.mjs` 对任何 bundle patch 里「裸 `- id:` 且无任何覆盖键」的行报错(patch 层会把它当修改,新行静默消失);带 `allow-bare-row` 豁免。
- 行 id 与包名不变;契约/lint/FLOW.md 内容未改。

### dsh-deep-ptc-mode 1.13.0 — 更名接线:镜像契约测试路径与注释指向 dsh-task-dispatcher(#153)

- 随 dsh-auto-delegation → dsh-task-dispatcher 更名,delegation-whitelist 测试与 model.mjs 注释里的跨包路径同步;无行为变化。

### dsh-skill-surface 0.1.0 — 官方 skill 目录与加载器补挂到宿主平面

- 新 bundle:把官方 skill 目录与加载器补挂到宿主平面(无 skill 能力的 preset 也能用);委派时支持 `skills: a,b` 点名注入。

### dev-flow 0.6.0 — 规则常驻注入:不再当技能,流程只留两次交互(#154)

- **常驻契约**:`index.js` 改为向 `systemPrompt.context` 注册 `dev-flow:flow-contract`(order 21050,紧随执行纪律 20000 与委派纪律 21000,`required: true`),不再调用 `ctx.skills.register`。实测改动前会话技能目录 270 个、dev-flow 不在其中(原因未定;`~/.dsh/skills/dev-flow` 是死链)。无论原因是目录过滤还是行未激活,「先调用 skill」都没有机制保证。
- **面板文案同步**:`need_*` 六处改为不要求用户裁决(CI 红=已停止重推、review=agent 正在逐条裁决),`boardSkillHint` 更名 `boardFlowHint`,并新增 `test/assembly.test.mjs` 用宿主真实 `SystemPrompt` 验证组装里确实有这段契约。
- **两次交互**:停点从 3 个砍到 2 个——意图确认(大白话,`ask_user_question`)与合并确认。分级、裁剪、无 CI(自动补 workflow)、CI 红(自修≤2 轮后不合并)、review 裁决、spec 变更全部改为 agent 自决并留证,不再让用户拍板。
- **单一真源**:`SKILL.md` 改名 `FLOW.md`(语义不再是 skill),契约文本只给绝对路径;详细规程(TDD、双轴 review 模板、状态文件、分支保护)仍在包内按需读。
- **lint 双契约**:`lintFlowDoc`(章节 + 禁用措辞「用户点头 / 必须用户明示 / 双保险」)+ `lintContract`(常驻硬句 + 70 行上限);顺带修掉章节重复检测漏 `g` 标志的潜在漏检。

### ecc-agent-presets 0.1.0 — 收纳 133 个 ECC agent preset,默认不进 UI 名册(#151)

- 新 bundle:`cordis.patch.yml` 单个 `- insert:` 块原样迁入主 profile patch 的 133 个非常用 `preset-*` 行(YAML round-trip);不装/停用即从 4 个 UI 显示面消失,启用即整体回归。白名单 5 件套(planner/architect/code-reviewer/security-reviewer/build-error-resolver)保留在主 profile。

### dsh-deep-ptc-mode 1.12.0 — 委派白名单:derive 确定性给 spawn 侧 tool-subagent 打 allowedAgentPresets(#151)

- `DELEGATION_PRESET_WHITELIST`(lib/model.mjs,单一源):deriveDeepPtc 对 spawn 侧 delegation 行确定性附加 `allowedAgentPresets`(planner/architect/code-reviewer/security-reviewer/build-error-resolver),暴露 `subagent` 工具的 `agent_preset` 参数;check 门与 report 同步识别该扩展,官方快照保持原样。

### dsh-task-dispatcher 0.2.0 — 由 dsh-auto-delegation 更名(#153)

- **更名**:`dsh-auto-delegation` 0.1.0(已于 #152 发布并打 tag)更名为 `dsh-task-dispatcher`——"任务调度器"直指行为(AI 拆解任务、按内容路由);行 id `auto-delegation` → `task-dispatcher`,部署侧 remove→install。注入段名(`dsh:auto-delegation-discipline`)、文本、order、路由表、白名单零变化;历史条目见 `dsh-auto-delegation 0.1.0`(下)。tag 纪律:旧 tag `dsh-auto-delegation@0.1.0` 保留不改写,本包 merge 后打 `dsh-task-dispatcher@0.2.0`。

### dsh-auto-delegation 0.1.0 — 委派纪律 + 子 agent 路由表 runtime-context 注入(#151)

- (历史,已更名 dsh-task-dispatcher)新 bundle:向会话所有成员(主 agent 与每个 teammate,经 composeFrom 继承组合同时生效)注入**一个** `systemPrompt.context`(`dsh:auto-delegation-discipline`),内含两节:①委派纪律(开工三问 + 分档表 + 队友向下委派授权);②声明式路由表(可委派 preset id → 职责),模型按子任务内容选 `agent_preset`。
- 路由表 preset id 与 `dsh-deep-ptc-mode` lib/model.mjs 的 `DELEGATION_PRESET_WHITELIST`(derive 期打点)preset id 双向镜像(契约测试守护);locale 暂为固定 zh(操作者工作语言,en 字典预留)。

### dsh-deep-ptc-mode 1.11.2 — 纪律文案单源化:zh 派生自 COPY 字典 + 谱系落盘(#144,PR #146)

- **纪律文案单源化**:execDisciplineText 的 zh 分支改由 governor-copy.mjs 的 COPY 双语字典拼装,EXEC_DISCIPLINE_TEXT 保留为 zh 基准常量;zh/en 同构(⓪–⑨ 条目一一对应)由 test/discipline-copy.test.mjs 契约守护。
- **谱系落盘**:仓库 AGENTS.md 增「纪律文本谱系」段(真源/注入机制 order=20000/上游 dsh-cot-anchor v0.4.2 仅存调研史/引入与演化提交链);全局 ~/.dsh/AGENTS.md 增检索纪律三条。

### dev-flow 0.5.0 — 停点交互改造:确认一律经 ask_user_question 在 DSH 内发起(#144,PR #146)

- **停点1/2/3 提问通道**:停点确认从「正文写一段等回复」改为 ask_user_question 卡片(可选项、推荐项前置标 Recommended);仅需求歧义等不适合选项化的情形退回正文。
- **merge 闸判定**:提问卡片明确点选「merge 本 PR」等同说出 merge 口令;点选暂缓/返工或跳过均不构成授权(#146 审查修正)。

### dsh-deep-ptc-mode 1.11.1 — #132 review 收尾:en 接线护栏/softStop 中文总结约定(#139)

- **en 接线源码护栏**:copy.test 钉死 governor-apply 15 处 settings.copyLocale 实参(删任一即红)。
- **en.softStopTail** 补「用中文总结」约定(en 与 zh 语义对齐)。

### dsh-deep-ptc-mode 1.11.0 — governor locale 化:设置双字典/模型文案抽字典/copyLocale(#132,T4.ptc)

- **设置 schema 文案 {zh,en} 双字典**:SETTINGS_SCHEMA(41 个带 key 条目,含新 copyLocale)与 GOVERNOR_SETTINGS_SCHEMA(14 个带 key 条目)的 label/hint/group/options 全双语;客户端 pick() 按 navigator.language 选侧,默认 zh 与历史逐字一致。
- **注入模型文案抽字典**:新 lib/governor-copy.mjs(COPY,54 个文案位点 zh/en);render*/deny reason/soft-stop 收尾/外部软切引导/命令执行纪律块中文文案全部经 copy(locale) 取用,locale 参数默认 zh(默认行为零变化);检测器词表严禁翻义,未进字典。
- **新设置键 copyLocale**(zh/en,白名单回退):切换注入提示语言;select 枚举键不再被数值 clamp 吞掉(review 发现的真 bug)。
- **客户端 UI 壳文案双字典**:失速治理页签/能力横幅三态/高级折叠/保存与错误文案进 SHELL 字典。
- **zh/en 键集一致契约测试**(copy.test.mjs 7 用例;反向验证:删任一 en 键/schema en 值即红)。

### dsh-deep-ptc-mode 1.10.0 — git-bash 环境/auto 感知/notifyChannels 废弃/locale 基建/事件驱动刷新/设置原子写(#126,T4.ptc)

- **environment 枚举补 git-bash**(win32):ENVIRONMENTS/availableEnvironments/environmentText/UI 白名单与文案三处一致;复用 bash kind + lib-gitbash spawnSpec 改写。
- **auto 感知 tool 行**:pickToolKind 按官方 preset 实际存在的 shell 工具行选择 kind(powershell 环境缺 tool-pwsh 时回退 bash 行并如实记入 replacedShellRows),不再硬编码。
- **execution-environment 段接管 git-bash 说明**:environmentText 增 git-bash 描述(禁止再包一层 bash -c、禁止回退 WSL stub)。
- **notifyChannels 废弃**:设置项保留(label/hint 标注),拦截提醒实际总是经事件流;board/webhook/IM 从未实现。
- **5s 轮询事件驱动化**:loader/volatile-update 为主通道,兜底轮询 5s→30s(DSH_DEEP_PTC_POLL_MS 可调,下限 5s)。
- **governor 设置原子写对齐**:tmp+rename+0600(与 vault/audit 同口径);顺带修复 DSH_STALL_GOVERNOR_SETTINGS_PATH 覆盖时 mkdir 到了默认目录导致写失败的旧 bug;删 governor-core 死导入 writeFileSync。

### dev-flow 0.4.0 — review 裁决上墙/死键清理/触发词收窄/面板 skill 互指(#125,T4.df)

- **review pending-decision 上墙**:双轴 review 已出报告待裁决的 issue 进入"需要你出手"条(NEEDS_USER_KINDS 增 review-pending-decision,zh/en 文案);此前只静默停在 review 列。
- **死 locale 键清理**:删除双字典零消费的 `stashes` 键(面板 stash 计数用数据字段,非文案)。
- **触发词收窄**:SKILL.md 增"触发词收窄"——纯只读查询/状态询问/会话级操作不进流程;口径=不产生仓库文件写入。
- **面板↔skill 互指**:SKILL.md 头部引 Git 面板;任务板尾部增 boardSkillHint(zh/en)指向 dev-flow skill。

### dsh-websearch-failover 0.5.0 — example 补齐/SearXNG 鉴权/ABORTED 计数/冷却清理/resetStats/ALL_FAILED 引导(#124,T4.web)

- **providers.example 补齐**:serper/brave/bocha/jina/searxng 五家可直接复制启用(searxng 含 basic-auth 变体示例);core 新增导出 ADAPTERS(种类清单的公共事实源)。
- **SearXNG 鉴权变体**:`auth.type` = `basic`(usernameEnv/passwordEnv)/`header`(自定义 header 名)/缺省 Bearer,三种并存。
- **ABORTED 计数**:中止归属到在途 provider,core 把 aborted attempt 附到重抛错误上,index 记入 runtime `stats[].aborts`(独立计数,不混入 failures)。
- **冷却过期清理**:search 入口先剪掉过期冷却条目并持久化,面板不再显示僵尸冷却行。
- **resetStats**:`POST /websearch-failover/api/stats/reset`,`{ id }` 清单个/`{}` 清全部;runtime 新增 resetStats 运行时函数,读改写当前 runtime。
- **ALL_FAILED 引导**:全失败错误文本附 agent 可执行动作(检查/启用面板提供方、等待配额冷却)。

### dsh-inventory 0.12.0 — gate 搜索上限/同步失败记忆/远端 TTL/真超时中断/copySkill 冲突检测(#123,T4.inv)

- **searchParentLimit**(gate 配置新增,默认 Infinity=走到根,行为不变):限制 .dsh/mcp.json 向上搜索的父目录步数;0 = 仅当前目录。
- **serverName 唯一性守卫**:planMount 对 suffix 合并后的最终 serverName 做整声明去重(防御性不变量)。
- **sync 失败记忆**:lastFetchError/lastFetchErrorAt 持久化进 plugin-sync.json(成功清除),publicState 面板可见。
- **远端 TTL**:syncStatus 增 options.ttlMs,缓存上次成功 payload(fromCache/cacheAgeMs),默认 0 = 永远重新拉取。
- **真超时中断**:sync-remote 五个 fetch 点全部改为 AbortController——超时不仅放弃等待,还中止在途请求(旧 race 留下挂起连接,每次面板渲染堆积一个)。
- **copySkill 冲突检测**:vault 已有与仓库版本不一致的 skill 时拒绝静默覆盖(overwrite:true 显式放行);完全一致视为重装。
- 顺带修复:syncApply 注入 now 为数字时 lastPullAt 被静默丢弃(JSON.stringify 丢函数值)。

### dsh-credential-vault 0.6.0 — 凭据 TTL/reveal 审计防裁剪/export 归因(#122,T4.vault)

- **凭据级 TTL**(M1):set/update/api 接受可选 `ttlSeconds`(正整数或 null 清除),use 的 grant 以其封顶并在返回值报 `ttlSeconds`;note 附过期后重新 use 指引。存量无 TTL 记录行为不变。
- **reveal 审计防裁剪**(M6):trimAudit 保留全部 reveal 行(审计豁免 hatch 的意义所在),其余行按最近预算回填,时间序保持。
- **export 审计归因**(D5):export 审计行补 `filename`/`bytes`(请求本身仍无认证,已知限制不变)。
- **hint 规则补全**:envVar 以 use 返回值字段为准(ASCII slug/折叠 hash 后缀派生规则)、grant 过期重新 use。

### dsh-inventory 0.11.0 — client 按五挂载缝拆分为源码模块(#117)

- **client/ 源码分片**:4909 行单文件浏览器半按既有五挂载缝拆为 12 个有序源码分片
  (header/styles/shared-ui/workspaces/misc-ui/sync/vault/websearch/prompt/panel/apply/tail),
  以 scripts/build-inventory-client.mjs 拼回单文件 client.js — 宿主 dsh.client 单入口契约不变。
- **防漂移契约测试**:test/client-build.test.mjs 钉住"产物与分片字节级一致",改分片不重建即红。
- 行为零变更:491 项 browser-half 测试全数通过;行 id、路由、locale NS、VAULT_BASE/WEBSEARCH_BASE 原样。

### dsh-deep-ptc-mode 1.9.0 — governor 拆分为模块化结构(#116)

- **lib/governor.js 拆分**:5007 行单文件(约 250 个顶层声明)按声明块等价整块搬移为六个模块:
  governor-peer(惰性 dsh-llm peer 导入)/governor-core(§0 共享设施 + §1 G1/G2 判据)/
  governor-anchor(§2 软切基础层:能力探测、结论分析、锚点事件)/governor-settings(设置 schema 与
  各检测器运行期可调阈值)/governor-softcut(软切检测器群)/governor-apply(§4 装配 + 外部软切服务)。
  声明体逐字未改(生成器断言「文件头 + 声明块拼合 === 原文件」字节级成立);import 语句与每模块
  头注释为唯二新增。依赖图无环:peer/core/settings ← anchor ← softcut ← apply ← governor.js(装配,
  保留原文件头注释与单行 export 导出面,exports["./governor"] 指向不变)。
- 惰性 peer 导入段(顶层 await)落在 governor-peer.mjs,装配经 import 链先求值,不再占用装配文件;
  new Function 型测试装载(test-governor/eval-module.mjs)改为递归展开装配入口的 governor 模块导入,
  拼接产物经 node --check 验证语法有效。
- files 白名单同步列出六个 governor 模块。

### dsh-websearch-failover 0.4.0 — 布局标准化平铺(#118)

- **plugin/ 子目录提升包根**:index.js/client.js/cordis.patch.yml/icon.svg/locale 直接在
  packages/dsh-websearch-failover/(全仓唯一异构布局退役)。构建副本链退役:
  build-plugin.mjs、check-artifacts.mjs、install.mjs 及根 scripts 的
  build:websearch/check:websearch 引用删除——lib/ 即源码本体,无"副本新鲜度"问题。
- 包名不对称显式迁移:根 package.json name websearch-dsh-plugin → dsh-websearch-failover。
- engines.dsh 补声明。/websearch-failover/api 契约与状态文件格式原样。

### dsh-deep-ptc-mode 1.8.0 — 吸收 stall-governor 与 git-bash-tool(#112)

- **包数 7→5**。patch 七行:deep-ptc-settings 主入口 + bash/pwsh 四条覆盖行 + 两行 insert
  (id `dsh-stall-governor`/`git-bash-tool` 原样,name 指 `./governor`/`./git-bash` 子路径)。
- 宿主互操作设施全保留(upstream 继承/base-snapshot/snapshotSha256 链/黄金键 baseline);
  新增 optional peer dsh-llm/dsh-agent-loop;engines.dsh 取严。
- **已知边界**:governor 设置页客户端装载路径待部署实机验证;纪律⑤口径与 notifyChannels 处置在 T4.ptc。

### dsh-inventory 0.10.0 — 吸收 prompt-inject(#111)

- **包数 8→7**:dsh-prompt-inject 并入 dsh-inventory。行 id `prompt-inject` 保留,
  name 指 `dsh-inventory/prompt-inject` 子路径导出;/prompt-inject/state 路由、
  section(name demo:prompt-inject / order 3500 / interpolate:false)、验证令牌、
  持久化三级回退、VERIFICATION.md 全部原样。
- **locale 单一事实源落地(H3)**:prompt-inject 的 `prompt-inject` NS 死字典与其
  client 半区(编辑器早已用 inventory NS)不迁移——零消费死配置随包删除。
- 捆入修复:空白文本服务端校验(trim)、.bak 一代、413 应答后立即排空请求流;
  ifUpdatedAt 乐观并发未做,移后续票(#111 评论区裁决)。

### dev-flow 0.3.0 — 吸收 dsh-git-status,包名改 dev-flow(原子迁移,#110)

- **包名 `dev-flow-skill` → `dev-flow`**(owner 授权的红线例外):三点锁步
  (package.json ⇔ index.js export ⇔ patch 行 name)+ client 模块 id 同步。
- **吸收任务板面板**:git-status host/client/lib/测试全部迁入,行 id `git-status`
  与路由/locale/slot 契约原样;patch 第二行 name 指子路径导出。
- `dsh.client` 声明与 icon 原样保留(面板仍出现在侧栏)。
- 捆入:flow-state 契约测试拆 doc/reader 两文件;SHIPPED/EXPECTED/loads 等仓库引用
  全量改名;CHANGELOG 头计数与各文档计数收口。

### dsh-git-bash-tool 0.1.1 — confined 分支改写 + 存在性探测回退 (#105)

- **confined(沙箱)分支的 bash 改写此前静默失效**:沙箱把真实 argv 包在第一个
  `--` 分隔符后,旧实现只看 argv[0]。现在按位处理第一个 `--` 后的裸 bash。
- **Git Bash 缺失降级**:挂载时探测二进制,缺失告警并走 PATH 前置回退;
  `gitBashPath` 可注入(测试跨平台确定性);默认路径形状有断言防转义回归。

### dsh-websearch-failover 0.3.1 — refresh 并发互斥 (#104)

- **refresh 的 read-modify-write 互斥化**:两个并发 POST /api/refresh 在 probeBalance 的
  await 上交错,后写覆盖先写的余额读数。lib/runtime.mjs 导出 createMutex
  (promise 链,失败不毒化队列),refresh RMW 段串行化;reorder/setEnabled 为
  同步 RMW,无需处理。测试接线进 test 脚本(原先 test-mutex.mjs 不在清单里,CI 没跑过)。

### dsh-credential-vault 0.5.4 — 并发守卫/审计原子性/rotate 恢复/授权清除 (#103)

- **rotate 崩溃恢复真实可达**:rotateKey 先把重封好的 vault 落为 vault.json.new 再换 key,
  两个 rename 邻接;加载探针发现解封失败且 .new 可验证时才采纳,其它解封失败一律拒绝
  (杜绝误覆盖)。乐观守卫(vaultFingerprint)覆盖全部六条写路径。
- **审计日志**:trimAudit 改 0600 temp+rename;appendAudit fchmod 失败回退 chmodSync,
  仍失败告警一次(不再静默保持 0644)。
- **会话授权即时清除**:agent/disposed → grants.clear(sessionId)。
- 勘误:六条变更路径全部同步,进程内交错不存在;守卫防共享 $DSH_HOME 的第二宿主进程。

### dsh-inventory 0.9.2 — gate 快速挂载竞态修复 (#102)

- **workspace MCP 挂载在默认配置下整体不可用的根因修复**:late-fiber 兜底的
  mounted.has() 检查先于 mounted.set 入微任务队列,窗口内完成的挂载全部被当场卸载。
  mounted 条目改为 agent/created 预登记,快/慢/迟到 fiber 一律追踪;
  新增 agent/disposed 监听(agent 消失才 dispose 其 fiber);
  重复派发不再重置已追踪 fibers(0.9.2 追加)。
- 测试:4 条新红线(窗口内挂载存活/迟到挂载存活追踪/disposed 即时清除/重复派发不丢)。

### @local/dsh-prompt-inject 0.2.1 — 测试状态路径隔离 (T0.3/#100)

- 三个契约测试(§exports the host services / §defaults apply / §config overrides)此前直接读宿主真实 `~/.dsh/prompt-inject/state.json`,宿主存过自定义文本就红。现在包 `withTempProfile` 隔离。零产品改动;隔离后 23/23 全绿,且与宿主状态无关。

### dsh-credential-vault 0.5.3 — 宿主引用声明化 (T0.1/#98)

- `peerDependencies` 补 `@deepseek-ai/dsh-tools`(lib/define-tool.js 的 lazy require 此前未声明,违反 0 侵入 B 项)。行为零变化。

### dsh-inventory 0.9.1 — 宿主引用声明化 + 删 app.asar 兜底 (T0.1/#98)

- `peerDependencies` 补 `@deepseek-ai/dsh-mcp-client`;**删除** gate.js 的 `process.resourcesPath/app.asar` 私有路径硬拼兜底(只删未加:剩余两条尝试为 `config.mcpClientEntry` 与裸 specifier,均为既有路径)。Desktop 上 MCP 视图依赖宿主 resolver 覆盖该导入;未在 Desktop 实机验证,若视图降级需恢复该兜底或补 config 默认值。
- 仓库级新增 `test/host-deps.test.mjs`:运行时代码里任何 `@deepseek-ai/*` 字面量引用必须已在 package.json 声明。

### dsh-deep-ptc-mode 1.7.4 — 宿主引用声明化 (T0.1/#98)

- 补 13 个**可选** peer(`peerDependenciesMeta.optional`,dsh-session/dsh-skill/dsh-tool-bash/dsh-tool-pwsh/dsh-bash-local/dsh-bash-sandbox/dsh-pwsh-local/dsh-pwsh-sandbox/dsh-tool-jobs/dsh-tool-ask-user/dsh-persona/dsh-tool-executor-ptc/dsh-tool-skill)。全部沿用宿主解析 + fail-open,行为零变化。

### dsh-stall-governor 0.1.1 — 宿主引用声明化 (T0.1/#98)

- 补 2 个**可选** peer(`peerDependenciesMeta.optional`:dsh-llm、dsh-agent-loop,此前仅依赖元包声明)。惰性导入均 try/catch fail-open,行为零变化。

### dsh-stall-governor 0.1.0 — 失速治理单包双引擎(#96)

- 合并上游 dsh-cot-anchor v0.4.2 与 dsh-step-governor v0.2.2 为单一 bundle:共享装配、设置、client、事件设施。
- 保留:软切五判定器 + overLongCoT 兜底(probeKernelHook 三态门控)、INVALID_ARGS/ToolArgsError 恢复指引注入、命令执行纪律段(order 20000)、extractConclusions 提取器;G1-A 三子判据 + G1-B 指纹 + G1-C 硬顶、G2-A/G2-B + 目标键归一化 + 终态豁免、软停优先策略、`agent/soft-cut-suppressed` 高置信升级闭环。
- 砍掉:LLM 提炼 / CoT 采集(harvest)/ 学习模式(~800 行 + 1 路由;注入主路径移除后非现役能力,#96 §6-3)。
- 新 id:包名/行 id/`plugin:dsh-stall-governor`/路由 `/plugins/stall-governor/settings`/存储 `storages/stall-governor.json`/settings.section order 997;`ctx.provide("stallGovernor")` 合并两上游服务。
- G1 默认 shadow:agent/pre-step 与 goal 自动续跑驱动的并存顺序未经验证(#96 §6-2);deviation 自上游代码默认 g1g2,可经设置开启。
- governor 的 PENDING_DEPENDENCIES 摘除(soft-cut-suppressed 载荷契约由本包自持);watchdog 心跳机器移除(无真实 watcher 生态,预留 stallGovernor 两服务为接口)。
- 有界内存修复:governor 侧 fingerprintShingles(shingle 指纹桶)上游跨 turn 从未清理,合并后在 turn 边界与 fingerprintSteps 同口径清零(§3-9;churn/overLong 计数的 turn 清零上游 cot-anchor v0.4.2 已有,原样继承)。

### dsh-inventory 0.7.1 — 更新路由的测试不再改真实仓库

- **测试写生产状态的修复。** 插件页更新路由的 route 测试会真的跑 `git fetch`、写真实的
  `$DSH_HOME/plugin-update/last.json`,在 checkout 干净且落后时甚至真的 `git merge --ff-only`。
  一次测试运行就这样覆盖掉了用户真实的更新结果 —— 界面上那条「上次结果」其实来自测试,而不是
  用户的点击。
- apply 的全流程抽成 `performUpdate({repo, stateDir, respond, reconcile})`:仓库与状态目录
  都是参数,测试在临时仓库上跑;route handler 只负责命名真实仓库、真实状态目录和真实响应。
- 新增覆盖点 `DSH_INVENTORY_UPDATE_REPO`:为不常见布局(复制进来的 bundle、嵌套 clone)指定
  仓库,也让路由路径可被安全地端到端测试。仍会校验 `<root>/packages/dsh-inventory/package.json`
  的 name,不会对陌生仓库动手。
- `needsInstall` 改看**依赖字段**而不是"任何 package.json 变了":版本号 bump 不再触发一次
  `pnpm install`(它曾在没有依赖的 checkout 上失败并触发回滚)。

### dsh-inventory 0.7.0 — 插件页上的「更新」按钮

- **DSH 的插件页现在能直接更新本仓库的插件。** 每个 bundle 的详情页头部多一个
  「更新到 x.y.z」按钮,标题旁多一个「可更新 a → b」标签 —— 两个都是插件页自己的 slot
  (`plugins.detail.actions` / `plugins.detail.badge`),宿主包一行没改。不是本仓库的包
  → 两个 slot 都渲染 `null`,别的插件页零变化。
- **免重启生效**:更新后调 `ctx.get('hmr').runExclusive(() => hmr.reconcileProfile())`
  —— 这是 `dsh-hmr` 的 public API,也是 plugin-manager 自己用的那条路
  (`dsh-plugin-manager/lib/index.js:2366`)。没有 hmr 的 profile(headless/SDK)会如实报
  `restart-required/no-hmr`,不会自动重启。
- **点一个 = 整个 checkout 前进**(7 个 bundle 同处一个仓库),结果里列出所有变了的插件,
  不让用户以为只动了一个。
- **拒绝先于动手**:工作树脏 / HEAD 不在分支上 / 无法 ff-only / 已经是最新 —— 四种情况都在
  动任何文件之前拒绝,因为重组合不是事务,失败不恢复。
- **先说后重组合**:更新的可能就是本插件,它会被重组合停掉,所以响应必须先在 `res.end()`
  里发出去。
- 新增路由 `/inventory/plugin-update`(GET 状态)与 `/inventory/plugin-update/apply`(POST)。

### Workspace / tooling — lockfile 与 CI 守卫

- **`pnpm-lock.yaml` 的 importers 与 `packages/` 重新对齐**:补上 `dsh-credential-vault`、
  `dsh-git-status`,去掉已删除的 `dsh-ctx-guard`。
- **CI 新增一步** `git diff --exit-code -- pnpm-lock.yaml`(在 `pnpm install` 之后):
  `pnpm install --frozen-lockfile` 在 importers 失配时会 **exit 0 却改写** lockfile,
  不比较就等于没装这道闸。契约按 step 顺序断言它(注释掉、挪到 install 之前、或加
  `|| true` 都会红)。

### dsh-git-status 0.2.2 — remotes survive a mirror

- **面板的仓库链接不再被 `insteadOf` 破坏。** `remotesOf` 原来读 `git remote -v`,那条
  命令输出的是 `url.<base>.insteadOf` **改写后**的地址:配了镜像的机器上,面板收到
  `https://mirror/…/https://github.com/me/repo.git`,解析不出 `owner/repo`,GitHub 链接
  因此失效(本机 `~/.gitconfig` 就踩到了,连测试都跟着假红)。现在改读
  `git config --local --get-regexp '^remote\..*\.url$'`,拿仓库里真正写的值。
- 测试:`url.<x>.insteadOf` 存在时仍然返回原始 URL,且 `slugFromRemoteUrl` 能得到
  `me/repo`;把实现退回 `git remote -v` 即红。

### dev-flow-skill 0.2.1 — the dual-axis review prompt now actually ships

- **停点3 的双轴 review 有了可复制的模板。** 原文写「用下面的**固定 prompt 模板**」,
  但下面只有几条要求 bullet、没有可复制正文,于是每次 review 都靠执行者临场重建,两条轴
  随会话漂移。现在模板正文以代码块落在 `SKILL.md` 里(轴1 对 spec、轴2 对规范),含
  「原文照抄、不得即兴改写」「只报告不修改任何文件」「至少 3 个问题,确实找不到就写
  未发现问题」。
- 契约 `test/review-template.test.mjs`:两条轴**各自**切区间校验(不能靠另一条轴的文字
  蒙过),并要求模板声明「不得即兴改写」;删掉任一条轴的要求即红。

### dsh-credential-vault 0.2.1 / dsh-inventory 0.5.0 — vault joins the Tools page

- **"Leave empty to keep the stored secret" now actually works.** The editor always
  sent an empty secret when only metadata changed, and the host rejected it with
  400. `/set` now keeps the sealed value for an existing entry, and still refuses
  to create one without a secret.
- **Cancelling a delete or rotation is a no-op again.** The confirmation ran inside
  the busy wrapper, so cancelling still reloaded the panel and cleared the error
  message the user was reading.
- **Error responses never forward `error.message`.** A future throw that
  interpolated secret material would have gone straight onto the wire.
- The three bundle client halves are now dictionary-only: the migrated sidebar
  panels (Icon/Page/styles, ~860 lines total) are deleted rather than left behind
  as a second, unowned copy of the same UI.

- The credential manager moved into `dsh-inventory`'s 工具管理 panel, right next
  to the `credential` tool it backs: a 「凭据保险库」 segmented tab plus a
  collapsible overview section (masked list, detail card, add/edit form with
  "leave empty to keep the stored secret", delete, master-key rotation, reveal
  audit log). Same routes, same guarantees — no route returns plaintext, and the
  panel only ever renders the masked `preview`.
- `dsh-credential-vault`'s client half now registers **only its locale
  dictionary** (`inject: ['locale']`); the host half (vault store, `credential`
  tool, audit log, API) is untouched. With web-search providers and the prompt
  editor, all three former sidebar panels now live on one page.

### dsh-inventory 0.4.0 / dsh-websearch-failover 0.3.0 / @local/dsh-prompt-inject 0.2.0 — UI consolidation

- **The web-search provider manager moved into the Tools page.** Sidebar entries
  `websearch-failover` and `prompt-inject` are gone; both sections now render
  inside `dsh-inventory`'s 工具管理 panel, each with its own segmented tab
  (「Web 搜索提供方」/「提示词注入」) and, on the overview, a collapsible section at
  the top. "Tools" is the page that answers what the agent can reach, so the
  order and balance of the providers that answer `web_search` — and the text
  injected into every system prompt — are edited next to the tool list they
  control instead of in two more sidebar rows.
- The provider section was rewritten in the panel's own visual language
  (grouped inset rows, iOS switches replaced by the shared chips/row controls,
  hairline detail card). Behaviour is unchanged: priority order by drag or
  arrows with optimistic update + rollback, balance bars per billing unit,
  cooldown countdown, per-provider enable/disable, `/refresh` only on an
  explicit click (balances are billed per call), and the prompt editor keeps its
  local empty-text guard.
- The two bundle client halves now register **only their locale dictionaries**
  (`inject: ['locale']`, no `sidebar.panellist` / `main` registration), so a
  profile can no longer end up with three sidebar rows for one settings area.
  Their host halves are untouched.
- Tests: `dsh-inventory` gained two browser-half tests that drive the provider
  section (balance units, detail reset rule, arrow reorder POST, refresh-all) and
  the prompt section (load, save, empty-body rejection) against the real routes;
  the two bundles' client tests were rewritten for the new
  dictionary-only contract.

### Workspace / tooling

- **Build-freshness gate (D2).** New `scripts/check-artifacts.mjs` verifies the
  `plugin/lib/` of every copy of a bundle that a DSH profile actually loads — not
  just the copy in the current checkout. It resolves `link:` targets out of
  `$DSH_HOME/profiles/*/node_modules`, so a bundle rotting in a *different*
  checkout can no longer pass while the running copy is stale.
- **Tests no longer repair the artifact they test.** `test-host-plugin.mjs` and
  `test-integration.mjs` used to copy `lib/*.mjs` into `plugin/lib/` before
  booting the bundle, which silently healed a stale build and made it
  undetectable. They now assemble a probe bundle in a temp directory
  (`test/probe-bundle.mjs`) and import that; the checkout is never written to.
- **Profile wiring check (P1-5).** New `scripts/check-profile.mjs` — read-only.
  Resolves every linked bundle, records the checkout and commit behind it, and
  reports bundles served from another checkout as warnings (today: 4 of 6 —
  see D1). Dangling links and missing entry points are hard failures.
- **Packaging discipline (P1-7/P1-8/P1-9).** New
  `scripts/check-bundle-versions.mjs` requires `engines.dsh` and a `test` script
  on every bundle, and rejects code changes that did not bump the version.
  Added `engines.dsh: ^0.2.0` to all 8 bundles; `dsh-git-bash-tool` gained its
  first tests (6) and a `test` script, so `pnpm -r --if-present` can no longer
  skip it in silence.
- `pnpm verify` now runs four gates (packages, artifacts, profile, versions);
  `pnpm gate` = `verify` + `test`.
- **Transactional updater (L2).** New `scripts/update.mjs` (+ `scripts/update/`)
  implements the plan → fetch/stage → verify → swap → observe → rollback
  pipeline from `docs/update-scheme.md` §4.2. Deliberately **not** wired into
  `pnpm gate`: it mutates a live profile, so it is an operator tool, not a check.
  Highlights:
  - planning is per **link target**, not per repository — a profile can mix two
    checkouts of one monorepo (the live one does), so "the repo" is not a
    well-defined update unit;
  - verification runs entirely against the **staged** tree (bundle contract,
    generated-artifact freshness, entry importability, dependency additions,
    `dsh --dump-config` with empty stderr); nothing touches live code;
  - the swap is a single `renameat2(RENAME_EXCHANGE)` syscall, so no reader ever
    sees a missing package and the previous generation lands at the staging
    path as a free rollback copy;
  - `swap`/`rollback` are dry runs without `--confirm`, and a `restart required:`
    verdict is reported to the operator — the tool never restarts DSH;
  - `rollback` only exchanges a tree the journal proves holds the previous
    generation, and refuses once that exchange has already been undone.

### dsh-inventory — 0.2.1

- **Fleet manifest (v2).** Several machines can publish into one document;
  each publisher owns its own section (`{ fleetVersion: 2, machines: { id: … } }`)
  and readers flatten the sections back into the v1 view, so the diff/apply
  pipeline is unchanged. A legacy v1 file reads as a one-machine fleet.
- **Stable machine identity.** `machineId` is minted once on first read and
  persisted in the sync state, so a machine keeps its section across restarts.
- **Concurrent publish converges instead of clobbering.** Git writes that lose a
  race return `conflict`; HTTP writes send `If-Match` and report 412/409 as a
  conflict, so the caller re-reads the winner's document, re-merges its own
  section and retries.
- **"Not published yet" is no longer an error.** When every transport answers
  404 the manifest is reported as `notFound`, and the panel shows an empty
  fleet instead of a read failure — the normal first-run state. A transport
  crash is still an error: only an explicit 404 from every transport may claim
  the file is missing.
- **The status path is read-only again.** `syncStatus` no longer mints a
  `machineId` (i.e. writes the state file) just to render the panel.

---

Releases before this file existed were not tagged; the entries after this note
record what was then each bundle's current version, so the running instance is
at least described.

### dsh-inventory 0.2.0

- Gitee and self-hosted HTTP sync transports; `repoUrl` bootstrap.

### dsh-inventory 0.1.0

- Capability inventory, capability manifest, diff/apply, panel.

### dsh-websearch-failover (bundle 0.2.0 / repo root 0.3.0)

- Multi-provider web search with failover, balance-aware routing, and a live
  HTTP integration test. The bundle directory (`plugin/`) and the repo root
  (`websearch-dsh-plugin`) currently carry two different version numbers; the
  bundle version is the one the host loads. Reconciling them is tracked under
  P1-7.

### dsh-ctx-guard 0.1.1

- Context-usage guard rails; follow-up fixes over 0.1.0.

### dsh-credential-vault 0.1.0

- Encrypted credential vault with a single-row bundle patch and no config.

### dsh-git-bash-tool 0.1.0

- Windows-only: routes the bash tool through Git Bash so commands stop landing
  in PowerShell. Untested until the packaging gate added its first tests.

### dsh-git-status 0.1.0

- Repository status panel (issues #18–#22, plus two rounds of review fixes).

### @local/dsh-prompt-inject 0.1.0

- Injects a system prompt section; declares `systemPrompt` in `inject`.

### dev-flow-skill 0.1.0

- Development flow skill bundle.

---

<!-- 以下为 T0.2 依 git log 补写的历史发版条目(补记,原发版时漏记)。按 tag 时间升序。 -->

### @local/dsh-prompt-inject 0.1.0 — 补记(2026-11-02)

- · feat(gate): verify the code that is actually loaded, not the checkout · docs: workspace README, per-package test script, profile probe · feat: five DSH bundles in one workspace

### dev-flow-skill 0.2.0 — 补记(2026-11-03)

- · feat(git-status): 面板改造为 dev-flow 任务板 (#27)

### dsh-git-status 0.2.0 — 补记(2026-11-03)

- · feat(git-status): 面板改造为 dev-flow 任务板 (#27)

### dsh-git-status 0.2.1 — 补记(2026-11-03)

- · test(git-status): 把测私有函数的用例改成黑盒行为测试 (#33)

### @local/dsh-prompt-inject 0.2.0 — 补记(2026-11-03)

- · chore(tools-page): 文档死引用、补回三条编辑器测试、删死字典键、inventory 0.5.0 · refactor(tools-page): 删除迁移后残留的死 UI,并把测试断言搬去新家 · wip(tools-page): 导入已有 UI 整合改动(功能主体完成,收尾待修)

### dev-flow-skill 0.2.2 — 补记(2026-11-04)

- · fix(dev-flow-skill): 让 bundle 真能注册 skill,照 README 装不再崩 (#47) (#59)

### dev-flow-skill 0.2.3 — 补记(2026-11-03,SKILL.md 增补「实现阶段不得改写 spec」条款,#48 教训;该 PR 同时含 credential-vault 收口提交,主题串里出现属同一 PR)(2026-11-04)

- · fix(credential-vault): 收口 #49 审查遗留 8 项(#50 #52-#58) (#63)

### dsh-credential-vault 0.3.0 — 补记(2026-11-04)

- · feat(credential-vault): 规范化存储 + 模糊命中 + 零明文使用路径 (#41)

### dsh-credential-vault 0.4.0 — 补记(2026-11-04)

- · fix(credential-vault): 原型污染 + 元数据无校验（现存线上缺陷） (#49)

### dsh-credential-vault 0.4.1 — 补记(2026-11-04)

- · fix(credential-vault): 收口 #49 审查遗留 8 项(#50 #52-#58) (#63)

### dsh-inventory 0.6.0 — 补记(2026-11-04)

- · feat(credential-vault): 规范化存储 + 模糊命中 + 零明文使用路径 (#41)

### dsh-inventory 0.8.0 — 补记(2026-11-04)

- · feat(credential-vault): 导出/导入(口令加密信封 + 按 id 去重 + 面板与 CLI) (#64)

### dsh-credential-vault 0.5.0 — 补记(2026-11-04)
- · feat(credential-vault): 导出/导入(口令加密信封 + 按 id 去重 + 面板与 CLI) (#64)

### dsh-inventory 0.3.0 — 补记(2026-11-02,首个 tag)
- · feat(inventory): cross-machine sync, replacing dsh-plugin-sync(10-31)
- · fix(inventory+plugins): apply REVIEW-FIXES.md findings (P0-1..P2-14)(11-01)

### dsh-credential-vault 0.5.1 — 补记(2026-11-06)

- · test(credential-vault): define-tool 测试隔离改用 DSH_HOME(#68) (#83)

### dsh-credential-vault 0.5.2 — 补记(2026-11-06)

- · test(credential-vault): 文件 mode 断言加平台闸，Windows 上不再必挂 (#85)

### dsh-inventory 0.8.4 — 补记(2026-11-06)

- · test(inventory): 补强工作区测试四处缺口(#71 #75) (#79) · fix(inventory): 合法空声明在面板显示为正常空态(#74) (#78) · fix(inventory): 默认工作区写路径与视图对称(#72) (#77)

### dsh-inventory 0.8.5 — 补记(2026-11-06)

- · fix(inventory): MCP 全局开关写入定义该 id 的 patch 层 (#86)

### dsh-inventory 0.8.6 — 补记(2026-11-06)

- · fix(inventory): manager 分支前判层,home patch id 绕过 manager(#87) (#88)

### dsh-inventory 0.8.7 — 补记(2026-11-06)

- · fix(inventory): definedIds 识别 insert 嵌套定义，死覆盖条目不再毒化判层 (#90)

### dsh-deep-ptc-mode 1.7.3 — 补记(2026-11-07)

- · 集成上游 dsh-deep-ptc-mode@1.7.3 为第八个 bundle (#95)

### dsh-inventory 0.9.0 — 补记(2026-11-07)

- · dsh-inventory: 工具管理面板改左侧栏导航(master-detail)布局 (#92)
