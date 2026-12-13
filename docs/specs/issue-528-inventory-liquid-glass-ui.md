# issue 528 — dsh-inventory 全量 UI 重构：液态玻璃（Liquid Glass）

- 分支：`issue-528-inventory-liquid-glass-ui`
- 分级：`standard`
- 影响包：`packages/dsh-inventory`（0.15.44 → 0.16.0）

## 1. 用户要什么

把「工具管理」面板（`dsh-inventory` 的浏览器半边）的 UI **完整重构一次**，
视觉语言换成液态玻璃，参考 `kurumi1ksllq/desktop-stack` 仓库的
`docs/GLASS.md` + `styles/liquid-glass.css`。

不是加一个卡片样式，是把整套面板皮肤换掉：背景、工具栏、导航栏、卡片、
列表行、控件状态、空/错/加载态、无障碍降级，全部按同一套玻璃 token 重画。

## 2. 现在是什么样

- 面板根 `.inv-page` 是宿主底色，卡片是**内联样式**画的「假玻璃」：
  渐变 + 13% 描边 + 内阴影 + 40px 投影，`backdrop-filter` 被显式禁用
  （issue #500 的结论：平底上没有东西可折，blur 只会让子控件发光）。
- 皮肤散在 `client/20-styles.js` 的 `S`（布局+表面混在一起）与
  `STYLES`（只有伪状态）。表面写内联 → 媒体查询/伪元素都用不了。
- 六个视图各自拼卡片，没有统一的层结构。

## 3. 目标结构（三层，不可省）

```
.inv-page      页面背景：aurora 渐变 + 网格（必须有明暗变化，否则玻璃=灰块）
  .inv-backdrop  纯装饰层（aria-hidden），给玻璃提供可折的纹理
  .inv-stage     filter: contrast(var(--inv-glass-contrast)) —— 对比度放大器
      .inv-nav   玻璃工具栏
      .inv-body
          .inv-rail   玻璃导航栏
          .inv-scroll 滚动宿主 → .inv-page 内容列
              .inv-glass.inv-card  … 每张卡片
```

四条原理照抄 `GLASS.md`，但**代码自写**（类名/令牌/结构与上游不同）：

1. `contrast()` 在**父层**（`.inv-stage`），不在 `.glass` 自己身上。
2. 五层 `inset` 阴影 = 玻璃厚度（两对斜对角硬/软 + 一圈内阴影）+ 外投影。
3. `::before` 内圈描边 + `blur(8px)` = 凹透镜暗边。
4. `::after` 45° 对角高光 + `blur(3px)`，`--inv-glass-taper` 控长度。

## 4. 关键取舍（都写进代码注释）

| 取舍 | 原因 |
|---|---|
| `--inv-glass-contrast: 1.55`（上游默认 3） | 3 会把所有文字夹到端点、把强调色挤没；1.55 既保留边缘放大，又不毁可读性。可按需调。 |
| 玻璃尺寸 `auto` | 上游坑 6：固定 `--glass-h` 会静默裁内容。卡片的 `::before` 改成 `inset: 7px` + `width/height: auto`。 |
| 卡片表面搬进 CSS（`.inv-glass`） | 伪元素、媒体查询、`prefers-contrast` 只能在样式表里；内联表面永远压过它们。 |
| `prefers-contrast` / `forced-colors` / `prefers-reduced-motion` / `prefers-reduced-transparency` 全部保留 | 上游 §6 的无障碍要求，一个不落。 |
| 装饰层 `pointer-events: none` | 坑 4：否则点不到玻璃里的控件。 |
| 不用 `transition: all` | 坑 5，且 `ui-detail` 测试禁止。 |
| 玻璃不写 `z-index`，只写 `isolation: isolate` | 坑 7：否则压住宿主的下拉/toast。 |

### 实测修正（跑过真浏览器才发现的）

1. **`filter` 会把 `.inv-stage` 变成 backdrop root**：装饰背景放在 stage **外面**时，
   每一块玻璃的 `backdrop-filter` 都采不到它——卡片直接变成纯白板（实拍对照：
   `.tmp/glass-nofilter.png` vs `.tmp/glass-light2.png`）。所以 aurora 必须挪进
   stage 里、`z-index: -1` 压在内容下面，整块场才既是「被放大的背景」又是
   「玻璃能采样的背景」。
2. **对比度必须跟背景亮度配套**：C=1.95 + 近白底会把整场夹到 1.0（全白），
   玻璃里什么颜色都不剩。定稿 C=1.75，并把页面底色改成中调色场
   （`accent 36% + base`，不是宿主白底），玻璃才有东西可折、白 rim 才看得见。
3. **暗色下 45° 高光要收**：白色 52% 的高光在暗底上是一层白雾，会把次要文字
   洗掉（`.tmp/glass-dark1.png` 实拍）。暗色令牌块把 sheen 降到 30%、
   rim 降到 62%、内阴影升到 62%。

4. **黑底（用户要求，对齐 DSH 配色）**：面板不再跟宿主主题走，改成固定的 DSH 暗色
   ramp（页面 `#0b0c10`、玻璃 6% 白、文字 `#f2f4f7`）。宿主别名在 `.inv-page` 上
   重新声明，所以写内联 `C.text` / `C.secondary` 的地方也一起落到暗色 ramp 上；
   强调色/状态色仍取宿主 token。黑底还有个副作用：对比度必须降到 1.35，
   否则低于 0.13 的像素全被夹成纯黑，网格与 aurora 整片消失。
5. **本机 `prefers-reduced-transparency: reduce` 是开着的**（Windows 透明效果关闭），
   玻璃会退成实心块。旧的退化值是 `page-bg 92%`，和黑底几乎同色 → 卡片糊成一片；
   改成比页面亮一档的实心填充，退化后仍读得出是「一块玻璃」。

6. **复核意见（2026-12-13）：只要控件是液态玻璃，背景干净**。撤掉装饰：
   `.inv-backdrop`（aurora + 55px 网格）、`.inv-stage`（`contrast()` 放大器）、
   页面渐变、`backdrop-filter`（玻璃/胶囊/搜索框）、`prefers-reduced-transparency`
   分支全部删除。背景 = 一层平色 `#0b0c10`，玻璃只保留在工具栏 / 导航栏 / 卡片上，
   靠 tint + 六层阴影 + 两个伪元素成材，不靠折背景。

定稿参数：tint 6% 白、`--inv-glass-sheen` 12%、`--inv-glass-rim` 55%，
页面平色 `#0b0c10`；无 contrast / brightness / backdrop-filter。
文字对平底实测：主文字 16.4:1、次要文字 6.3:1（WCAG AA 为 4.5:1）。
实拍：`.tmp/glass-flat.png`。

## 5. 视觉规格

- 圆角：卡片 22px、内嵌块 14px、胶囊 999px、工具栏 18px。
- 背景：**黑底**（`#0b0c10` → `#14161c`），叠三团宿主品牌色光斑 + 55px 网格。
  暗色 ramp 钉在 `.inv-page` 上（宿主别名就地重声明），强调色/状态色仍取宿主 token
  ——面板恒为 DSH 暗色，不跟宿主主题翻转。
- 文字：玻璃内走 `--inv-glass-text` / `--inv-glass-text-muted`
  （按 `c' = clamp(0.96·1.55·c − 0.28, 0, 1)` 校过，两档对底均 > 4.5:1）。
- 导航栏激活项：反色药丸（保留，是唯一在双主题都稳的选中态）。
- 行：44px 最小高度（测试锚点），细线分隔，悬停整行微亮。
- 状态胶囊/开关/搜索框：仍是控件自身的语义色，不进玻璃层（避免玻璃叠玻璃）。

## 6. 测试契约怎么改

旧的 `assertGlassSurface`（client.test.mjs）钉的是「内联假玻璃」：
禁止 `backdrop-filter`、要求内联 `linear-gradient` / 13% 描边 / 40px 投影 / 16px 圆角。
本次重构后**玻璃是样式表表面**，这条契约必须换成：

- 每张卡片带 `inv-glass`（+ `inv-card`），内联样式里**没有** surface 声明
  （background / border / boxShadow / borderRadius / backdropFilter）。
- 样式表里存在完整配方：`.inv-glass` 的 `backdrop-filter`、六层 `box-shadow`、
  `::before`（`blur(8px)`）、`::after`（45° + `--inv-glass-taper`）、
  `.inv-stage` 的 `filter: contrast(...)`、`.inv-page` 的渐变背景。
- 内嵌块（`inv-inset`）**不带** `inv-glass`：玻璃不叠玻璃。
- 无障碍：`prefers-contrast` 换硬边、`forced-colors` 退化成系统色、
  `prefers-reduced-motion` 关动效、装饰层 `pointer-events: none`。
- 反向验证：删掉 `.inv-stage` 的 contrast、删掉 `::after`、给卡片加回内联
  `backdropFilter`、把 `inv-inset` 换成 `inv-glass` —— 四条都要变红。

新增测试文件：`test/issue-528-liquid-glass.test.mjs`。

`ui-detail.test.mjs` 的 `NON_FOCUSABLE` 增加新装饰类（`inv-page` / `inv-backdrop` /
`inv-stage` / `inv-body` / `inv-glass` / `inv-glass-nav` / `inv-glass-rail`），
其余规则不动。

## 7. 验收

- `pnpm test`（inventory 全部 node --test）绿。
- `node scripts/build-inventory-client.mjs --check` 绿（artifact 与 parts 同步）。
- 版本 0.16.0；README / CHANGELOG 记一笔。

## 8. 不做的事

- 不改宿主 token、不改数据层、不动 `/inventory/*` 路由与快照结构。
- 不动侧边栏图标、不改文案键。
- 不引入任何运行时依赖、不引入上游 CSS 文件本体（只按文档重写配方）。
