# spec: 失速治理设置页跟随宿主语言(#362)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

设置页标题、分组、控件标签以及全部说明/按钮/提示使用宿主 locale 服务；
语言切换后随宿主重注册。不得再以 `navigator.language` 一次性定语言，也不得在渲染层保留中文硬编码。

## 2. 方案

`lib/client.js` 的 stall-governor 模块：

- `apply` 绑定 `ctx.locale.bind('stall-governor')`，并把双字典注册到宿主 locale 服务；
- 删除 `UI_LOCALE` / 模块级 `shell`；`pick(value, t)` 与 `localeOf(t)` 按绑定译者选语言；
- `StallGovernorPanel` / `Control` 接收 `t`，壳文案统一从 `SHELL.zh|en` 取；
- 把原先写死的双引擎说明、重新读取、配置缺失提示收进双字典（`dualEngine`/`reload`/`persistedMissing`）。

## 3. 边界

- 不改设置接口、schema、保存逻辑与任何检测行为；不改 deep-ptc 模块。
- 不在本 issue 处理 #364 的保存期间编辑问题。

## 4. 验收

1. 宿主 en → 面板标题 `Stall governor`；宿主 zh → `失速治理`（红：旧实现只认浏览器语言）。
2. 不再出现 `navigator.language`/`UI_LOCALE`；三处硬编码文案不在渲染层。
3. 双字典同时含上述三个位点；locale 注册命名空间为 `stall-governor`。
