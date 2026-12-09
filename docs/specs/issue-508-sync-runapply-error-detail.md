# issue-508 同步安装/发布失败丢失服务端错误详情

分级:standard(客户端 1 处响应体读取顺序修正 + 1 个反向验证测试,接口不变)

## 问题(来源 UI 审查)
`packages/dsh-inventory/client/60-sync.js` 的 `runApply`:
- `60-sync.js:108` `const result = await response.json()` 无条件消费了响应体。
- `60-sync.js:109` 失败时 `throw new Error(await detailOf(response))`,而 `detailOf`(`60-sync.js:56-68`)再次调用 `response.json()`——body 已用尽,二次读取抛错被内部 `catch` 吞掉,回退成 `HTTP ${status}`。
- 对比同文件 `save()`(`60-sync.js:84`)不预消费 body,`detailOf` 正常;`runApply` 是此路径上唯一漏洞。

触发:安装/发布接口返回 500 + JSON `{error:"磁盘满"}` 时,面板只显示 `HTTP 500`,真实原因丢失,用户无从排查。

## 修法
`runApply` 先读一次 body,再据此判断成败与提取详情,不再对同一 response 二次 `.json()`。失败时用已读的 body 走 `detailOf` 的等价逻辑(读 `error` / `results[].error`),或让 `detailOf` 接收已解析的 body。

## 验收
- `packages/dsh-inventory/test/issue-508-sync-apply-error.test.mjs`:mock 安装接口返回 500 + JSON `{error:"boom"}`,断言面板错误文案含 `boom` 而非仅 `HTTP 500`。
- 反向验证:把 `runApply` 改回「先 `response.json()` 再 `detailOf(response)`」的旧序,断言变红。

## 审查裁决（独立视角复核后）

- **m1 200 + `{ok:false}` 无 error 时只剩 `HTTP 200`**：不改。PR 前即存在，属另一类问题（业务失败与解析失败不可区分），不在本 issue 范围；需要时另开 issue。
- **m2 `detailOf` 变 async 后部分分支不再 await**：不改，无实际影响。
- **n1 测试辅助函数与 client.test.mjs 重复约 130 行**：不改。`test/support/` 下无共享渲染模块，提取属独立重构，会扩大本 PR 范围。
- **n3 spec/CHANGELOG/测试里「磁盘满」与「boom」占位不一致**：不改，无功能影响。
- 已实测确认：真实 `Response` 二次 `json()` 抛 `TypeError`，与测试 mock 语义一致；body 为 JSON `null` 时 `parsed !== undefined` 正确复用，不与「未传」混淆。

## 变更点
仅客户端错误提取顺序,无接口变更。
