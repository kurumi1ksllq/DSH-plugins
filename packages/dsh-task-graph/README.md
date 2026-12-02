# dsh-task-graph

把宿主 workflow 引擎的并发能力包装成模型可自主调用的任务图工具,给任意任务一条
「拆 → 校验 → 排程 → 满并发执行 → 收结果」的完整链路。

核心思想:**拆分上限由任务内部的依赖结构决定,不是"拆得越细越好"**。目标是把互不依赖的
部分全部并行、把必须串行的部分压到最短;完成时间的下限 = 依赖图最长链(关键路径),
并发上限由任务结构决定。

## 三个工具

| 工具 | 输入 | 行为 | 输出 |
| --- | --- | --- | --- |
| `plan_task` | `goal`(必填)、`maxUnits?` | 派拆解子代理(经引擎单发 `agent()`,带 plan schema)→ 校验器把关 → 不合格把错误清单发回重拆(≤2 轮)→ 写计划文件 | `{planId, planPath, unitCount, waveCount, maxParallelism}` |
| `run_plan` | `planId`、`resume?` | 读计划 → 生成 workflow 驱动脚本 → 后台 job 启动 → 记 runId → 结果回写计划文件 | `{runId, jobId}` |
| `plan_status` | `planId` | 读计划文件 + 已回写结果 | 每单元状态表 + 失败清单 |

## 计划文件

路径 `<session工作区>/.plans/plan-<时间戳>.json`,插件自有状态、天然跨会话、可人工手改后直接
`run_plan`。结构见 `docs/plan-task-graph.md` §5。写入用原子写(临时文件 + rename),防半截状态。

单元状态机:`planned → dispatched → running → done | failed`(failed = 子代理返回 null),
`retries ≤ 2`。

## 架构:四层洋葱

```
第1层 拆解器(planner)      ← plan_task:一个 LLM 工具,产出结构化计划
第2层 任务图(DAG store)    ← 计划文件 + 校验器(7 条规则) + 状态机
第3层 驱动器(driver)       ← run_plan:把 DAG 编译成 workflow 脚本并后台启动
第0层 执行引擎(workflow)   ← 已存在:槽池并发 + 子代理 + null 容错 + job 生命周期
```

**不造执行引擎**——宿主已有槽池并发、fatal/null 双轨、job 生命周期。本插件只补前面的三层。

### 并发

引擎并发由引擎级 Config 决定(默认 `min(16, cores-2)`,上限封顶 16)。`WorkflowStartRequest`
**没有 per-run 并发覆盖字段**,所以本插件走引擎默认并发。`maxUnits`(默认 12)是拆分粒度闸,
与引擎并发槽相互独立——12 < 16 意味着槽位永远不是瓶颈,不要把单元数上限当并发参数调。

## 校验器(纯代码,零 LLM)

1. deps 引用的 id 必须存在;
2. 依赖图无环(拓扑排序验证);
3. waves 与依赖一致:同波内互不依赖、每个单元的 deps 全在更早的波;
4. waves 覆盖全部 unit、无重复;
5. prompt/acceptance 非空且 prompt 长度 ≥ 阈值(防拆空壳);
6. 单元数 ≤ `maxUnits`(默认 12);
7. 单元间若操作同一文件/资源 → 必须有依赖边(拆解器标注,校验器只查声明字段)。

## 流程集成

`ctx.systemPrompt.section()` 注入一段路由规则(order 21000,排在执行纪律段 20000 之后):
「≥3 个可数独立单元或存在先后依赖 → `plan_task`;单点任务仍走既有委派通道」。不复制
dispatcher 纪律全文,只做路由指向。

## 测试

```bash
pnpm --filter dsh-task-graph run test
```

校验器 7 条规则各有正反例;驱动器脚本生成器黄金样本对比;graph 原子写与状态迁移;
三个工具经 mock harness 端到端。禁测私有函数,只测公开行为与计划文件契约。
