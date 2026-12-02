# dsh-task-graph:任务并行拆分插件开发方案

> 状态:**方案,未实施**。本文档是设计留档,不是现状描述;实施以独立 issue 为准。
> 来源:2026-12-02 调研(#472 讨论起点),证据基线见文末附录。

## 1. 目标与范围

给任意任务一条「拆 → 校验 → 排程 → 满并发执行 → 收结果」的完整链路,把宿主 workflow 引擎的并发能力包装成模型可自主调用的任务图工具。

**做**:自动拆解(结构化计划)、DAG 校验、按依赖波次驱动、结果回写与重试、状态查询。
**不做**(本期排除):UI 进度面板(P3 可选)、多 run 叠加超并发、跨仓库调度、成本核算。

核心思想:拆分上限由任务内部的依赖结构决定,不是"拆得越细越好"。目标是**把互不依赖的部分全部并行、把必须串行的部分压到最短**;完成时间的下限 = 依赖图最长链(关键路径),并发上限是任务结构决定的。

## 2. 现状盘点:已有什么,缺什么

| 组件 | 现状 | 位置 |
| --- | --- | --- |
| 并行执行引擎 | ✅ 完整存在 | dsh-tool-workflow lib/index.js:270(注册)+ dsh-workflow-ptc src/index.ts:109-143(引擎配置) |
| 委派通道 | ✅ `delegate_role` / `subagents.startActivation` | dsh-task-dispatcher role-tools.mjs:120-238 |
| 拆解纪律(提示词) | ✅ 开工三问 → 可数分档 | dsh-task-dispatcher delegation-text.mjs:56-69(systemPrompt.context 注入 index.js:26-45) |
| 平铺并发池 | ✅ `mapPool`(无依赖概念) | dsh-agency-agents-fork index.ts:202-232 |
| 任务依赖图(DAG) | ❌ 全仓零实现 | — |
| 自动拆解器(planner) | ❌ 零实现 | — |
| 带依赖的并行队列 | ❌ 零实现 | — |
| 任务图持久化/进度观测 | ❌ 零实现 | — |

仓库侧证据基线:main @ dd282cc(2026-12-02 检索)。四个「零实现」的检索口径:`git grep -riE "dag|topolog" -- packages`(排除 node_modules)零命中;`parallel|concurrent` 的命中仅为搜索提供方名、mapPool 并发池与提示词泛词,无依赖图/调度器/队列实现。

结论:**不造执行引擎**——宿主已有槽池并发、fatal/null 双轨、job 生命周期。插件只补前面的三层:拆(planner)、排(DAG store)、驱(driver)。

## 3. 必须遵守的宿主契约(实测证据)

以下断言全部来自对 DSH 安装版静态源码的调研(基线见附录);违反任何一条设计都会失效。

1. **并发天花板在引擎配置,不在脚本**:`maxConcurrentAgents` 默认 `min(16, cores-2)`(上限封顶 16),总量闸 `maxTotalAgents` 默认 1000,单次 `parallel()/pipeline()` items 闸 4096。想要更高并发只能改配置或叠加多个 run(dsh-workflow-ptc/src/index.ts:109-143;runtime.ts:169-172, :342-350)。
2. **脚本沙箱极窄**:无文件、无网络、无定时器,全局只有 `agent/parallel/pipeline/phase/log` + `args` 六个钩子;返回值必须纯 JSON;同步首片超时 5000ms,**整片无时钟**(`timeoutMs: null`)(dsh-workflow-ptc/src/runtime.ts:75-107, :126-139;dsh-tool-workflow host.ts:297)。
3. **失败双轨**:子代理自身跑完但 stopReason≠completed → 该 item 返回 `null`,不毁整段;provider 基建故障、schema 违例、超 caps → fatal `WorkflowError` 整脚本终止(dsh-workflow-ptc/src/runtime.ts:192-222;dsh-workflow/src/index.ts:127-153)。
4. **schema 是白名单子集**:仅 `type/oneOf/properties/required/additionalProperties/items/enum/const` + 注解;单 type、`required` ⊆ `properties`、`oneOf` ≥2 分支且不得与其它约束键同用、enum/const 仅标量;违例 fatal(dsh-tools/src/json-schema.ts:76-83, :200-223, :310-368)。
5. **`agent()` 只有 5 个 opts**:`label/phase/schema/provider/model`;未知键 fatal `UNSUPPORTED_OPTION`(dsh-workflow-ptc/src/runtime.ts:33, :253-258)。
6. **`workflowEngine` 服务可被插件 inject**:宿主 workflow 工具本身就是 `ctx.inject([tools, workflowEngine, systemPrompt])` 拿到引擎服务的,插件可走同一条注入面(dsh-tool-workflow/lib/index.js:63-65, :270)。**引擎是否接受 per-run 并发覆盖未验证**(P0 spike 确认,见 §8 R1)。
7. **持久化不能用 Session.append 自造事件类型**:未知事件缺 `ignorable: true` 会毁会话重开;`appendPluginRecord()` 仅限 DSH 实验包。插件自有状态放普通文件或 storage 服务(dsh-agent-preset/skills/dsh-doc/references/practices.md:21)。
8. **注册 API**(两个现有包已验证):`ctx.inject([...], scope)` + `ctx.tools.register(defineTool(...))` + `ctx.systemPrompt.section()`;manifest 走 `package.json` 的 `dsh.bundle.patch` + `toolNames`(dispatcher package.json:36-45)。

## 4. 架构:四层洋葱

```
第1层 拆解器(planner)      ← 新增:一个 LLM 工具,产出结构化计划
第2层 任务图(DAG store)    ← 新增:计划文件 + 校验 + 状态机
第3层 驱动器(driver)       ← 新增:把 DAG 编译成 workflow 脚本并后台启动
第0层 执行引擎(workflow)   ← 已存在:槽池并发 + 子代理 + null 容错 + job 生命周期
```

**关键架构决策:默认直连 `workflowEngine` 服务,而非走 `workflow` 工具**。契约 6 证明的只是注入面可行;per-run 并发覆盖是否可用未验证(§8 R1)——因此本决策是**条件式**的:P0 spike 证实 per-run 覆盖可行 → 直连引擎(并发数由本插件 Config 控制并传入引擎,不受宿主工具默认配置束缚,免费复用引擎全部既有能力与 `workflow/*` 事件观测面);不可行 → 按 R1 降级走 `workflow` 工具 + 引擎默认并发(此时须自行约束结果体积——工具面的 maxResultChars 截断不再天然生效)。

## 5. 数据结构:计划文件

路径 `<session工作区>/.plans/plan-<时间戳>.json`,插件自有状态、天然跨会话、可人工手改后直接 run_plan:

```json
{
  "version": 1,
  "id": "plan-20261202-163000",
  "goal": "用户原话",
  "createdAt": "2026-12-02T16:30:00+08:00",
  "units": [
    { "id": "u1", "title": "调研 A 模块", "prompt": "完整自包含指令…",
      "deps": [], "acceptance": "验收标准…", "schema": null,
      "status": "planned", "result": null, "retries": 0 }
  ],
  "waves": [ ["u1"], ["u2", "u3"] ],
  "runs": [ { "runId": "…", "startedAt": "…", "endedAt": null } ]
}
```

状态机:`planned → dispatched → running → done | failed`(failed = 子代理返回 null),`retries ≤ 2`。写入用原子写(临时文件 + rename),防半截状态。

**plan_task 输出 schema**(严格遵守契约 4 白名单):

```json
{ "type": "object", "required": ["units", "waves"],
  "properties": {
    "units": { "type": "array", "items": { "type": "object",
      "required": ["id", "prompt", "acceptance"],
      "properties": {
        "id": { "type": "string" },
        "title": { "type": "string" },
        "prompt": { "type": "string" },
        "deps": { "type": "array", "items": { "type": "string" } },
        "acceptance": { "type": "string" } } } },
    "waves": { "type": "array", "items": { "type": "array", "items": { "type": "string" } } } } }
```

## 6. 工具设计(三个)

| 工具 | 输入 | 行为 | 输出 |
| --- | --- | --- | --- |
| `plan_task` | `goal`(必填)、`maxUnits?` | 派拆解子代理(经引擎单发 `agent()`,带 §5 schema)→ 校验器把关 → 不合格把错误清单发回重拆(≤2 轮)→ 写计划文件 | `{planId, planPath, unitCount, waveCount, maxParallelism}` |
| `run_plan` | `planId`、`resume?` | 读计划 → 生成 workflow 脚本 → 后台 job 启动 → 记 runId | `{runId}` |
| `plan_status` | `planId` | 读计划文件 + 已回写结果 | 每单元状态表 + 失败清单 |

工具文案纪律(按宿主 tool-design 规范):参数规则写在参数上;描述行为不描述实现;输出有界,详情用 planPath 取。

## 7. 核心实现要点

### 7.1 校验器规则清单(纯代码,零 LLM,不合格打回)

1. deps 引用的 id 必须存在;
2. 依赖图无环(拓扑排序验证);
3. waves 与依赖一致:同波内互不依赖、每个单元的 deps 全在更早的波;
4. waves 覆盖全部 unit、无重复;
5. prompt/acceptance 非空且 prompt 长度 ≥ 阈值(防拆空壳);
6. 单元数 ≤ `maxUnits`(Config,默认 12);
7. 单元间若操作同一文件/资源 → 必须有依赖边(拆解器标注,校验器只查声明字段)。

### 7.2 拆解器 persona 要点

沿依赖边界切,切到"每单元可独立验收"为止;每单元「目标 + 输入 + 验收标准」三齐,子代理不许追问;输出保持紧凑(schema 约束体积,防撞 50k 结果上限);能并行的单元标同一波。

### 7.3 驱动器脚本骨架(生成进引擎,沙箱内合法——纯计算 + 钩子)

```js
const plan = args.plan;                       // 驱动器注入
const done = {}, failed = [];
for (const wave of plan.waves) {              // 同波 = 可满并发
  const ready = wave.filter(id => plan.units[id].deps.every(d => done[d]));
  const skip = wave.filter(id => !ready.includes(id));   // 前置失败 → 连带失败
  skip.forEach(id => failed.push(id));
  const results = await parallel(ready.map(id => () =>
    agent(buildPrompt(plan, id, done),        // 注入 deps 结果,每份截断 ≤2000 字符
          plan.units[id].schema ? { label: id, schema: plan.units[id].schema } : { label: id })));
  ready.forEach((id, i) => results[i] === null ? failed.push(id) : done[id] = results[i]);
}
return { done, failed };                      // 纯 JSON;job 完成后插件回写计划文件
```

引擎自动拿满 `maxConcurrentAgents` 个槽;下游子代理跑不满并发时,瓶颈在依赖结构与拆解质量,不在引擎。锚定两个数的关系:`maxUnits`(默认 12,拆分粒度闸)与引擎并发槽(`min(16, cores-2)`,契约 1)相互独立——12 < 16 意味着槽位永远不是瓶颈,不要把单元数上限当并发参数调。

### 7.4 结果回写与重试

- 订阅本 run 的 `workflow/agent-end` 或 job completion,把 `done/failed` 写回计划文件对应单元的 `status/result`——进度持久化,新会话可查 `plan_status`。
- `run_plan(resume)` 读文件里 failed 单元重新生成脚本:done 结果直接从文件注入,不重跑。

### 7.5 流程集成

`ctx.systemPrompt.section()` 注入一段路由规则:order 参照 dsh-task-dispatcher/index.js:27 的 `CONTEXT_ORDER = 21000`(它排在 20000 命令执行纪律段之后;实施时以该文件现值为准):「≥3 个可数独立单元或存在先后依赖 → `plan_task`;单点任务仍走既有委派通道」。不复制 dispatcher 纪律全文,只做路由指向。

## 8. 分期计划与验收

| 期 | 内容 | 验收标准 |
| --- | --- | --- |
| **P0 打通(≈1天)** | bundle 骨架 + 计划文件读写 + 手写计划跑通 run_plan→引擎→回写 | 3 单元 2 波手写计划真实执行:同波满并发、失败单元记 failed 不毁整段、状态文件正确更新;`workflowEngine` per-run 并发覆盖验证结论落盘 |
| **P1 拆解器(≈1天)** | planner persona + schema + 校验器 + 重拆循环 | 真实目标产出合法计划;构造 5 类坏计划(有环/坏引用/漏覆盖/空验收/超上限)全部被拦或修复;校验器单测全绿 |
| **P2 韧性(≈1天)** | resume 重试 + 结果回写 + 纪律段 + Config 全量暴露 | 失败单元 resume 后重跑成功;新会话能查旧计划状态;Config 改并发数实测生效 |
| **P3(可选)** | UI 进度面板(slot + workflow 事件流) | — |

每期走 dev-flow(issue → 分支 → TDD → PR);完工四件套 + 版本号提升。

## 9. 风险与对策

| # | 风险 | 对策 |
| --- | --- | --- |
| R1 | 引擎 start 是否接受 per-run 并发覆盖**未验证**(现有证据只见引擎级配置) | P0 第一件事做 spike;不行则降级走 `workflow` 工具,并发用引擎默认(min(16, cores-2)) |
| R2 | 50k 结果上限被大结果撞爆 | schema 约束子代理输出体积 + 驱动器注入 deps 时逐份截断 |
| R3 | 拆解质量差(伪并行/碎壳) | 校验器硬闸 + 重拆循环 + 计划文件可人工手改后直接 run_plan |
| R4 | 并行单元写同一文件互相踩 | 拆解纪律要求资源冲突必须标依赖边;校验器查声明字段 |
| R5 | 无整片时钟超时,个别子代理挂死拖住整个 run | 靠宿主 job 取消兜底;P2 加「单单元最大等待」提示,超时引导用户 job_kill |

## 10. 测试计划

- **单测**(node --test):校验器 7 条规则各有正反例;脚本生成器黄金样本对比;graph.js 原子写与状态迁移;反向验证(改坏实现测试要红)。
- **集成**:P0/P2 各一次真实引擎端到端(小目标 3 单元),记录实测并发数与耗时,写进 PR 描述。
- 禁测私有函数;只测工具公开行为与计划文件这一对外契约。

## 附录:证据基线

- **宿主行为断言(§3)**:来自 2026-12-02 对 DSH 安装版(`E:\DeepSeekHarness\resources\app.asar`,asar 内嵌 TS 源码)的静态源码调研,行号以当时安装版本为准,随 DSH 升级可能漂移;引用时以对应包最新源码复核。
- **仓库现状断言(§2)**:以 main @ dd282cc(2026-12-02)为基线,零实现结论附检索口径(见 §2 表下注)。
- **未验证项**(§8 R1 与 §3 契约 6 同源):引擎 start 是否接受 per-run 并发覆盖;其余 §3 契约均有源码行号证据。
