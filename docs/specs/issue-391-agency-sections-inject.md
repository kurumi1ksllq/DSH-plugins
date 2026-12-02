# issue-391 agency-agents 三段注入段未生效（section 直调改为 inject 注册）

## 背景（根因，2026-12-02 会话实测）

用户现象：装了 dsh-agency-agents-fork 后，agent 不会"自动理解问题并分配给对应专家"；
对比 drawai 插件（技能/工具描述常驻上下文，触发词命中即用）差距明显。

实测证据（root 会话，desktop profile，宿主 0.2.2-rc.5）：

- 10 个专家工具（summon_expert/summon_experts/list_experts/summon_expert_team/
  get_expert_team/list_expert_teams/propose_custom_expert/propose_expert_team/
  open_custom_expert_editor/open_expert_team_editor）全部在场；
- 三段提示词 `agency:discipline`(116) / `agency:experts`(117) / `agency:teams`(118)
  一个字都没进上下文；
- 在场的注入段全部走 `ctx.inject(['systemPrompt'], …)` 惰性注册（deep-ptc ⓪、
  dispatcher、dev-flow、vault），缺席的恰是走**裸调** `ctx.systemPrompt.section(…)`
  的 fork 三段；
- mock 复现：apply 在 `systemPrompt` 服务未就绪时，于 10 个工具注册完成之后抛
  `Cannot read properties of undefined (reading 'section')`——失败形态与实况吻合
  （先工具、后段落）。**未验证**：宿主不落运行日志，报错栈未能直接观测。

## 变更

1. **A（根因修复）**：`src/index.ts` 三处 `ctx.systemPrompt.section({…})` 改为
   `ctx.inject(['systemPrompt'], (scope) => { scope.effect(() => scope.systemPrompt.section({…}), 'agency:section:<名>') })`
   ——与 dispatcher/deep-ptc 同款惰性注册，消除服务未就绪时序风险。
2. **B（纪律冲突）**：`src/dispatch-discipline.ts` 纪律段新增「工具优先级」条款：
   领域专才优先 `summon_expert`；`delegate_role` 仅用于无对应专家或需继承完整工具
   组合的场合；用户点名专家立即召唤。用户报告"自动分配给对应专家"缺失，此条款
   直接对齐该目标。
3. **lib 同步**：构建工具（tsdown）不在本仓 devDeps（上游裁剪），lib/src-CPtSZfTc.js
   为已入库构建产物，按同样语义手工补丁，保持 src ↔ lib 一致。未来重新构建时
   本补丁语义与源码一致，不会丢失。

## 分级与裁剪

- grade: **standard**（跨 src/lib/测试/版本 7 文件）。
- 不拆子代理：src 与 lib 补丁是同一逻辑改动的两面，字节级强耦合，拆分交接成本
  大于收益；review 仍按双轴并行执行（不裁）。

## tickets

1. 契约测试 `test/prompt-sections.test.mjs`（先红）
2. A：src/index.ts 三段包 inject
3. B：纪律段「工具优先级」条款
4. lib chunk 同步补丁（A+B）
5. 版本 1.4.2 + 根/包 CHANGELOG
6. 全量四件套（pnpm test / pnpm verify）
7. PR + CI + 双轴 review

## 验收

- 新测试红→绿；`pnpm test` / `pnpm verify` 全绿；
- CI 绿、双轴 review 收尾；
- 用户重启宿主后，问一句"设计个界面"，agent 应主动 `list_experts` 并召唤对应专家。
