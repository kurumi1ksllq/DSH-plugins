# issue-514: agency-agents 三段提示词注册方式修复 + 委派措辞冲突消除

## 背景

用户报告：agency-agents 插件从未在任务中被自动委派，模型只走 task-dispatcher 的
review 类角色委派（`delegate_role`），从不调用 `summon_expert`/`summon_experts`。

诊断结论：

1. **三段提示词未渲染**：`agency:discipline` / `agency:experts` / `agency:teams`
   三段用 `ctx.inject(['systemPrompt'], scope => scope.effect(() => scope.systemPrompt.section(...)))`
   注册。`ctx.inject` 创建的 fiber 的 `scope.effect` 注册的 section，其 disposer 绑在
   fiber 上；当 fiber 销毁时 section 被移除。而 task-dispatcher 用 `context()` 注册
   （不受 fiber 销毁影响），所以它的段落渲染了，agency 的三段没有。

2. **指令冲突**：task-dispatcher 的「自动委派编排」段落声称「角色化委派是给子 agent
   换专才视角的**唯一通路**」，而 agency 的纪律段说「需要具体领域专才时**优先
   `summon_expert`**」。两段冲突时，模型倾向跟随更强势的「唯一通路」措辞。

## 目标

1. agency 插件的三段提示词改用 `ctx.effect(() => ctx.systemPrompt.section(...))` 直接注册，
   与 dsh-persona / dsh-deep-ptc-mode 同款，section 生命周期与插件一致，不再因 fiber
   销毁而丢失。
2. task-dispatcher 的委派措辞不再声称「唯一通路」，改为承认 Agency 专家目录在场时
   领域专才优先走专家召唤，消除两段指令冲突。

## 边界

- 只改注册方式与措辞，不改三段的文本内容（纪律段条款、专家模式说明、团队段）。
- 不改 task-dispatcher 的工具注册逻辑（`role_search`/`delegate_role` 仍在）。
- 不改 agency 插件的工具注册逻辑（10 个专家工具仍在）。
- 不改宿主代码（`dsh-system-prompt`、`dsh-persona` 等）。

## 验收标准

1. `test/prompt-sections.test.mjs` 断言三段经 `ctx.effect` + `ctx.systemPrompt.section`
   直接注册，不再经 `ctx.inject` 包裹。
2. task-dispatcher 的 delegation-text 不再包含「唯一通路」措辞，且角色委派段落承认
   Agency 专家在场时优先走专家召唤。
3. 两个包的 `pnpm test` 全绿。
4. `pnpm verify` 通过（版本纪律：agency 1.4.3→1.4.4，dispatcher 0.9.5→0.9.6）。

## 裁剪

无。两个 ticket 均按 standard 档执行完整 TDD + 双轴 review。

## 变更

（实现中发现的调整在此记录）
