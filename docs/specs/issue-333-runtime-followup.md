# spec: runtime/工具收尾（#333/#335/#336/#338 review 第二拨）

> 分级 **standard**（已合并改动的 review 跟进）。

## 1. 目标

- `CONFIG_EMPTY` 的错误文案与条件一致（现在只表示「配置里没有任何 provider 行」）。
- 对**本来已启用**的行点「启用」不再写持久强制覆盖（避免手改回 `enabled:false` 后仍被强制开）。
- `#335`/`#336` 的断言锚定成功态（`status: 'ok'`，并校验数值），不再只断言「不是某个坏状态」。
- `asar-get.cjs` 拒绝越界 header 大小、校验短读、关闭 fd；`asar-files.mjs` 删除从未使用的 `base`。

## 2. 方案

- `lib/core.mjs`：文案改 `no providers in config`。
- `lib/runtime.mjs`：`setEnabled(runtime, id, enabled, { configEnabled })`——仅当配置行 `enabled:false` 时写强制开，
  否则清掉该覆盖；`index.js` 从 `readRawProviders()` 取该行的配置值传入。
- `test/issue-335-*`、`test/issue-336-*`：断言 `status === 'ok'`（#336 另断言 `remaining === 7`）。
- `tools/asar-get.cjs`：`headerSize` 必须 ≤ 文件大小−16；`readSync` 返回不足即报错；各出口 `closeSync`。
- `tools/asar-files.mjs`：删未使用的 `base`（它不读数据区）。

## 3. 边界

- 不改调度语义、`applyRuntime` 默认过滤、快照的 `keepConfigDisabled` 行为。
- 不改浏览/搜索适配器、余额请求形态、asar 的路径遍历与输出格式。

## 4. 验收

1. 只有禁用行的配置不再报「no enabled providers」；空配置报 `no providers in config`。
2. 对已启用行 `setEnabled(...,true,{configEnabled:true})` → `enabled` 覆盖表保持空；
   对配置禁用行 → 写入强制开（#333 用例改传 `configEnabled`）。
3. `#335` 三种非法超时后 `status === 'ok'`；`#336` keyOptional 空 key → `ok` 且 `remaining === 7`。
4. 恶意 header（2 GiB 声明）→ 退出码 1、消息 `invalid asar header size`，不分配该内存。
5. websearch 包内测试全绿（70 条）。
