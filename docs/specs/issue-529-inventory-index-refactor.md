# issue-529 · dsh-inventory/index.js 结构重构

grade: standard

## 目标

`packages/dsh-inventory/index.js` 现有 1665 行、约 60 个顶层函数平铺，快照聚合、路径与技能根、
全局开关、工作区分配、技能仓库、同步路由、插件更新路由全挤在一个文件里。本次只做**结构重构**：
按职责把实现拆进插件内部的单例模块，`index.js` 只留对外导出与路由表装配。

## 边界

- 不改任何 HTTP 路由名（`/inventory/*` 十条）、导出名、返回 payload 形状、状态码、错误文案。
- 不改 `client.js` 与 `client/` 分片，不改 `gate.js`、`lib/` 既有模块。
- 不改业务语义：快照缓存策略（15 s + 强制重建）、会话事件缓存、TTL、update 的 `performUpdate` 时序全部原样。
- 保持每条路由**原本**是否做 origin 校验的差异：更新两条路由保持不校验（既有行为），其余八条校验。

## 计划

新增模块（插件内部实现，不进 `exports`，不进 `files` 白名单之外的对外契约）：

| 文件 | 内容 |
| --- | --- |
| `lib/snapshot-service.js` | 快照聚合（rows / tools / skills / 会话实证）+ 模块级缓存 + `invalidateSnapshot` |
| `lib/skill-roots.js` | `skillRootsFor` / `globalSkillRoots` / `GLOBAL_SKILL_SOURCES` |
| `lib/host-env.js` | profile 目录解析、可写文件判断、patch 读取/目标选择、`pluginManager` 取用 |
| `lib/mcp-declaration.js` | 运行中 mcp-client 行 → 声明、已安装 MCP / 技能查找 |
| `lib/global-toggle.js` | 全局 MCP / 技能开关 |
| `lib/workspace-assign.js` | 工作区查找、分配/移除与链接修复 |
| `lib/vault-routes.js` | 技能仓库（vault）迁移 |
| `lib/plugin-update-routes.js` | 插件更新检查/执行 |
| `lib/sync-routes.js` | 同步状态/配置/预览/执行 |
| `lib/http-routes.js` | 路由描述表 + 统一注册器 + `readWorkspaceSkillQuery` 等请求解析 |

`index.js` 保留：`name`、`inject`、十一个 ROUTE 常量、`SYNC_STATUS_TTL_MS`、`apply()`、
提示词段落注册。

### 强制的行为护栏（重构前先写测试，红）

1. 路由注册顺序固定为 snapshot → workspace → global → vault → plugin-update ×2 → sync ×4，
   且全部 `kind: 'exact'`（`host-route.test.mjs` 用 `routes[0]` 当 snapshot）。
2. snapshot 路由：`?refresh=1` 才强制重建；两个连续请求共用缓存（用 `buildCount` 计数验证，不靠毫秒时钟）。
3. 带 request body 的路由必须先判方法再读 body（`on()` 与 `Symbol.asyncIterator` 两种读取握手都算）。
4. 两条更新路由的 origin 校验先于方法检查（跨源 GET 也是 403）；其余八条相反（跨源 GET 是 405）。

## 验收

- `pnpm test` 与 main 基线一致（基线自身有 11 条环境性失败：#290 权限位 ×2、skill-catalog CLI ×7、fleet 克隆 ×2；本次改动未新增失败）。
- `pnpm verify` 全绿（bump 版本号后）。
- `git diff main` 只含结构移动与 import 变化；`index.js` 行数显著下降。

## 变更

- 验收口径：原写「`pnpm test` 全绿」，实测 main 自身有 11 条环境性失败，改为「与 main 基线一致」。
- 路由数：原写「十一个」，实际是十条（`index.js` 旧注释写「three」，早已过时），已订正。
- 补登 `lib/vault-routes.js`：仓库迁移与工作区分配职责不同，单独成模块。
- 双轴 review 后：去掉 `plugin-update-routes` 里重复的 origin 校验（只留包装层一次）、
  删掉无人引用的 `ctxLoggerWarn`、把 8 条护栏补成有反向验证力（`routes.length` 全量断言、
  `buildCount` 计数、双读取握手、两条相反顺序的断言各一条）。

## 裁剪

- 不裁任何阶段。


