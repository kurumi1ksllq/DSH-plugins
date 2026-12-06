# issue 499：工具管理面板·仓库管理页按 ui-kit 液态玻璃设计重做

## 背景

用户要求：参照 [kurumi1ksllq/ui-kit](https://github.com/kurumi1ksllq/ui-kit) 的 UI 设计，把当前插件（dsh-inventory）的仓库管理页面改一次。

ui-kit 的设计语言（从仓库源码 `src/styles/tokens.css`、`src/styles/themes/neutral.css`、`src/glass/liquid-glass.tsx` 读出）：

- **液态玻璃面板**：`backdrop-filter: blur() saturate()` + 半透明底色 + 细描边，内容在面板后若隐若现
- **弹簧物理动效**：标准过渡用 `cubic-bezier(0.16, 1, 0.3, 1)`（ease-out 带回弹），按压用 `cubic-bezier(0.34, 1.4, 0.64, 1)`（超调）
- **圆角 token**：6px（小控件）/ 10px（按钮、输入）/ 16px（卡片）
- **中性 oklch 色板**：背景、前景、卡片、描边、强调色均为 oklch 中性色
- **按压反馈**：`transform: scale(0.96)`，带 `transition-property` 显式声明

当前插件的"仓库管理页面"是 `dsh-inventory` 面板的**跨机同步视图**（`SyncPanel`，`client/60-sync.js`）：配置清单仓库地址、查看差异、安装/发布。

## 目标

把 `SyncPanel` 的视觉从当前"实底卡片 + hairline 分隔"改造成 ui-kit 的"液态玻璃面板"风格，功能逻辑、路由、API 调用、交互行为全部不变。

## 边界

- **只改 `SyncPanel`**（`client/60-sync.js`）及其用到的样式 token（`client/20-styles.js` 中新增玻璃面板相关样式）。
- **不改**：路由常量、API 调用、状态管理、i18n 文案、`CredentialVault`、`WorkspaceList/Detail`、provider 面板等其他页面。
- **不改**：`C` 颜色 token 的语义（保持 `var(--dsw-alias-*)` 引用，玻璃效果通过 `backdrop-filter` + 半透明背景实现，不替换主题变量）。
- **不改**：现有无障碍属性（`role`、`aria-*`、`tabIndex`、`role="alert"`/`role="status"`）。

## 验收标准

1. SyncPanel 的三个卡片（配置卡、差异卡、操作卡）渲染为液态玻璃面板：带 `backdrop-filter: blur + saturate`、半透明背景、细描边。
2. 按钮/输入/选择框的圆角对齐 ui-kit token：卡片 16px、控件 10px。
3. 按钮按压反馈用 `scale(0.96)`，过渡用弹簧曲线。
4. 新增样式不破坏现有测试：`pnpm test` 全绿。
5. 新增一个测试，断言 SyncPanel 渲染出玻璃面板类名（如 `inv-glass`），且功能元素（配置表单、差异行、操作按钮）仍在。

## 分级

**standard**。改 2 个文件（`20-styles.js` + `60-sync.js`），有新增测试，走完整 dev-flow。

## 裁剪

无。
