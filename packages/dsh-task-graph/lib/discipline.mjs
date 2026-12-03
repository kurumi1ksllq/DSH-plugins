// dsh-task-graph -- the systemPrompt routing section.
//
// A single section (order 21080, after the exec-discipline block at 20000,
// clear of the dispatcher's 21000 / dev-flow's 21050 / skill-surface's 21100)
// that points countable multi-unit tasks at the task graph and leaves single
// point tasks on the existing delegation channel. It does not duplicate the
// dispatcher's discipline text -- only the routing pointer (docs/plan-task-graph.md §7.5).

/** Section name and placement. */
export const ROUTING_SECTION_NAME = 'dsh:task-graph-routing'
export const ROUTING_SECTION_ORDER = 21080

/** The routing rule text. */
export function renderRoutingSection() {
  return [
    '## 任务图并行拆分(dsh-task-graph)',
    '',
    '当一个任务可拆成 ≥3 个可数独立单元,或单元之间存在先后依赖时,用任务图工具拆成计划再满并发执行:',
    '- `plan_task({goal, maxUnits?})`:把目标拆成带依赖波次的单元计划,写入计划文件,返回 planId。',
    '- `run_plan({planId, resume?})`:按波次满并发执行计划;同波单元并行,失败单元记 failed 不毁整段;`resume` 只重跑未完成单元。',
    '- `plan_status({planId})`:读计划文件,返回每单元状态表与失败清单,新会话也能查。',
    '单点任务(一个单元就够)仍走既有委派通道,不必拆。',
  ].join('\n')
}
