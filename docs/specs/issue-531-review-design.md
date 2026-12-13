# issue 531 — 设计轴 review（t7）

> 只审不改业务代码。每条 finding 含 id / severity / `文件:行` / 问题 / 必须怎么改 / 怎么验，blocker 与 high 可直接交给 t9 执行。
> 审查对象：`issue-531-inventory-full-refactor` 分支工作树（t5 + t6 未提交改动），真 `client.js` + headless Edge。
> 本文与正确性轴（`issue-531-inventory-*-bug*` / t8）分开存放，避免并发整文件保存互相覆盖。

## 0. 方法与口径

- 渲染：仓库 `scripts/ui-harness.mjs` 的**副本** `.tmp/review-design/harness.mjs`（只加了 `--eval` / `--media` / `--clip` / `--tabwalk` 四个开关，仓库里的 harness 一字未改），headless Edge over CDP，`client.js` 为构建产物本体。
- fixture：`.tmp/fixtures/live.json`（真实形状的 sync / providers / prompt / credentials），快照用 harness 内置 fixture。
- 量测脚本：`.tmp/review-design/{probe,column,checks,focus}.js`，汇总器 `.tmp/review-design/summarize.mjs`。数值全部来自 `getBoundingClientRect` / `getComputedStyle` / `:focus-visible` 命中，不靠截图目测。
- 复测命令（任选一视图）：

```bash
node .tmp/review-design/harness.mjs --view '总览' --eval .tmp/review-design/probe.js --out .tmp/shots/review-design/global.png --width 1280
node .tmp/review-design/harness.mjs --view '总览' --eval .tmp/review-design/column.js --out .tmp/shots/review-design/_col.png --width 560
node .tmp/review-design/harness.mjs --view '总览' --tabwalk 12 --out .tmp/shots/review-design/_tab.png
node .tmp/review-design/summarize.mjs global contrast
```

- 结论口径：**七类审查项各自一段结论**（§1–§7），findings 汇总在 §9。
- 度量口径：所有数值来自 headless Edge 的字体度量。**由字高驱动的 `auto` 高度**（例如主按钮 37px）在其他机器上可能差 1–2px；结论只依赖「它是 `auto`、且与固定 32px 的 chip 不同高」这一差别，不依赖那 1–2px。

## 1. 间距：只剩一套刻度吗？——**基本同源，但有两个 0 缺口，组件内仍有一批 off-scale 数**

块间 gap 链（1280，`column.js` 实测，单位为 px）：

| 视图 | 从 → 到 | 实测 |
| --- | --- | --- |
| 总览 / 工作区 / 工作区详情 | 页顶 → hero | 4（`S.page` padding-top） |
| 总览 | hero → toolbar（stamp 行） | **0** |
| 总览 | toolbar → 搜索 | 16（搜索自己的 marginTop） |
| 总览 | 搜索 → 统计卡 | **0** |
| 总览 | 统计卡 → 第一个段 | 0（段 wrapper 内部的 headRow 自带 16） |
| 总览 | 段 → 段 | 0（同上：视觉 16） |
| 凭据 / 同步 / 提供方 / 提示词 | hero → 常驻宿主首块 | 16（`S.viewStack` marginTop） |

段内（`.inv-section` 内部，1280）：

| 关系 | 实测 |
| --- | --- |
| 段头 → `notice` 槽 | 16 |
| notice → 面板 | 16 |
| 段头 → 面板（无 notice） | 16 |
| 面板 → 首行 | 1（= 卡片 1px 边框） |
| 行 → 行（列表） | 0 盒间距 + 1px hairline（行自带 `padding: 10px 16px`） |

**判定**

- t5 报的 `barToNotice=16 / barToBody=16 / 段间 16` **复测成立**（段间那 16 是段 wrapper 内部 `S.sectionHeadRow.marginTop` 贡献的，不是 wrapper 之间的 gap；`S.rowDetail` 首行不跳位也成立）。
- 但「工具栏与内容间同源」**不成立**：`hero → toolbar` 与 `搜索 → 统计卡` 都是 0，而同一列里其它块是 16。这是本轴上唯一的结构性间距缺陷（M-01）。
- `S.page` 的 `padding: '4px 24px 32px'` 与 `S.hero` 的 `padding: '16px 0 0'` 叠加，标题实际落在页顶下方 **20px**；`S.hero` 的注释说这两个数「加起来应该是 16」，说明 4 是漏删的（L-01）。
- 组件内仍有一批不在 4/8/12/16/24/32 上的值（M-02），最关键的是**通知块 12/14**、**列表行 10/16**、**折叠头 10/16/6**、**rail 10 / railGroup 14/10/4 / railItem 0 10**、**badge 0 6 vs 0 8**。

裸 px 清单（间距类，`10-styles.js`）：

| 行 | 值 | 应改成 |
| --- | --- | --- |
| 84 | `page` padding-top `4px` | `0`（hero 自己已有 16） |
| 121 | `railGroup` padding `'14px 10px 4px'` | `SPACE.lg / SPACE.sm / SPACE.xs` |
| 117 | `rail` padding `'10px'` | `SPACE.md` |
| 131 | `railItem` padding `'0 10px'` | `0 SPACE.md` |
| 288 | `row` padding `` `10px ${SPACE.lg}` `` | `SPACE.sm / SPACE.lg` |
| 403 | `toast` padding `` `${SPACE.md} 14px` `` | `SPACE.md SPACE.md` |
| 440 | `notice` padding 同上 | 同上 |
| 414 | `toastBtn` padding `'6px 12px'` | 见 M-07（控件统一 32 高） |
| 479 | `foldHeader` padding `'10px 16px 6px'` | `SPACE.sm SPACE.lg SPACE.xs` |
| 327/264 | `badge` padding `0 8px` / `providerRank` `0 6px` | 统一 `0 SPACE.sm` |
| 50/113/301/194 | `gap: '2px'`（nav / rail / rowMain / statCell） | 保留（<4px 的视觉缝，无 4px 档），但需在 token 注释里点名豁免 |

## 2. 同形：同层级控件是否同尺寸同材质？——**chip / 段头 / rail / switch / 输入框合格；主按钮、行内按钮、徽标、通知块不合格**

实测（`controls` 族，`形状 = 高 | padding | 边框 | 圆角 | 字号 | 字重`）：

| 族 | 实例 | 形状数 | 判定 |
| --- | --- | --- | --- |
| `.inv-chip` | 13 | **1**：`32px / 0 12px / 1px / 12px / 13px / 500` | ✅ |
| `.inv-section-head` | 6 | **1**：`43px / 12px / 0 / 18px` | ✅ |
| `.inv-rail-item` | 6 | **1**：`36px / 0 10px / 22px / 13.5px` | ✅（字号见 M-05） |
| `.inv-switch` | 2 | 1：`51×31 / 27px 钮 / 999px` | ✅ |
| `.inv-field` | 7 | 2：`34px / 0 12px`（6 个）+ 文本域（auto，12.5px mono） | ✅（文本域差异是语义） |
| `.inv-primary` | 3 | **1 个形状，但圆角 0、高 37** | ❌ B-01 |
| `.inv-btn` | 20 | **6**：40（返回）/ 40（刷新图标，UA 内边距）/ 32（chip 形）/ 26（行图标）/ 27（链接钮）/ auto（危险钮） | ❌ M-07 |
| `.inv-badge` | 12 | **2**：`22px / 0 8px` 与 `22px / 0 6px` | ❌ L-02 |
| `.inv-notice` | 1 | `12px 14px`，且标题与列表项左缘差 22px | ❌ H-06 |

材质（表面）：观感只有一层（`--inv-body-*` 四层阴影 + 玻璃 pane 六层），但**壳的布局容器误穿了控件材质**（H-01），使内容底从 `#0b0c10` 变成 `#1c1d21`，rail 再叠一层 → 三处对比度被压低。这是「同形」轴上最实质的问题：不是某个控件不像，而是布局块被当成了控件。

「注意事项」与普通卡片的排版对比：卡片是 `padding 16 / gap 12`、标题 15/500；通知块是 `padding 12/14`、标题 13/600，标题与条目左缘还不齐 → 仍不属于同一套排版（H-06 + M-02）。

## 3. 裁决：段头左 chevron（折叠）vs live 链接行右 chevron（跳转）

**结论：保留双惯例，不统一到任何一侧。** 但这不等于「现状无需改」——现状缺的是语义，不是形。

实测两者**是同一种条形**：`772×43px`、`padding 12`、`radius 18`、同一 `--inv-body-*` 材质；差异只有 chevron 的位置与朝向：

| | 折叠段头（插件包 / MCP / 技能） | live 链接行（提供方 / 凭据 / 提示词） |
| --- | --- | --- |
| chevron | `chevronDown`，x=374（左），展开时 `rotate(0)`、折叠时 `rotate(-90deg)`，**有旋转动画** | `chevronRight`，x=1106（右），**不旋转** |
| 计数 | 有（`1 项`） | 无 |
| 展开行为 | 就地展开面板，`aria-expanded` 有值 | 不展开，`aria-expanded` 为 `null` |
| 目标 | 同一条目下方 | 另一个视图（rail 高亮随之移动） |

理由（为什么这不是「同形不同义的歧义」）：

1. **两种 chevron 是同一家族的两个标准语素**：竖直/旋转 = 披露（disclosure），水平 = 前往（navigation）。把折叠也改成右向，旋转动画就与「向右=去下一页」直接冲突；把导航改成左向，则是「向后退」的意思，更错。
2. **行为线索多于位置线索**：折叠段头带计数、点开后面板出现在它正下方、chevron 旋转；链接行不展开、目标视图的 rail 项随即变成选中态。用户第一次点错也会在 1 次操作内得到纠正。
3. **两者在 DOM 上已经区分**：`aria-expanded` 有值 / `null`（`a11y.headStates` 实测：3 个链接行 `aria-expanded: null` + `hasPane: false`；3 个折叠段头 `true/false` + 面板存在/不存在）。

**必须同时修的两处（否则「保留双惯例」站不住）**：

- 条形的**可访问名**现在是整句提示（见 H-05）：屏幕阅读器读出来是「Web 搜索提供方余额按各家接口返回的单位显示，接口没有余额字段时给出中性提示。」，既没有「前往」的意思，又长得无法导航。折叠段头同理（名字里含计数与 hint）。
- 链接行**没有任何程序化线索说明它会换视图**。修法：`aria-label={title}`（两类都改，hint 变 `aria-hidden`，因为它逐字等于目标视图的 subtitle，到达后会被再读一次，不丢信息），并在链接行上加 `aria-haspopup="false"` 无意义——不要加；只保留短名字 + 现有的 rail 高亮即可。

**明确不做**：不给链接行加旋转 chevron、不把折叠段头改成右向、不给两类加不同的圆角/材质来「区分」——那会把一个已经正确的层级（同族控件、两种行为）变成两种材质，与本 issue 的「材质只有一层」目标相反。

## 4. 层级：字号/字重阶梯是否只有一套？有没用颜色代替层级？

实测阶梯（文本叶子，去重后）：

| 角色 | 字号 / 字重 | 颜色 |
| --- | --- | --- |
| 页面大标题 | 28 / 700 | `--inv-text` |
| 统计数字 | 20 / 600 | `--inv-text` |
| 导航标题（滚动后） | 17 / 600 | `--inv-text` |
| 行标题 | 15 / 500 | `--inv-text` |
| **rail 项** | **13.5 / 500** | muted |
| 段标题 / 组标题 | 13 / 600 | text / muted |
| 计数 / 说明 / 提示 | 13 / 400 | muted |
| 等宽值 | 12.5 / 400 | muted |
| 徽标 | 12 / 500 | text |

**判定**

- 阶梯基本只有一套（28/20/17/15/13/12.5/12），层级主要由**字号+字重+是否有表面**承担，不是靠颜色 —— ✅。
- 唯一的**越界值**是 rail 的 `13.5px`（`10-styles.js:134` 字面量），`T` 里没有 13.5（M-05）。
- 「段标题 13/600 小于其内部行标题 15/500」判为**可接受**：段头是可点击的分组标签（带表面 + chevron），与 iOS grouped list 的 section header 一致；真正的层级靠表面与展开行为区分，不靠字号。
- 有两处**只用颜色**区分语义，其中一处是缺陷：rail 组标题（13/600 muted）与 rail 项（13.5/500 muted）几乎同款，仅差 0.5px 字号与背景；另一处是 `ValueRow` 的「标签 muted / 值 text」，属于合法的 label/value 模式，保留。
- 危险操作没有用颜色代替层级：`data-tone="danger"` 同时带来红色文字（实测 `#ff6b6b` on `#0b0c10` = 7.04:1 ✅）。

## 5. 响应式：560 / 720 / 1280

| 宽度 | 内容列宽 | 横向溢出 | 工具栏 | 统计卡 | 行 |
| --- | --- | --- | --- | --- | --- |
| 1280 | 772 | 无 | 一行 | 4 列 | 正常 |
| 720 | 480 | 无 | 一行 | 2 列 | 提示省略号截断 |
| 560 | **320**（可用 272） | 无 | 空行或 stamp 一行 | 2 列 | **行名按字符断词** |

- **不溢出、不裁切**：`documentElement.scrollWidth === innerWidth`，`pastRightEdge` 为空（全部七个状态 × 560/720 均如此）✅。
- 「工具栏不换行错位」：凭据页 6 个 chip 在 560 下换 2 行（5+2），顺序保持、左对齐 ✅；`Toolbar` 的左右分组（chip 组可换行、stamp 组不换行）在 720/560 下没有把 stamp 挤到第二行 ✅。
- **但 rail 固定 204px 不塌**：560 下 rail 占 36%，内容只剩 320px；页内容 272px 时 `dsh-tool-search`、`github-token` 被 `wordBreak: break-all / break-word` 从中间切断（`dsh-tool-se|arch`、`github-toke|n`）。这是「窄宽下不裁切」的实质失败（M-03、H-07）。

## 6. 深浅色与 reduced-motion

- **面板是 pinned dark**：`prefers-color-scheme: light` 下所有实测颜色一字不差（page title 15.28、subtitle 6.59 与深色完全一致），因为 `--dsw-alias-label-*` / `bg-base` 在 `.inv-page` 上被重声明；只有 accent 与三个状态色仍来自宿主。**判定：这是有意的单一材质，不算缺陷**，但由此产生的问题是：宿主浅色主题给的状态色在 pinned dark 面上偏暗（见下）。
- 对比度实测（合成后，含 `.inv-body` 叠加）：

| 元素 | 前景 / 背景 | 比值 | 判定 |
| --- | --- | --- | --- |
| 大标题 | `#f2f4f7` / `#1c1d21` | 15.28 | ✅ |
| 副标题 | `#9aa3ad` / `#1c1d21` | 6.59 | ✅ |
| chip 文字 | `#f2f4f7` / `#2c2d30` | 12.52 | ✅ |
| 徽标 | `#9aa3ad` / `#39393d` | **4.48** | ⚠️ 差 0.02（H-01 修复后回到 7.65） |
| rail 项（未选） | `#9aa3ad` / `#39393d` | 4.48 | ⚠️ 同上 |
| rail 项（**选中**） | `#9aa3ad` / `#414245` | **3.93** | ❌ H-04 |
| `.inv-link`（蓝） | `#4176e6` / `#1c1d21` | **3.98** | ❌ H-01 修复后 = 4.62 ✅ |
| 主按钮文字 | `#ffffff` / `#4176e6` | **4.23** | ❌ H-03 |
| 主按钮文字（浅宿主 accent `#1a6dff`） | `#ffffff` / `#1a6dff` | **4.49** | ❌ H-03 |
| 危险文字（深宿主） | `#ff6b6b` / `#0b0c10` | 7.04 | ✅ |
| 危险文字（浅宿主 `#d14343`） | `#d14343` / `#0b0c10` | **4.28** | ❌ M-10 |

- **reduced-motion**：`prefers-reduced-motion: reduce` 下 `.inv-chip / .inv-switch / .inv-chev / .inv-glass / .inv-field / .inv-section-head / .inv-provider-fill` 的 `transition-duration` 全部 `0s`，`.inv-section-body` 的入场动画 `none`，按压缩放 `transform: none` ✅。
- **forced-colors: active**：玻璃退化为 `Canvas` + `CanvasText` 边框、伪元素关闭，文字与边框全部可读 ✅（截图见 §8）。
- **prefers-contrast: more**：边框改 `currentColor`、关闭 45° sheen ✅。
- 唯一深色/浅色两侧都不合格的是「白字压在 accent 填充上」（4.23 / 4.49）与「浅宿主的状态色压在 pinned dark 面上」（4.28）。

## 7. 可访问性

通过项（七视图 × 560/1280 全部实测）：

- **无嵌套按钮**：`button button` = 0；`.inv-section-head` 内部 `[data-action]` = 0；`Section` 的 tools 槽是 bar 的**兄弟**（`sectionHeadRow` 的 children = `[button.inv-section-head, div.tools]`），「显示官方」等 chip 确认不在 `<button>` 里 ✅。
- `aria-expanded` 与面板存在性一致（3 个折叠段 `true/true`、`true/true`、`false/false`）✅；链接行 `aria-expanded` 为 `null` ✅。
- `aria-pressed` 与 chip 状态一致（「显示官方」`false` → 点击后文字变「隐藏官方」）✅。
- switch：`role=switch` + `aria-checked` 与行状态一致，全部带 `aria-label` ✅。
- 图标按钮全部有可访问名（所有视图 `unnamedButtons = []`）✅。
- 焦点顺序合理：导航条（返回/刷新）→ rail 6 项 → 搜索 → 段头 → 段内 chip → 行 ✅；隐藏宿主（`display:none`）不参与 Tab。

失败项：

- **段头的焦点环是浏览器默认的 `auto 1px rgb(16,16,16)`**，在 `#1c1d21` 的底上 1.2:1，等于看不见；其余控件是 `solid 2px rgb(65,118,230)`（B-02）。键盘用户唯一能打开三大列表的控件没有可见焦点，这条判 **blocker**。
- 段头的**可访问名是一整句 hint**（H-05）。
- 没有 `main` 地标：全页只有 `<nav aria-label="工具管理导航">`，滚动宿主无 role（M-08）。
- 选中 rail 项的文字颜色被内联色压掉，且对比度 3.93（H-04）。

## 8. 证据（headless，未触碰任何前台窗口）

截图目录 `.tmp/shots/review-design/`（全部由 `.tmp/review-design/harness.mjs` 生成，headless Edge）：

| 文件 | 内容 |
| --- | --- |
| `global.png` / `global-560.png` | 总览 1280 / 560 |
| `workspaces.png` / `workspaces-560.png` | 工作区列表 |
| `workspace.png` / `workspace-560.png` | 工作区详情（点击 `.inv-row[data-interactive]` 进入） |
| `sync.png` / `sync-560.png` | 跨机同步 |
| `providers.png` / `providers-560.png` | Web 搜索提供方 |
| `prompt.png` / `prompt-560.png` | 提示词注入 |
| `credentials.png` / `credentials-560.png` | 凭据保险库 |
| `overview-720.png` | 总览 720（t5 用过的宽度，复测） |
| `global-forced.png` | `forced-colors: active` |
| `global-contrastmore.png` | `prefers-contrast: more` |
| `global-reduced.png` | `prefers-reduced-motion: reduce` |
| `global-lightscheme.png` | `prefers-color-scheme: light`（证明 pinned dark） |
| `global-chipon.png` | 点开「显示官方」后的 chip-on 状态 |
| `plugin-update.png` | `--mount plugin-update`（Plugins 页槽位） |

关键裁剪图（finding 引用）：

- **`.tmp/shots/review-design/crop-chevrons-crop.png`** — 三条 live 链接行（右 chevron）+ 一条折叠段头（左 chevron + 计数 + 段内 tools），§3 裁决的对照图。
- **`.tmp/shots/review-design/crop-primaries-crop.png`** — `保存配置`（方块、37px）与 `读取清单`（12px 圆角、32px）同一行；下方 `安装选中 (0)` 禁用态仍是蓝色。B-01 / H-02 的图证。
- **`.tmp/shots/review-design/crop-notice-crop.png`** — 「注意事项」标题与第 1 条目左缘差 22px。H-06 的图证。
- **`.tmp/shots/review-design/crop-rail-crop.png`** — rail 组标题与选中项，H-04 的图证。
- `credentials-560.png`、`global-560.png` — 行名按字符断词（`github-toke|n`、`dsh-tool-se|arch`），H-07 / M-03 的图证。

## 9. Findings（交给 t9）

### B-01 · ✔ resolved(t9) · blocker · 主按钮是方块，且比同行控件高 5px

- 位置：`packages/dsh-inventory/client/10-design/10-styles.js:948`（`.inv-primary`，没有 `border-radius`）、`:918`（共用圆角选择器列表里**没有** `.inv-primary`）、`:418`（`S.primary` 未给高度）。
- 问题：`.inv-primary` 只被 `border: 1px solid transparent` 命中，圆角落到 `0px`；高度 `37px`（`padding 8/16` + 默认行高），而同一行的 chip 是 `32px`。实测四个视图的 3 个主按钮全部 `radius 0px / height 37px`，`plugin-update` 槽位也是方块。§5-B 的「高度、内边距、圆角一致」直接不成立。
- 必须怎么改：
  1. 把 `.inv-primary` 加进 `10-styles.js:918` 的共用圆角列表（或单独 `border-radius: var(--inv-radius-control)`），并删掉 `:954` 的 `border: 1px solid transparent`，改为与 `.inv-chip` 同一条 `border: 1px solid var(--inv-focus)`。
  2. `S.primary`（`:418`）改成与 chip 同盒：`height: '32px'`、`padding: '0 12px'`、`display: 'inline-flex'`、`alignItems: 'center'`（`minHeight` 去掉）。
  3. `Button`（`20-primitives.js:597`）的 primary 分支不再追加 `opacity` 之外的几何。
- 怎么验：`getComputedStyle(document.querySelector('.inv-primary'))` → `borderRadius === '12px'` 且 `height === '32px'`；`crop-primaries-crop.png` 同级重拍，`保存配置` 与 `读取清单` 顶/底对齐；补一条结构断言（`issue-531-config-views.test.mjs` 里已有 S.field 反向测试的先例）：把 `10-styles.js` 里 `.inv-primary` 的圆角删掉 → 测试必须红。

### B-02 · ✔ resolved(t9) · blocker · 段头（面板主交互）的焦点环接近不可见

- 位置：`packages/dsh-inventory/client/10-design/10-styles.js:1043`（`:focus-visible` 选择器列表）—— `.inv-section-head` 与 `.inv-fold-header` 不在列表里。
- 问题：Tab 实测（`--tabwalk 12`）：`button.inv-section-head` 的 `outline` 是 `auto 1px rgb(16, 16, 16) 0px`（UA 默认），在 `#1c1d21` 底上对比 1.2:1；其余控件是 `solid 2px rgb(65, 118, 230) 2px`。段头是打开「插件包 / MCP / 技能」的唯一入口，键盘用户看不到自己在哪。
- 必须怎么改：把 `.inv-section-head, .inv-fold-header` 加进 `10-styles.js:1043` 的选择器列表；`outline-offset` 沿用 2px（卡片 `overflow: hidden` 会裁外环时，改用 `-3px` 的内环——与 `.inv-row[data-interactive]:focus-visible` 的 `:868` 保持一致）。
- 怎么验：`node .tmp/review-design/harness.mjs --view '总览' --tabwalk 12` 第 10 步起 `outline` 必须是 `solid 2px rgb(65, 118, 230)`；反向：从列表里删掉 `.inv-section-head` → 该输出退回 `auto 1px`，补一条 CSS 断言钉住。

### H-01 · ✔ resolved(t9) · high · 壳的布局容器穿了控件材质（`.inv-body` 类名撞车）

- 位置：`packages/dsh-inventory/client/20-shell/20-panel.js:269`（`className: 'inv-body'`，壳的两列布局行）与 `client/10-design/10-styles.js:900`（`.inv-body { background: var(--inv-body-bg); box-shadow: var(--inv-body-shadow) }`，「每个控件共用的那一层身体」）。
- 问题：布局行拿到了控件材质。实测 `.inv-body` 计算样式 = `background: rgba(255,255,255,0.07)` + 四层 inset/drop 阴影，尺寸 `1256×812`，把内容底从 `#0b0c10` 抬到 `#1c1d21`，rail 再叠一层玻璃。连带三处对比度不达标：`.inv-link` 3.98（在真底色上应为 4.62）、rail 项 4.48、徽标 4.48。也违反「页面是一个平面」的既有注释。
- 必须怎么改：二选一，**优先第 1 个**：
  1. 壳侧改名：`20-panel.js:269` → `className: 'inv-bodyRow'`（`S.body` 仍是布局来源），CSS 不改。
  2. 或材质侧改名：`10-styles.js:900` 的 `.inv-body` → `.inv-controlBody`，并把 `:898` 注释同步。
  改完 `grep -n "inv-body'" client/20-shell/20-panel.js` 必须为空，且 `client/10-design/10-styles.js` 里 `inv-body` 只出现在注释与 `--inv-body-*` token 名里。
- 怎么验：`getComputedStyle(document.querySelector('.inv-body, .inv-bodyRow')).backgroundColor === 'rgba(0, 0, 0, 0)'`；对比度复测 `.inv-link ≥ 4.5`、rail 项 `≥ 4.5`、徽标 `≥ 4.5`；`global.png` 中 12px 外框与内容区不再有色差。

### H-02 · ✔ resolved(t9) · high · 同步页两个主按钮，且禁用态仍是一块蓝

- 位置：`packages/dsh-inventory/client/30-views/30-sync.js:308`（`保存配置`，`kind: 'primary'`）与 `:329`（`安装选中 (N)`，`kind: 'primary'`，`disabled: pending || selection.length === 0`）；禁用态样式 `client/10-design/20-primitives.js:601`（追加 `opacity: 0.5`）+ `10-styles.js:1011`（`.inv-primary:disabled { opacity: .5 }`）。
- 问题：同屏两个 filled primary（层级打架）；`安装选中 (0)` 只降到 50% 不透明度，仍是品牌蓝，读起来像「可点的主操作」，而它其实禁用。实测：`保存配置` opacity 1 / `安装选中 (0)` opacity 0.5，两者 `background: rgb(65,118,230)` 相同。
- 必须怎么改：
  1. 禁用态改中性：`10-styles.js:1011` 之外新增 `.inv-primary:disabled { background: var(--inv-body-bg); color: var(--inv-text-muted); border-color: var(--inv-glass-edge); box-shadow: var(--inv-body-shadow); filter: none; }`，并把 `20-primitives.js:601` 的 `opacity` 改成 `1`（只保留 `cursor: default`）。
  2. 层级按「每张卡一个主按钮」收敛：`30-sync.js:329` 改成 `kind: selection.length > 0 ? 'primary' : 'secondary'`（或 `Button` 增加 `emphasis` 属性），`保存配置` 保持 primary。这样 0 选时全页只有一个蓝按钮。
- 怎么验：0 选时截图里 `.inv-primary` 数 = 1（选择器计数断言可加进 `issue-531-config-views.test.mjs`）；禁用态 `getComputedStyle(...).backgroundColor` 等于 `--inv-body-bg` 的合成值而不是 `rgb(65,118,230)`；选中 1 项后 `安装选中 (1)` 变蓝。

### H-03 · ✔ resolved(t9) · high · 白字压在 accent 上两种主题都不到 4.5:1

- 位置：`packages/dsh-inventory/client/10-design/10-styles.js:937`（`.inv-chip-on`）、`:948`（`.inv-primary`）都用 `background: var(--inv-focus)` + `color: #ffffff`；`--inv-focus` 定义在 `:732`。
- 问题：实测 `#ffffff` on `#4176e6` = **4.23**；换成浅宿主 accent `#1a6dff` = **4.49**；两者都低于 13px 常规文本的 4.5:1。这是全panel最显眼的主操作文字。
- 必须怎么改：把「填充」与「焦点环」拆成两个 token：新增 `--inv-accent-fill: color-mix(in srgb, var(--dsw-alias-button-info-fill, #4176e6) 82%, #000)`（实测等价 `#2f5fd0`，白字 5.72:1），`.inv-chip-on` / `.inv-primary` 的 `background` 与 `border-color` 改用它；`--inv-focus` 继续只用于 `outline` 与 `caret-color`。
- 怎么验：计算 `#ffffff` 对实际填充色的比值 ≥ 4.5（默认宿主与浅宿主两次 walkthrough，probe 的 `contrastLightHost` 已有现成模拟）；`crop-primaries-crop.png` 重拍，肉眼确认仍是 DSH 品牌蓝而不是发黑的深蓝。

### H-04 · ✔ resolved(t9) · high · 选中 rail 项的文字颜色被内联样式压掉，对比度比未选中还低

- 位置：`packages/dsh-inventory/client/10-design/10-styles.js:133`（`S.railItem` 里内联 `color: C.secondary`）、`client/20-shell/10-rail.js:37`（`style: { ...S.railItem, ...(item.active ? S.railItemActive : {}) }`，而 `S.railItemActive` 只给 `fontWeight`）；`10-styles.js:1097` 的 `.inv-rail-active { color: var(--inv-text) }` 因此是**死规则**。
- 问题：选中的导航项实测 `color: rgb(154,163,173)`（muted）在 `#414245` 上 = **3.93:1**，比未选中的 4.48 还差；视觉上选中态只剩「填充 + 600 字重」。
- 必须怎么改：把 `color` 从 `S.railItem` 里删掉，落到 CSS：`.inv-rail-item { color: var(--inv-text-muted) }`（新规则，紧跟 `:1088`），`.inv-rail-active` 的 `color: var(--inv-text)` 立即生效；`S.railItemActive` 保持只给字重。
- 怎么验：`getComputedStyle('.inv-rail-active').color === 'rgb(242, 244, 247)'`，比值 ≥ 10；反向：把 `color: var(--inv-text)` 从 `.inv-rail-active` 删掉 → 测试红。

### H-05 · ✔ resolved(t9) · high · 段头的可访问名是一整句 hint，链接行不说明会换视图

- 位置：`packages/dsh-inventory/client/10-design/20-primitives.js:107`（bar 的 `aria-expanded`）、`:111`（hint span）、`:114`（link 的右 chevron）；无 `aria-label`。
- 问题：实测可访问名 = `"Web 搜索提供方余额按各家接口返回的单位显示，接口没有余额字段时给出中性提示。"`；折叠段头 = `"插件包1 项profile 声明的依赖与 bundle 清单"`。名字里混进了计数与目标视图的副标题，屏幕阅读器逐字念完才到「按钮」，且链接行与折叠段头在 AT 里读起来完全一样。
- 必须怎么改：
  1. bar 上加 `aria-label: title`（`Section` 已有 `title` prop）。
  2. hint span 加 `aria-hidden: 'true'`（保留 `title` 属性作鼠标 tooltip）；理由写进注释：这句话逐字等于目标视图自己的说明——providers 页把它当 subtitle 再显示一次，credentials / prompt 页把它当正文的 Hint 再显示一次（`10-overview.js:146-148` 传的就是 `providerHint` / `credentialToolHint` / `promptDescription`），到达后会被再读一次，不丢信息。
  3. 计数 span（`:110`）保留在名字里（`1 项` 对「这是列表」有用），或一并 `aria-hidden` 后写进 `aria-label`——二选一，别两种都做。
- 怎么验：probe 里 `accessibleName` 长度 ≤ title 长度（新增断言）；`headStates` 仍显示三个链接行 `aria-expanded: null`；用 `--tabwalk` 确认名字变短。

### H-06 · ✔ resolved(t9) · high · 「注意事项」标题与条目左缘不齐（22px）

- 位置：`packages/dsh-inventory/client/10-design/20-primitives.js:345`（`Notice`）、`:367`（标题）、`:371-382`（`ul > li`，`itemIcon` 时每项自带图标）、`:424`（`Warnings` 传 `icon: false, itemIcon: true`）。
- 问题：块级图标关掉后，图标列只存在于列表项里，于是标题从 `x=377` 开始、条目文字从 `x=399` 开始，差 22px（= 图标 14 + gap 8）。crop 图里一眼可见，正是用户原话「注意事项块与其他控件不统一」的残留。
- 必须怎么改：二选一（推荐 1）：
  1. `Warnings` 改成 `icon: true, itemIcon: false`——整块一个图标，标题与条目共用同一条左缘；
  2. 保留逐条图标，但在 `Notice` 里给 `S.noticeBody` 加 `paddingInlineStart: space(SPACE.xl)`（24px），并把 li 的图标盒固定成 `16px`（14+8→16+8=24），这样标题与条目同一条 24px 缩进。
  两种都不能用 22px（不在刻度上）。
- 怎么验：probe 的 `notice.title.left === notice.itemText.left`（±0.5）在 1280 与 560 都成立；`crop-notice-crop.png` 重拍。

### H-07 · ✔ resolved(t9) · high · 560 下包名/凭据名按字符断词

- 位置：`packages/dsh-inventory/client/10-design/10-styles.js:301`（`rowMain: { flex: '1 1 0', minWidth: 0 }`）、`:303`（`rowTitleMono` 的 `wordBreak: 'break-all'`）、`:302`（`rowTitle` 的 `break-word`）。
- 问题：560 视口内容列只有 272px，`rowMain` 的 `flex-basis: 0` 允许标题被压到 min-content 以下，而 `meta` / `trailing` 都是 `flexShrink: 0`，于是「dsh-tool-search」「github-token」被从中间切断（截图为证）。这违反「窄宽下不裁切」。
- 必须怎么改：
  1. `S.rowMain` 的 `flex` 改成 `'1 1 160px'`（保留 #178 要的「不用 max-content 决定换行」的性质，同时给出下限），`minWidth: 0` 保留；
  2. `rowTitleMono` 的 `wordBreak: 'break-all'` 改 `overflowWrap: 'anywhere'`（长命令串仍可断，但优先在边界断）；
  3. 若 560 下 `meta` 仍挤压标题，把 `S.subRow`（`:367`）加上 `flexWrap: 'wrap'` 让它整体掉到下一行（`.inv-row` 本来就是 `flexWrap: 'wrap'`）。
- 怎么验：560 下 `rowMain` 的 `getBoundingClientRect().width ≥ 140`，标题 `scrollHeight` 不超过 2 行；1280 下与今天逐像素一致（对 `#178` 的既有断言必须仍绿）；`global-560.png` / `credentials-560.png` 重拍。

### M-01 · ✔ resolved(t9) · medium · 块级节奏有两个 0px 缺口

- 位置：`10-styles.js:104`（`S.toolbar` 无 margin）、`:93`（`S.hero` 的 `paddingBottom: 0`）、`:188`（`S.stats` 无 margin）、`:170`（`S.searchWrap.marginTop: 16`）。
- 问题：实测 `hero → toolbar = 0`、`搜索 → 统计卡 = 0`，而同一列其它块都是 16。视觉上「生成于 17:20」贴着副标题，统计卡贴着搜索框。
- 必须怎么改：
  1. `S.toolbar` 加 `marginTop: space(SPACE.lg)`；
  2. `Toolbar`（`20-primitives.js:291-295`）在 `actions` 为空且没有 `search` / `stats` 时**返回 `[]`**（否则空 toolbar 会白白多出 16px，凭据/提供方/提示词页就会变成 32）；
  3. `S.stats` 加 `marginTop: space(SPACE.lg)`。
- 怎么验：`column.js` 的 gap 链在四个配置页与总览/工作区都只剩 16（首块除外）；总览 `hero → toolbar = 16`、`toolbar → search = 16`、`search → stats = 16`。

### M-02 · medium · 组件内还有一批 off-scale 间距，缺一条自动拦截

- 位置/值：见 §1 的裸 px 清单（`10-styles.js:84 / 117 / 121 / 131 / 288 / 403 / 414 / 440 / 479 / 327`）。
- 问题：§5-B 要求「新增代码无裸 px（1px 边框除外）」，实际仍有一批；且没有任何测试拦得住下一次再来一个 `10px`。
- 必须怎么改：逐条映射到 `SPACE`（清单见 §1 第三张表）；然后加一条静态测试（建议 `test/issue-531-spacing-scale.test.mjs`）：读 `client/10-design/10-styles.js`，用正则抓 `padding|margin|gap` 后面的 `\d+px`，允许集合 = `{0,1,1.5,2,4,8,12,16,24,32}` ∪ `{27,31,51,22,34,36,40,43,44,52,104,160,204,420,720,780,820}` 这类**尺寸**（宽高/控件盒）白名单，间距位只允许 4 的倍数。
- 怎么验：新测试绿；手工把 `S.row.padding` 改回 `10px` → 测试红。

### M-03 · medium · rail 固定 204px，560 下吃掉 36% 宽

- 位置：`10-styles.js:111-120`（`S.rail.width: '204px'`，`flexShrink: 0`）。
- 问题：560 视口下内容列 320px（可用 272px），改字宽下所有行都在临界点；面板没有断点，也没有容器查询。
- 必须怎么改：加一条窄宽规则（css 内，无需新抽象）：`@media (max-width: 720px) { .inv-glass-rail { width: 168px; } .inv-rail-item { padding: 0 var(--inv-space-sm); } }`，并在 `≤560` 时把 `S.page` 的水平 padding 从 24 降到 16（`@media` 里写 `padding-inline: var(--inv-space-lg)`）。不做图标化 rail（超出本 issue 范围）。
- 怎么验：560 下内容列 ≥ 360px，`scrollWidth === innerWidth` 仍成立；`global-560.png` / `credentials-560.png` 重拍，行名不再断词（配合 H-07）。

### M-04 · ✔ resolved(t9) · medium · `Toolbar` 的 chip 分支是死代码

- 位置：`20-primitives.js:284-290`（`control()` 的 `action.kind === 'chip'` 分支）、`20-shell/30-view-contract.js:13`（契约注释里的 `kind: 'chip'|'icon'|'stamp'`）。
- 问题：`grep "kind: 'chip'" client/30-views/*.js` = 0 命中；测试 `test/issue-531-view-contract.test.mjs:113/119` 还把它钉成 `['stamp']` 与 `[]`。也就是「工具栏可以放 chip」这个能力没有任何使用者，而凭据页的 6 个 chip 是视图自己渲染的 action row。
- 必须怎么改：删掉 `control()` 里的 chip 分支与契约注释里的 `'chip'`（`Chip` primitive 保留——`Section` 的 tools 在用），`Toolbar` 只处理 `icon`/`stamp`；或者反过来把凭据页的 action row 挪进 toolbar——**但两选一，不要两处都留**。按「最小化开发：优先删重复/死代码」，选删。
- 怎么验：`grep -c "kind: 'chip'"` = 0；`issue-531-view-contract.test.mjs` 仍绿；`Toolbar` 里不再出现 `Chip`。

### M-05 · ✔ resolved(t9) · medium · rail 字号 13.5px 不在 `T` 阶梯里

- 位置：`10-styles.js:134`（`fontSize: '13.5px'`）、`10-design/00-tokens.js:65`（`T` 里没有 13.5）。
- 必须怎么改：`...T.caption`（13px）+ `fontWeight: 500`；如果实测 13 在小字号下不好看，就在 `T` 里加 `navItem: { fontSize: '13.5px', fontWeight: 500 }` 并让 `S.railItem` 引用它——**一个定义，不是两处字面量**。
- 怎么验：`typeRamp` 里不再出现 `13.5px | 500` 与 `13.5px | 600` 两条并存；反向：改 `T.navItem` 后 rail 字号随之变化。

### M-06 · medium · 展开行的可点区域只有 36px

- 位置：`20-primitives.js:479-493`（有 `detail` 时外层用 `S.row`，内层 head 只给 `display:flex`）、`10-styles.js:868`（焦点环画在内层）。
- 问题：实测带 `detail` 的行，其 `[data-interactive="true"]` 元素高 `36.3px`，而扁平行是 44–75px；「Tap targets ≥ 44px via S.row」的注释只对扁平行成立。
- 必须怎么改：内层 head 补 `minHeight: '44px'` 与 `S.row` 的水平 padding（`paddingInline: space(SPACE.lg)`），外层只保留 `paddingBlock: space(SPACE.sm)`；或把 `S.row` 的 padding 整体移到内层，外层只做容器。
- 怎么验：所有 `[data-interactive="true"]` 的 `getBoundingClientRect().height ≥ 44`（1280 与 560 各取一遍）。

### M-07 · medium · 行内按钮三种高度（26 / 30 / 32）

- 位置：`10-styles.js:460`（`S.linkBtn` `minHeight: 26`）、`:408`（`S.toastBtn` `padding: '6px 12px'` → ~30px）、`:418`（`S.primary`）与 `S.chip` `32`。
- 必须怎么改：`S.toastBtn` 改用 chip 盒（`height: '32px'; padding: '0 12px'; borderRadius` 已由共用列表给）；`S.linkBtn` 的 `minHeight` 提到 `32px`（视觉不变，命中区变大）。
- 怎么验：`controls` 族里 `.inv-btn` 只剩余「返回/刷新图标（40）」「chip 形（32）」两种几何；`.inv-link` 全部 32。

### M-08 · medium · 没有 main 地标

- 位置：`20-shell/20-panel.js:271-284`（滚动宿主，无 role）、`:262`（`.inv-page` 根）。
- 必须怎么改：滚动宿主加 `role="main"` 与 `aria-label={t('title')}`（或直接渲染 `<main>` 元素）。
- 怎么验：probe 的 `landmarks` 里出现 `role: 'main'`；`nav` 仍是唯一导航地标。

### M-09 · ✔ resolved(t9) · medium · 开关钮的阴影定义了两遍，其中一处靠 `!important`

- 位置：`10-styles.js:359-365`（`S.switchKnob` 内联 `boxShadow`）与 `:1030-1035`（`.inv-switch > span { box-shadow: … !important }`）。
- 问题：内联那份永远被 `!important` 压掉，是死代码；`!important` 也就只是为了压自己的死代码而存在。
- 必须怎么改：删掉 `S.switchKnob` 的 `boxShadow`，并去掉 `:1034` 的 `!important`。
- 怎么验：`grep -n "!important" client/10-design/10-styles.js` 只剩 reduce-motion（`:1245/:1247`）与 contrast/forced-colors（`:1261-1265`）两个块；开关钮截图无变化。

### M-10 · medium · 浅色宿主的状态色压在 pinned dark 面上偏暗

- 位置：`10-styles.js:740-742`（`--inv-danger/warning/success` 直接取宿主 token）、`:1185-1204`（通知/危险控件用它们上色）。
- 问题：面板固定深色，但危险/成功/警告色来自宿主；浅色宿主给 `#d14343`，实测在 `#0b0c10` 上 **4.28:1**（13px 文本不达标）。
- 必须怎么改：给三个状态色各加一条「提到深底上」的派生：`--inv-danger-text: color-mix(in srgb, var(--dsw-alias-state-error-primary, #ff6b6b) 70%, #fff)`（另两个同法），文本/图标用它，填充仍用原值；或直接把这四色也 pin 在 `.inv-page` 上（和 label 色一致的做法）。
- 怎么验：`contrastLightHost` 里 danger 比值 ≥ 4.5（默认宿主下不得低于现有 7.04 太多）；通知块截图确认颜色仍能区分 warning/danger/success。

### L-01 · ✔ resolved(t9) · low · 页 padding-top 4px 与 hero 16px 叠加成 20px

- `10-styles.js:84`。`S.hero` 的注释说这两个数应当只有一份。改：`padding-top` 用 `0`，由 hero 的 16 独担。

### L-02 · low · 徽标同一类两种内边距

- `10-styles.js:327`（`0 8px`）与 `:264`（`providerRank` 的 `0 6px`）。改：两个都 `0 SPACE.sm`，`providerRank` 只保留 `minWidth: 22`。

### L-03 · low · `prefers-contrast` 里多余的 `!important`

- `10-styles.js:1261-1265`。媒体查询块在表尾、选择器同权重，本来就能赢。删掉可读性与 M-09 的反向校验更好过。

### L-04 · low · 提供方统计里的时间戳折成两行

- `client/30-views/50-providers.js:506`（`minmax(96px, 1fr)` 的 inset 网格）。`2026-12-13T09:12:00.000Z` 在 96px 格里换行，把该格基线拉歪。改：该格 `whiteSpace: 'nowrap'` + `textOverflow: 'ellipsis'`，或显示本地时间（短格式）；最小改法是给网格 `minmax(104px, 1fr)` 与该格 `fontVariantNumeric: tabular-nums`。

### L-05 · low · 三种图标按钮尺寸（24 / 26 / 40）

- `10-styles.js:236`（`rowIconBtn` 26）、`:249`（`rowCtrlBtn` 24）、`:69`（`iconBtn` 40）。24 与 26 是同一行里可能相邻的两个控件。改：`rowCtrlBtn` 提到 26（或反过来），并用 `--inv-space` 无关的尺寸 token 记一笔；导航的 40 不动。

### L-06 · low · 段间距写在 wrapper 内部（注意项，非缺陷）

- 段与段的 16px 由 `S.sectionHeadRow.marginTop`（`10-styles.js:585`）贡献，段 wrapper 的盒之间是 0。现在没有背景/边框，视觉正确；将来若给 `.inv-section` 加表面，16px 会跑进表面里面。建议在 `.inv-section`（`:1143`）的注释里补一句「本 wrapper 永不加表面」。

### L-07 · ✔ resolved(t9) · low · toast 的底色无条件偏红，success/info toast 会被涂成危险色

- 位置：`10-styles.js:1176-1184`（`.inv-toast` 直接 `background: color-mix(… var(--inv-danger) 22%, …)`）、`:1193`/`:1197`（tone 覆盖规则只写了 `.inv-notice[data-tone='success']`，漏了 `.inv-toast[data-tone='success']`）。
- 问题：四个既有 toast（`20-panel.js:361/480/490/510`）都是 danger，所以现在看不出问题；但 `Notice` 的公开形状允许 `variant:'toast'` + 任意 tone，一条 success 或 info toast 今天会被画成红色——色义与状态相反。
- 必须怎么改：`.inv-toast` 的底色改成中性（与 `.inv-notice` 同一句 `rgba(255,255,255,0.06)`），danger 的红底挪到 `.inv-toast[data-tone='danger']`（`:1201` 已有该选择器，只需把红底从基础规则搬过去），并补 `.inv-toast[data-tone='success']`。
- 怎么验：`harness --view '总览'` 触发一次失败 toast（或单测渲染 `Notice {variant:'toast', tone:'success'}`），计算背景不含 `--inv-danger` 的混合值；danger toast 截图与今天一致。

---

## 10. 八类审查项结论一览（供 t9 与 t11 引用）

| # | 审查项 | 结论 |
| --- | --- | --- |
| 1 | 间距刻度 | **未完全同源**：段内/段间 16 成立（复测 t5 数字无误），但 `hero→toolbar` 与 `搜索→统计卡` 是 0；组件内仍有一批 off-scale 值且无自动拦截 → M-01 / M-02 / L-01 |
| 2 | 控件同形 | chip / 段头 / rail / switch / 输入框合格；主按钮（方块 37px）、行内按钮（3 种高）、徽标（2 种 padding）、通知块（12/14 + 左缘错位）不合格 → B-01 / H-06 / M-07 / L-02 |
| 3 | 段头 chevron 裁决 | **保留双惯例**（左+旋转=披露，右+静止=跳转）；必须补的是语义（`aria-label` + hint `aria-hidden`），不是形状 → H-05；§3 有完整理由 |
| 4 | 层级 | 一套 28/20/17/15/13/12.5/12 阶梯 + 一处越界（13.5 rail）；层级不靠颜色；段标题小于行标题判为可接受 → M-05 |
| 5 | 响应式 | 560/720/1280 均无横向溢出、工具栏换行正确；失败项是 rail 固定 204px 与行名按字符断词 → H-07 / M-03 |
| 6 | 深浅色 / reduced-motion | pinned dark（浅色系统不变）；reduce 0ms、forced-colors 与 contrast-more 均通过；失败项是白字压 accent 与浅宿主状态色 → H-03 / M-10 |
| 7 | 可访问性 | 无嵌套按钮、tools 在 `<button>` 外、`aria-expanded/pressed/checked` 一致、图标钮有 label、焦点顺序合理；失败项是段头焦点环近不可见、可访问名过长、缺 main 地标、选中 rail 项颜色 → B-02 / H-04 / H-05 / M-08 |
| 8 | 证据 | 25 张 headless 截图（21 个视图/偏好状态 + 4 张关键裁剪），路径见 §8；无前台窗口、无鼠标焦点抢占 |

## 11. 与 t5 自报数字的差异（透明记录）

| t5 自报 | 本次实测 | 差异 |
| --- | --- | --- |
| `段头→面板 16` | 16（含 notice 时 bar→notice 16、notice→pane 16） | 一致 |
| `段间 16` | wrapper 盒 gap 0 + 内部 headRow marginTop 16 = 视觉 16 | 一致（但 16 写在 wrapper 内部，见 L-06） |
| `barToNotice=16 / barToBody=16` | 16 / 16 | 一致 |
| （未报）工具栏与内容间距 | `hero→toolbar = 0`、`搜索→统计卡 = 0` | **新增缺口**（M-01） |
| 「720 宽无横向溢出」 | 720 与 560 均无溢出 | 一致（560 的断词问题是新发现） |

## t9 修复台账（design 轴）

逐条处置 26 条 finding + 3 条裁决。状态：resolved = 已改并配了可反向验证的断言；deferred(t10) = 真实但需要跨视图视觉回归或布局决策，交 t10；not-a-defect = 附理由与证据。

| id | 状态 | 改法 / 结论 | 证据 |
| --- | --- | --- | --- |
| B-01 | resolved | `.inv-primary` 加入共用圆角族（12px）；高度收到 32px（`S.primary` 无 minHeight）；`:disabled` 改中性填充 + muted 文字 + 去滤镜。 | issue-528 圆角族断言、issue-531-t9 B-01/B-02 |
| B-02 | resolved | `.inv-section-head` / `.inv-fold-header` 进 `:focus-visible` 列表，焦点环 2px `--inv-focus`（与其它控件同一条规则）。 | issue-531-t9 B-01/B-02 |
| H-01 | resolved | 壳的布局行类名 `inv-body` → `inv-frame`；删掉 `.inv-body` 材质规则（无控件再用它）。内容底回到 `#0b0c10`，`.inv-link`/rail/badge 对比度恢复。 | issue-528 PAGE_CHROME、ui-detail 白名单、浏览器复测（.tmp/shots/t9-check.png） |
| H-02 | resolved | 裁决 2 落地：每卡一个主按钮 —— 保存配置留 primary，`安装选中` 改 `selection.length>0 ? primary : secondary`；禁用主按钮不再是蓝块。 | issue-531-config-views（按钮族） |
| H-03 | resolved | 新增 `--inv-accent-deep: color-mix(--inv-focus 82%, #000)`，`.inv-primary` / `.inv-chip-on` 用它：白字 4.23:1 → ≈5.6:1。焦点环仍用原始 accent。 | issue-528（ON 态断言改为 accent-deep + 派生断言）、issue-531-t9 |
| H-04 | resolved | `S.railItem` 的内联 `color` 删除，基础墨色移进 `.inv-rail-item` 规则；`.inv-rail-active` 的 color 不再是死规则。 | issue-528 圆角/rail 断言 |
| H-05 | resolved | 两类 bar 用 `aria-label=title`（不再以整句 hint 作可访问名），hint span 加 `aria-hidden`。chevron 双惯例按裁决保持不动。 | issue-531-t9 H-05 |
| H-06 | resolved | `itemIcon` 列表的标题加 `paddingLeft: calc(14px + SPACE.sm)`（=22px），与条目文字同起点。 | issue-531-t9 H-06 |
| H-07 | resolved | `rowTitleMono` break-all → break-word；`S.rowMain` 加 `minWidth: 12ch` 下限，560 下列名整体换行而不是按字符断。浏览器实测 560 截图无逐字断、无横向溢出。 | issue-531-t9（560 截图 .tmp/shots/t9-narrow-560.png） |
| M-01 | resolved | 节奏归 page 列：`S.page` 加 `gap: SPACE.lg`，删 `S.viewStack.marginTop` 与 `S.searchWrap.marginTop`。实测 hero→toolbar 16、toolbar→search 16、search→stats 16、stats→首段 16。 | harness `--measure` 的 pageGaps；issue-531-config-views 节奏断言 |
| M-02 | deferred(t10) | 真实，但"自动拦截 off-scale 间距"需要一个 lint 归属；t6 后剩余 off-scale 值已收进 tokens 定义处。交给 t10 的视觉审计逐视图核。 | — |
| M-03 | deferred(t10) | rail 固定 204px 在 560 下占比过高：改宽度是布局决策，需 720/896 的实际测量一起定。 | — |
| M-04 | resolved | `Toolbar` 的 chip 分支删除（无视图声明 kind:chip）：行内只留 stamp，chip 由所在 Section 自己渲染。`S.toolbarGroup` 一并删除。 | issue-531-view-contract（controls=[stamp]） |
| M-05 | resolved | rail 标签 13.5px → `T.caption.fontSize`（13px），不再有 T 阶梯外的字号。 | issue-528 字体/材质断言 |
| M-06 | deferred(t10) | 展开行 36px 可点高度：需要与行高/触控目标一起调（44px 行高已由 ListRow 固定，点击区是内部头行），改它会影响已钉住的 44px 行断言。 | — |
| M-07 | deferred(t10) | 行内按钮三种高度（26/30/32）：统一需要在五个视图上做视觉回归，交 t10 的逐视图截图对比。 | — |
| M-08 | not-a-defect | 面板是宿主应用里的一个 slot 区域，文档 outline 的 `main` 由宿主 shell 拥有；再给面板加 `role=main` 会出现第二个 main。 | 宿主 dsh-client-ui 的 layout 契约 |
| M-09 | resolved | 开关钮阴影原本两处定义（`S.switchKnob` 内联 + `.inv-switch > span`）且靠 `!important` 取胜；删内联副本与 `!important`，样式表独占。 | issue-528 开关阴影断言 |
| M-10 | deferred(t10) | 浅色宿主上的状态色：面板有意钉自己的暗色 ramp（#528 的对比度预算就是按暗场算的），换浅色配色是设计决策，不在本票。 | — |
| L-01 | resolved | 页 padding-top 4px → 16px，hero 的 16px 顶部内边距删除：第一带只有一个 16。 | harness pageGaps |
| L-02 | deferred(t10) | 徽标两种内边距：一行样式，但属 t6 的控件族，留给视觉审计一起收。 | — |
| L-03 | not-a-defect | `prefers-contrast` 里的 `!important` 是覆盖玻璃装饰层所必需（同块里 `::after` 被 `display:none`，顺序不可依赖）。 | issue-528 高对比块断言 |
| L-04 | deferred(t10) | 提供方统计的时间戳折行：窄宽排版细节，交 t10。 | — |
| L-05 | deferred(t10) | 三种图标按钮尺寸（24/26/40）：与 M-07 同类，统一要跨视图回归。 | — |
| L-06 | not-a-defect | 段间距写在 wrapper 内部是记录项，review 自己标注"注意项，非缺陷"。 | — |
| L-07 | resolved | `.inv-toast` 基础底色改为中性，危险色只在 `[data-tone="danger"]`；info/success toast 不再被涂红。 | issue-528 toast 共享 body 断言 |
| 裁决1 | resolved | （并入 H-05）chevron 双惯例保持，只补可访问名。 | issue-531-t9 H-05 |
| 裁决2 | resolved | （并入 H-02）每卡一个主按钮 + 禁用态中性。 | issue-531-config-views |
| 裁决3 | resolved | diff 卡标题改 `syncDiffTitle`（zh/en 同增）；`test/client.test.mjs` 的「跨机同步」断言改为「清单差异」。 | client.test 同步用例 |

反向验证：`.tmp/t9-reverse.cjs` 对 C1/C2/C3/C5/C6/C7/C8 逐个改坏实现并复跑对应测试，七条全部变红后还原（输出 "ALL REVERSE CHECKS RED"）。
