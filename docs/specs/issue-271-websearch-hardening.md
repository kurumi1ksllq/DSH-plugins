# issue #271 — websearch 冷却串行化/模板美元注入/AUTH_RE 过宽/retryAfter 上限/负余额

grade: standard

## 变更范围(packages/dsh-websearch-failover)
1. **冷却读改写串行化(F1)**:search 内的成功清理、失败写入、clearCooldown 与并发搜索互相覆盖。修法:core.mjs 的 search 用「锁内重读」模式成本高(search 是长网络操作,全程持锁会阻塞并发搜索)——采用 issue-232 已有方案的对称面:把 state 文件的每次写入改为**读-合并-写**(writeState 前先 readState 磁盘最新值,把本次变更集合并进去),消除丢失更新;clearCooldown 同法。
2. **模板美元注入(F2)**:core.mjs:438 的 replaceAll 与 balance.mjs fillTemplate 改回调式 replace;抽共用 `fillTemplateVars(template, vars)`(lib/template.mjs)。
3. **AUTH_RE 过宽(F3)**:正文关键词只在 401/403 状态路径生效;5xx 正文不再升级成 auth。
4. **retryAfter 上限(F4)**:parseRetryAfter 结果 clamp 到 86400s(与 auth 冷却同上限)。
5. **normalizeBalance 负值(R15 F2)**:remaining 为负 clamp 到 0。

## 边界
- 不改适配器结构、不动 runtime.mjs 的 mutex 语义(stats 仍走 refreshMutex)。
- state 写入仍「advisory,不因写失败而 fail 搜索」。
- 版本:dsh-websearch-failover 0.6.2 → 0.7.0。

## 验收(反向验证)
- 并发 clearCooldown 后冷却不得复活(丢失更新用例)。
- 模板含 `$&`/`$'` 时原样输出,不注入。
- 500 + "authentication failed" 正文不判 auth;401 + 正文判 auth。
- `retry_after: 999999999` 被夹到 86400。
- 负 remaining 不出现。

## 裁剪
双轴 review 保留。
