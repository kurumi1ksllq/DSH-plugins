# issue-510 提供方 period-end 重置倒计时冻结

分级:trivial(客户端 1 处 tick 条件修正,接口不变)

## 问题(来源 UI 审查)
`packages/dsh-inventory/client/80-websearch.js`:
- `80-websearch.js:274` `ticking = providers.some((provider) => provider?.cooldown?.active === true)`,仅在冷却时启动 `setInterval` 更新 `now`(`80-websearch.js:275-279`)。
- 倒计时在 `80-websearch.js:512` 用 `providerResetText(t, selected.balance, selected, now)`。
- 触发:某提供方 `resetKind:'period-end'` 且无冷却时,`now` 停在挂载时刻,「重置」行的倒计时静止不跳动,与"活的倒计时"语义不符。

## 修法
`ticking` 条件扩展为:存在冷却,**或**存在 `resetKind:'period-end'` 且 `resetsAt` 为未来时刻的提供方。使倒计时期间也每秒更新 `now`。

## 验收
- 配置一个 `resetKind:'period-end'`、`resetsAt` 在未来、无冷却的提供方,断言倒计时每秒递减。
- 反向验证:把 `ticking` 改回只看 `cooldown.active`,断言倒计时静止(变红)。

## 变更点
仅客户端 tick 条件,无接口变更。
