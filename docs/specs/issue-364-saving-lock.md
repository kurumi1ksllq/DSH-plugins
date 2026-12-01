# spec: 保存期间锁定控件与重新读取(#364)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

点击「保存并即时生效」后请求在途期间：所有控件不可编辑、「重新读取」不可用、重复保存不会并发；
响应返回时只把服务端结果写回未被后续修改的草稿，绝不用过期响应静默覆盖用户输入。

## 2. 方案

`lib/client.js` 失速治理面板：

- `Control` 接收 `disabled`，boolean/number/select/multi-select/text 全部透传；
- `renderRow` 传 `disabled: saving`，`onChange` 在 `savingRef` 为真时直接忽略；
- `persist` 用 `savingRef` 幂等上锁并保存提交快照；响应仅在草稿仍等于该快照时覆盖；
- 「重新读取」按钮 `disabled: saving`，`load()` 在保存中直接返回；
- 读请求代际号：保存开始使所有在途 GET 失效，迟到的旧响应不得覆盖新值；
- 草稿版本号：响应只在版本未变时写回（不用闭包里的旧 draft 自比自）。

## 3. 边界

- 不改设置 API/schema/检测行为；不改 deep-ptc 模块。
- 不做逐键合并；并发修改被拒绝而非静默丢弃（控件已禁用）。

## 4. 验收

1. 保存中全部 input/select、保存按钮、重新读取均 disabled（红：旧实现仅保存按钮禁用）。
2. 保存中修改与重复保存无效；迟到的旧 GET 响应不能覆盖已保存的新值。
3. 保存失败保留草稿并解锁。
