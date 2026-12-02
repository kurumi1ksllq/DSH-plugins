// dsh-task-graph -- the plan_task output schema and plan-file shape constants.
//
// PLAN_SCHEMA is the JSON Schema the planner subagent is asked to satisfy. It
// uses ONLY the host's whitelist subset (type/required/properties/items) per
// the workflow engine's schema contract -- no oneOf, no enum, no const, no
// additionalProperties:false -- so a planner output that matches it is always
// admissible. `additionalProperties` is left open so a planner may optionally
// attach a `schema` (per-unit structured output) or a `files` list (for the
// validator's same-resource rule); neither is required.

/** The schema a planner subagent must satisfy. Mirrors docs/plan-task-graph.md §5. */
export const PLAN_SCHEMA = {
  type: 'object',
  required: ['units', 'waves'],
  properties: {
    units: {
      type: 'array',
      items: {
        type: 'object',
        required: ['id', 'prompt', 'acceptance'],
        properties: {
          id: { type: 'string' },
          title: { type: 'string' },
          prompt: { type: 'string' },
          deps: { type: 'array', items: { type: 'string' } },
          acceptance: { type: 'string' },
          // Optional: files/resources this unit touches. When two units declare
          // the same file, the validator (rule 7) requires a dependency edge
          // between them. The planner annotates this so the check is reachable
          // end-to-end, not only in hand-written test fixtures.
          files: { type: 'array', items: { type: 'string' } },
        },
      },
    },
    waves: {
      type: 'array',
      items: { type: 'array', items: { type: 'string' } },
    },
  },
}

/** Plan-file schema version. Bumped when the plan-file shape changes. */
export const PLAN_VERSION = 1

/** Default split-granularity cap (docs/plan-task-graph.md §7.1 rule 6). */
export const DEFAULT_MAX_UNITS = 12

/** Minimum prompt length, to reject empty-shell units (rule 5). */
export const MIN_PROMPT_CHARS = 20
