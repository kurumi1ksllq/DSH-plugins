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
