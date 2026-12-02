// dsh-task-graph -- host entry.
//
// Two contributions, both through the weakest mechanism that suffices:
//   1. a systemPrompt routing section (order 21000, after the exec-discipline
//      block at 20000) that points countable multi-unit tasks at the task-graph
//      tools and leaves single-point tasks on the existing delegation channel.
//   2. three model-facing tools registered on the HOST plane (the bundle's patch
//      row): plan_task / run_plan / plan_status.
//
// The tools resolve the workflow engine, the jobs registry and the working
// directory lazily per call, so a composition without them still loads this
// bundle and reports which piece is missing instead of vanishing. The plan file
// is the plugin's durable cross-session contract; no session-event type is
// invented (docs/plan-task-graph.md §3 contract 7).

import { registerTaskGraphTools } from './lib/tools.mjs'
import { renderRoutingSection, ROUTING_SECTION_NAME, ROUTING_SECTION_ORDER } from './lib/discipline.mjs'

export const name = 'dsh-task-graph'

export function apply(ctx) {
  if (typeof ctx.inject !== 'function') return

  ctx.inject(['systemPrompt'], (scope) => {
    scope.effect(
      () =>
        scope.systemPrompt.section({
          name: ROUTING_SECTION_NAME,
          order: ROUTING_SECTION_ORDER,
          text: () => renderRoutingSection(),
        }),
      'task-graph routing section',
    )
  })

  ctx.inject(['tools'], (scope) => {
    registerTaskGraphTools(scope)
  })
}
