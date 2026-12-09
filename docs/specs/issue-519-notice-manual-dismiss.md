# issue-519 信息性提示缺少手动关闭途径

分级:standard(客户端 2 处提示增加关闭按钮,接口不变;超出 trivial 的 ≤1 文件门槛)

## 问题(来源 UI 审查)
两类信息性提示没有关闭按钮,且会被后续操作覆盖,用户想主动消除时无途径:

1. **`globalNotice`**(`packages/dsh-inventory/client/95-panel.js`):`95-panel.js:904` 渲染为纯文本 notice,无 dismiss 按钮(对比 `wsError`/`globalError`/`vaultError` 均有按钮,见 `95-panel.js:892/901/911`);`95-panel.js:115`(`runGlobalAction`)、`95-panel.js:161`(`runVaultAction`)在下次全局/仓库操作开始时 `setGlobalNotice('')`,用户未读即被清掉。

2. **提示词"已保存"提示**(`packages/dsh-inventory/client/90-prompt.js`):`90-prompt.js:57-63` 保存后 `status='saved'` 常驻,仅当用户再次输入(`90-prompt.js:94-100` `setStatus('idle')`)才消失,无按钮可清。

## 修法
- `globalNotice` 增加关闭按钮,点击 `setGlobalNotice('')`。
- 提示词"已保存"提示增加关闭按钮(或保存成功后定时消失 + 可手动关)。

## 验收
- `globalNotice` 出现时可手动点关闭消除,且不被下一次无关操作强制清掉(或清掉前可见)。
- 提示词保存后,提示可手动关闭。
- 反向验证:移除关闭按钮,断言提示无法手动消除(变红)。

## 变更点
仅客户端提示控件,无接口变更。

**与 #513 的分工**:dismiss(关闭按钮)控件归本 issue;#513 只调整自动清除的时长与策略,不重复实现关闭按钮。若两 issue 同期落地,以本 issue 的关闭控件为唯一实现。
