# #475 — websearch-failover 装上即生效（auto-activate）

## 需求

用户要求：这个搜索插件以后**一装上就自动接管 `web_search`**，不用再手动改 profile 配置；**卸载后自动还原**。

## 分级

**standard**（改 3 个文件 + 新增 1 个测试文件，行为契约变化：provider 声明式可用性语义翻转）。

## 方案

两层：

1. **接线进 bundle patch**（装上=生效，卸载=还原的机制层）：
   在 `packages/dsh-websearch-failover/cordis.patch.yml` 追加一段带注释的 `- id: web` 覆盖行，写
   `searchProvider: websearch-failover` + `fetchProvider: http`（base 的默认值原样保留，因为 patch 是整块替换 config）。
   Bundle patch 在 base 之后、profile patch 之前应用；本机 profile patch 没有 `web` 行，不会被打架。
   卸载/停用 bundle 时这层自动消失，`web` 行回到官方默认（按模型路由选官方搜索），搜索不坏。

2. **兜底在 provider 内部**（插件没配好时退回官方，搜索结果不缺）：
   - `available()` 翻转为**声明式可用**（默认 true）。这一步没有替代方案——宿主 `dsh-web` 对已配置 id 的处理是
     `available()===false → WEB_PROVIDER_CONFIGURED_UNAVAILABLE`（结构化错误冒泡），没有自动退路；
     声明可用后宿主会真正调用我们，才有机会在 `search()` 内做退路。
   - `search()` 在自家引擎抛错且错误**不属于请求中断（ABORTED）或查询为空（BAD_QUERY）**时，按宿主同款路由偏好转交官方提供方
     （DeepSeek 模型路由 → `deepseek-official`；其它路由/未知名 → `deepseek-search-api`），并返回官方结果 + `fallback: true`。
   - 官方也不可用时，冒泡原始错误（保留现有 ALL_FAILED 指引文案）。
   - 新增 `searchViaOfficial()` 方法（不可导出内部状态，只能通过公开 `search` 行为验证）。

## 边界

- 只动 `packages/dsh-websearch-failover/`（yml + index.js）+ 新增测试文件 + README/CHANGELOG/版本号。
- 不动 base / web-app / 宿主，不加运行时依赖。
- 用户侧可选关闭：profile 的 `web.searchProvider` 显式写别的 id 即可压过我们（bundle patch 之下，profile patch 后生效）。

## 变更点

（无——方案与开工时一致。）

## 验收标准

1. yml 合法：顶层仍是**单元素**数组（一条 `insert` 项 + 一条 `web` 覆盖 = 顶层两项 → 允许；契约是"顶层是数组"）。
2. `pnpm test`（含新增 `test/issue-475-auto-activate.test.mjs`）全绿。
3. `pnpm verify` 全绿（bundle 结构、版本纪律）。
4. 新测试能反向验证：把 yml 的 `searchProvider` 行删掉 → 测试变红；把 `available()` 改回真值检查 → 测试变红。

## 兼容性约束

`searchViaOfficial` 通过 `ctx.web.searchProviders?.get?.(id)` 读取宿主 `dsh-web` `WebRuntime` 的 `searchProviders` 注册表。该字段在宿主源码中以 TypeScript `private` 声明（编译后为普通属性，当前可读）。宿主升级若将其改为真私有或改名，optional chaining 会让兜底**静默失效**（回落原始 ALL_FAILED，行为不劣化但无测试能发现）。登记此约束：升级宿主时需复核该字段可读性，或迁到公开面（如 `listProviders`）。

## 裁剪

无裁剪。standard 档全流程：红绿循环 → 全量测试 → verify → push → PR → CI → 双轴 review → merge 闸。
