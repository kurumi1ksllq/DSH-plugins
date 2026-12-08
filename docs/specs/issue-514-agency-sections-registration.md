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

双轴 review 后按发现调整（每条含理由）：

1. **测试改为锚定 disposer label**（轴1 P1、轴2 P1 共识）：原 `prompt-sections.test.mjs`
   用「往前 800 字符窗口命中 `ctx.effect(`」+「`ctx.inject` 出现次数为 0」两条断言。
   前者会被窗口内无关的 `ctx.effect`（`src/index.ts` 同文件里还有 5 处）蒙混，反向验证
   不成立；后者是次数断言，违反仓库硬规则。改为锚定各段唯一的 disposer label
   （`'agency:section:<kind>'`）并逐段验证注册形态，同时把 `src/index.ts` 纳入同一契约。
   反向验证已实测：把 `discipline` 改回 `ctx.inject` 包裹时，测试报
   `agency:discipline must not be wrapped in ctx.inject` 并变红。

2. **删掉「与 deep-ptc-mode 同款」的比喻**（轴2 P2，有源码证据）：
   `dsh-deep-ptc-mode/lib/governor-apply.mjs:823-830` 仍用 `ctx.inject`，与本次改动不是
   同款。注释与三份 CHANGELOG 改为只援引 `dsh-persona`（`dsh-persona/lib/index.js:36`
   确为 `ctx.effect(() => ctx.systemPrompt.section(...))`）。

3. **措辞测试统一 zh/en 口径**（轴2 P1）：原断言 zh 用 `summon_expert|Agency 专家`、
   en 用 `expert summoning`，两 locale 判定不同，只改一侧仍会绿。改为两 locale 同一组
   判定（工具名 `summon_expert` + 优先级动词 zh `优先` / en `prefer`），并收窄到含
   `delegate_role` 的那一条 bullet。

4. **测试文件头重写**（轴1 P3、轴2 P2）：原文仍宣称「必须经 ctx.inject 惰性注册」，
   与实现相反。改为记录 issue-391 → issue-514 的来龙去脉，并写明本测试**不覆盖**运行时
   渲染（lib 依赖链不在本仓测试环境）。

5. **措辞改动是边界内的措辞软化**（轴1 P2 部分采纳）：轴1 指出「若本会话挂有 Agency
   专家目录」是新增的模型侧探测要求。这里不降级：判定依据只有 `summon_expert` 是否在
   工具列表里，模型无需额外探测即可从自身工具表判断；且这正是消除冲突所需的措辞。
   但已在措辞里明确分支关系，并在 `role-routing.test.mjs` 用同一 bullet 收窄断言。

### 已知未验证项

- `dsh-task-dispatcher`、`dsh-task-graph`、`dsh-deep-ptc-mode` 三处仍用
  `ctx.inject(['systemPrompt'], scope => scope.effect(...))` 注册段落。本 issue 只处理
  agency 一段，**未验证**这三处是否同样丢段（其段落此前被观测为正常渲染，与「fiber 销毁
  即丢段」的假设并存，说明销毁条件可能与本会话的具体路径相关）。如需确认，另开 issue。
- 运行时是否真的渲染进系统提示词：需重启宿主后由实际会话观测，不在本仓测试环境覆盖。

