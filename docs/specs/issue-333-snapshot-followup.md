# spec: 快照必须列出配置禁用行(#333 review 收尾)

> 分级 **standard**(已合并改动的 review 跟进)。

## 1. 目标

面板的唯一数据源是 `/state` 的 `providers`。配置里 `enabled:false` 的行必须仍出现在该列表里
(`enabled:false`),用户才有开关可以打开它——这正是 #333 要兑现的「一键启用」。
调度路径仍按「配置禁用且未强制开 → 不参与搜索」过滤。

## 2. 方案

- `lib/runtime.mjs` `applyRuntime` 增加第三参数 `{ keepConfigDisabled }`:为真时保留配置禁用行(仅快照用)。
- `index.js` `snapshot()` 传 `{ keepConfigDisabled: true }`;`available()`/搜索路径不传。
- 同批补 #338 的对齐头长度用例(review P4)。

## 3. 边界

- 不改调度语义、`enabled` 覆盖语义与排序。
- 不改面板渲染代码。

## 4. 验收

1. 配置含 `enabled:false` 的行:启动后 `GET /state` 的 `providers` 里能看到它且 `enabled === false`
   (红:上一版直接不返回该行)。
2. `POST /enable {enabled:true}` 后同一行 `enabled === true`。
3. `applyRuntime` 默认(调度)仍排除该行(既有 #333 用例)。
4. #338 增加「header 长度整除 4」用例,读出内容一致。
