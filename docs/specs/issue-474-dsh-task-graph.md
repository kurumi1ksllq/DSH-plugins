# issue-474:dsh-task-graph 并行任务拆分插件(实施)

- 日期:2026-12-02
- 级别:standard
- issue:#474
- 上游设计:`docs/plan-task-graph.md`(#472,已合并)

## 目标

按 `docs/plan-task-graph.md` 的方案,在仓库新增第九个 bundle `packages/dsh-task-graph`,
把宿主 workflow 引擎的并发能力包装成模型可自主调用的任务图工具,提供
「拆 → 校验 → 排程 → 满并发执行 → 收结果」的完整链路。

## 边界(做什么 / 不做什么)

**做**(对应方案 §1「做」与 §6 三个工具):

- `plan_task`:派拆解子代理(经引擎单发 `agent()` + §5 schema)→ 校验器把关 →
  不合格把错误清单发回重拆(≤2 轮)→ 写计划文件。
- `run_plan`:读计划 → 生成 workflow 驱动脚本 → 后台 job 启动 → 记 runId →
  结果回写计划文件。
- `plan_status`:读计划文件 + 已回写结果 → 每单元状态表 + 失败清单。
- DAG store:计划文件 + 校验器(7 条规则)+ 状态机(`planned→dispatched→running→done|failed`,
  `retries ≤ 2`)+ 原子写。
- 驱动器:把 DAG 编译成 workflow 脚本(§7.3 骨架),同波满并发、失败单元记 failed 不毁整段。
- 流程集成:`ctx.systemPrompt.section()` 注入一段路由规则(order 21000,排在执行纪律段之后)。

**不做**(方案 §1「不做」,本期排除):UI 进度面板(P3)、多 run 叠加超并发、跨仓库调度、成本核算。

## 关键架构决策(按方案 §4,以实测为准)

方案 §4 的决策是**条件式**的:P0 spike 证实引擎 `start()` 接受 per-run 并发覆盖 → 直连引擎;
不可行 → 降级走 `workflow` 工具 + 引擎默认并发。

**实测结论(本 issue 开工前对安装版源码复核,`dsh-workflow/src/runtime-types.ts`)**:
`WorkflowStartRequest` 只有 `script/meta/args/subagentProvider/maxTotalAgents/parent/signal`,
**没有 per-run 并发覆盖字段**。引擎并发由引擎级 Config(`maxConcurrentAgents`,默认
`min(16, cores-2)`)决定。因此走**降级分支**:插件直接 `ctx.workflowEngine.start()`(与
`workflow` 工具同一条注入面),并发用引擎默认值。`maxUnits`(默认 12)< 并发槽上限(16),
槽位永远不是瓶颈(方案 §7.3 已锚定该关系),故不需要 per-run 覆盖。

> 该结论同时关闭方案 §8 R1(风险已消解:不存在 per-run 覆盖,无需 spike,也无需为并发调参)。

## 数据结构

计划文件 `<session工作区>/.plans/plan-<时间戳>.json`,结构见方案 §5。
`plan_task` 输出 schema 严格按方案 §5(契约 4 白名单子集)。

## 验收

- 校验器 7 条规则各有正反例,单测全绿;构造 5 类坏计划(有环/坏引用/漏覆盖/空验收/超上限)
  全部被拦。
- 驱动器脚本生成器黄金样本对比;graph.js 原子写与状态迁移单测。
- 三个工具经 mock harness 端到端可跑:plan_task 产出合法计划并写文件;
  run_plan 生成脚本并启动(后台 job);plan_status 读回状态。
- 反向验证:改坏实现时测试变红。
- `pnpm test`、`pnpm verify` 全绿。
- 版本号提升 + CHANGELOG 条目;README/AGENTS 插件计数与 bundle 枚举同步更新。

## 裁剪

- 引擎端到端真实执行(P0/P2 集成)需要真实宿主 + 子代理 provider,本环境无可用 provider,
  故以 **mock harness 端到端**代替真实引擎执行,覆盖工具公开行为与计划文件契约;
  真实引擎路径的脚本生成与事件契约由黄金样本 + 源码复核保证。此裁剪写入 commit 信息。
- 双轴 review 照常执行(standard 档不裁)。

## 变更点(review 裁决,2026-12-03,PR #477)

双轴 review(轴1 对 spec / 轴2 对规范)报告后,由 agent 裁决,采纳项已修:

1. **状态机补 running 迁移**(轴1#1):spec §边界 要求 `planned→dispatched→running→done|failed`,
   原实现 `running` 是死状态。新增 `markRunning()`,`run_plan` 在引擎启动前把 dispatched 单元
   翻为 running,完成四段状态机。
2. **规则 7 端到端可达**(轴1#2):`PLAN_SCHEMA` 的 unit 加可选 `files` 数组,planner persona
   明确要求标注 `files`,校验器规则 7 据此在 `plan_task→校验` 链路上可触发(原仅测试手塞 `files` 才生效)。
3. **resume 参数生效**(轴1#3):驱动脚本按 `args.resume` 决定是否种子化已 done 结果;
   `resume:false` 重跑 done 单元,`resume:true` 复用。`run_plan` 把 `resume` 传入引擎 args。
4. **planId 路径穿越防护**(轴2#2):新增 `assertPlanId()`,白名单 `/^[a-z0-9][a-z0-9-]*$/`,
   `run_plan`/`plan_status` 在拼路径前校验,拒绝 `..`、`/`、`\`、盘符等越界输入。
5. **maxUnits 非法值兜底**(轴2#3):NaN/非正数回退默认值,避免 `units.length > NaN` 恒 false
   静默关闭规则 6。
6. **atomicWriteJson 临时文件测试补读目录断言**(轴2#4):真正验证不留 `.tmp-` 残留。
7. **CHANGELOG 测试文件数 6→7**(轴2#5):实为 7 个测试文件。
8. **prompt-injection-inventory 登记**(轴1#4):补 `dsh:task-graph-routing` 段行。
9. **bundle 计数对齐当前 main**(轴2#1):main 已合并 dsh-ecc(#392)为第 9 个 bundle,
   本 PR 合并后为第 10 个。README/AGENTS/CHANGELOG/根 package.json 计数改「十个」,
   序数「第十个」改「第十一个」;`test/docs-contract.test.mjs` 的 CN_DIGITS/words 映射补 10/11。
10. **ci.yml 行尾转 LF**(轴2 间接):rebase 后 `autocrlf` 还原为 CRLF,致 lockfile 守卫正则失配。

**不采纳(留理由):**

- **define-tool stand-in 类型透传**(轴2#7):原代码已用 `entry?.type ?? 'string'` 透传声明类型,
  reviewer 误报;仅补注释说明,无行为变更。
- **update-scheme 历史记录改写**(轴1#6/轴2#8):`docs-contract` 契约要求计数与 `packages/` 实况一致,
  改写是契约强制,非超范围。保留「调查当天是 8 个」的历史句,现状计数按契约更新。
- **engines.dsh 范围**(轴2#6):`^0.2.0` 与同仓 dispatcher/vault 等一致,`check-bundle-versions`
  的 `EXPECTED_DSH_RANGE` 也钉 `^0.2.0`;fork 的 `>=0.2.2-rc.2 <0.3.0-0` 是其专属,不构成本包不一致。
