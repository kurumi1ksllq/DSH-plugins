# issue 501：#500 审查发现的收尾修复

## 背景

#500 合并后，独立审查代理（reviewer-500）对最终状态 `85b6126` 提出 7 条发现。逐条核验后，**6 条属实并采纳，1 条部分采纳**。

## 已核验属实的发现

| # | 发现 | 核验结果 |
|---|---|---|
| 1 | CHANGELOG/spec 仍写"保留 backdrop-filter""断言 blur/saturate""51/51" | ✅ 属实：CHANGELOG:1006 写"保留为加分"、1008 写"断言 blur/saturate"；spec:72 写"带 blur+saturate"；实测 52 条 |
| 2 | 内嵌块护栏测试是源码正则，无法反向验证 | ✅ 属实：把调用点复原成 `...S.card` 后测试仍绿 |
| 3 | 总览用例用 `inv-card` 认定玻璃卡，与 `insetCard`（也带 `inv-card`）语义冲突 | ✅ 属实 |
| 4 | `S.insetCard` 残留死属性 `backdropFilter:'none'`；`C.card` 成死 token | ✅ 属实：`C.card` 零引用 |
| 5 | `S.glassCard = S.card` 别名让三个名字共享同一可变对象 | ✅ 采纳（删别名） |
| 6 | `prefers-reduced-transparency` 兜底已无可降之物，且只作用于同步页 | ✅ 属实 |
| 7 | `assertGlassSurface` 正则太宽（`1px`/`inset`/`16px` 都能被无关写法满足） | ✅ 采纳（补量化） |

## 改动

1. **删 `glassCard` 别名**（问题 5）：`60-sync.js` 三处改用 `S.card`；注释说明"第二个名字只会制造两个 token 改同一对象"。
2. **`inv-inset` 语义分离**（问题 3）：两处内嵌块（`80-websearch.js:517`、`90-prompt.js:71`）的 `className` 从 `inv-card` 改为 `inv-inset`，于是 `inv-card` 精确表示"玻璃卡"，测试可区分。
3. **删死属性**（问题 4）：`S.insetCard` 去掉 `backdropFilter`/`WebkitBackdropFilter`（`S.card` 已无 backdrop-filter，它们不再是"清掉"而是不存在的属性）。
4. **`C.card` 删除**（问题 4）：`S.card` 改用 `C.text`/`C.base` 模板字符串表达，色值回到 `C` 层单源；`10-header.js` 删掉 `card` 键并注明理由。
5. **删 `prefers-reduced-transparency`**（问题 6）：卡片已无透明可降，且它只作用于同步页 3 张卡；`inv-glass-panel` 只留 transition。
6. **测试改造**（问题 2、3、7）：
   - 源码正则测试 → 渲染断言：导航到提示词视图，找 `inv-inset` 块，断言无 `boxShadow`/`border`/渐变/backdrop。**已实测反向验证**：把 `90-prompt.js` 复原成 `...S.card` + `inv-card` → 测试红（`got 0`）。
   - `assertGlassSurface` 补量化：渐变两端必须 2%/6%、描边 13%、外阴影 13% 与 40px 模糊。
   - `inv-inset` 加入 `NON_FOCUSABLE`（容器不可聚焦）。
7. **文档修正**（问题 1）：CHANGELOG 0.15.38 条目改为"不使用 backdrop-filter""断言**不得**使用""52/52"；spec #500 的轴1 裁决段重写。

## 不采纳

- 无。#501 采纳了全部 7 条。

## 验收

1. `inv-card` 只出现在玻璃卡上；`inv-inset` 只出现在内嵌块上。
2. 提示词视图的内嵌块无 `boxShadow`/`border`/渐变/backdrop —— 复原 bug 时测试红。
3. `assertGlassSurface` 的量化断言覆盖 2%/6%/13%/40px/16px。
4. `C.card` 不复存在；`S.card` 色值全部经 `C` 层。
5. 全量测试与基线一致（Windows 上 11 条环境性失败不计）。

## 分级

**standard**。改 6 个源文件 + 2 个测试 + 文档，有测试改造，走完整 dev-flow。

## 单线程理由

按可数条件本应拆分（≥3 文件），但这批改动是同一主题、同一组文件的连锁修改——测试数、类名、文档数字互相依赖（例如删别名会改测试计数、改标记会改文档描述），拆开并行会产生互相冲突的编辑。故单线程串行完成。

## 裁剪

无。
