# issue #269 + #274 — 脱敏口径统一(inventory redact / snapshot / vault publicFields)

grade: standard

## 目标
单一脱敏口径,堵住五处不一致 + RegExp 注入 + URL userinfo 泄露。

## 变更范围
1. `packages/dsh-inventory/lib/redact.js`
   - `redactValue` depth>12:不再原样返回,改为对该子树整体打码(值为对象/数组时直接返回 `{ redacted: true, depth: 13 }` 标记?——采用最小做法:**超过深度上限的子树整体替换为 "<redacted:depth-limit>"**)。
   - `scanForSecrets` 补齐同样的深度处理与 env 块递归(scan 的数组/对象分支当前**没有传递 inEnvBlock**,且**无深度上限**——与 redact 不对称,这是 F2「死代码」的根因之一:数组元素的环境字符串根本不会被 env 规则扫到)。
   - `SAFE_ENV_VALUE`:去掉 `/i` 与 `{0,15}` 长度兜底放行(短凭据 16 字符内仅当全小写字母数字-_ 才放行;保留 URL/变量展开/数字/布尔等白名单)。
2. `packages/dsh-inventory/lib/inventory.js` `summarizeConfig`:URL 脱敏加 userinfo(`scheme://user:pass@host` → `scheme://<redacted>@host`)。
3. `packages/dsh-inventory/lib/plugin-tool-index.js`:工具名构造 RegExp 前先转义(复用 match-tools 的字符类,抽 `escapeRegExp` 共用)。
4. `packages/dsh-credential-vault/lib/resolve.js` `publicFields`:显式剔除 `secret`。

## 边界
- 不改 SECRET_PATTERNS 本体;不动 REDACTED 常量;不重构 scan/redact 为单一函数(保持两入口,但共享同一条 env 规则与深度策略)。
- 深度上限行为:超过上限的子树**不再扫描内容**,整体替换(安全优先于完整性)。
- 版本:`dsh-inventory` 0.14.9 → 0.15.0;`dsh-credential-vault` 0.6.6 → 0.6.7。

## 验收(全部反向验证)
- depth 13 的嵌套 secret 被打码(退回旧实现时红)。
- env 块内数组元素里的短凭据能被 scan 到(旧实现红)。
- `https://u:tok@h` 脱敏后不含 tok(旧实现红)。
- `publicFields` 结果不含 `secret` 键(旧实现红)。
- 工具名 `a(b`/`a[b`/`*` 时 buildPluginToolIndex 不抛错且归属推断仍工作(旧实现红)。
- scan 与 redact 报告集合一致:对同一文档,scan 报出的每条路径,redact 后对应值必为 REDACTED 或已脱敏字符串(属性式抽样用例)。

## 裁剪
双轴 review 保留(standard 档)。
