// dsh-task-graph -- the planner: persona, prompt builder, and the single-agent
// script that produces a plan.
//
// plan_task runs ONE planner subagent through the workflow engine with the
// PLAN_SCHEMA attached, so the engine validates the shape before the plugin's
// own seven-rule validator sees it. An invalid plan is fed back with its error
// list for at most two re-splits.

import { PLAN_SCHEMA } from './plan-schema.mjs'

/** The planner persona (docs/plan-task-graph.md §7.2). */
export const PLANNER_PERSONA = `你是任务拆解器。把用户的目标沿依赖边界拆成一组可独立验收的工作单元,并给出依赖波次。

拆解纪律:
- 沿依赖边界切,切到"每单元可独立验收"为止;不要为拆而拆。
- 每个单元必须三齐:目标(prompt,自包含完整指令)、输入、验收标准(acceptance)。子代理拿到单元后不许追问。
- 互不依赖的单元放进同一波(waves 的同一子数组);有先后依赖的单元分到不同波,且依赖方必须在更早的波。
- 若两个单元会操作同一文件/资源,在各自单元的 \`files\` 数组里标注该文件,并用 deps 声明依赖边(校验器规则 7 据此检查)。
- 输出保持紧凑:直接给出符合 schema 的 JSON,不要写多余解释或代码块标记。
- 单元数不超过给定上限;能并行的全部并行,把必须串行的压到最短。`

/**
 * Build the planner prompt, optionally carrying the previous validation errors
 * so a re-split can correct them.
 * @param {string} goal
 * @param {number} maxUnits
 * @param {string[]} [errors]
 * @returns {string}
 */
export function buildPlannerPrompt(goal, maxUnits, errors) {
  const parts = [
    PLANNER_PERSONA,
    '',
    '目标:' + goal,
    '单元数上限:' + maxUnits,
  ]
  if (errors && errors.length > 0) {
    parts.push('', '上一次拆解未通过校验,错误清单如下,请逐条修正后重新输出:')
    parts.push(errors.map((e) => '- ' + e).join('\n'))
  }
  parts.push('', '输出必须符合以下 JSON Schema(只输出 JSON):')
  parts.push(JSON.stringify(PLAN_SCHEMA, null, 2))
  return parts.join('\n')
}

/**
 * The single-agent planner script. `agent()` is given the PLAN_SCHEMA, so the
 * engine returns a validated object rather than free text.
 * @param {string} prompt
 * @returns {string}
 */
export function buildPlannerScript(prompt) {
  return `return await agent(${JSON.stringify(prompt)}, { label: "planner", schema: ${JSON.stringify(PLAN_SCHEMA)} })`
}

export { PLAN_SCHEMA }
