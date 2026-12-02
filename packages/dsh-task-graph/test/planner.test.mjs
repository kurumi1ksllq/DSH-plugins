// planner: persona, prompt builder, and the single-agent planner script.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { buildPlannerPrompt, buildPlannerScript, PLANNER_PERSONA } from '../lib/planner.mjs'
import { PLAN_SCHEMA } from '../lib/plan-schema.mjs'

test('the planner persona states the decomposition discipline', () => {
  assert.match(PLANNER_PERSONA, /依赖边界/)
  assert.match(PLANNER_PERSONA, /验收标准/)
  assert.match(PLANNER_PERSONA, /同一波/)
})

test('buildPlannerPrompt carries the goal, cap, and schema', () => {
  const prompt = buildPlannerPrompt('audit the auth flow', 8)
  assert.match(prompt, /audit the auth flow/)
  assert.match(prompt, /单元数上限:8/)
  assert.match(prompt, /JSON Schema/)
  // the schema is embedded as JSON
  assert.match(prompt, /"units"/)
  assert.match(prompt, /"waves"/)
})

test('buildPlannerPrompt appends validation errors on a retry', () => {
  const prompt = buildPlannerPrompt('goal', 8, ['dep "x" does not exist'])
  assert.match(prompt, /未通过校验/)
  assert.match(prompt, /dep "x" does not exist/)
})

test('buildPlannerPrompt omits the error block on the first attempt', () => {
  const prompt = buildPlannerPrompt('goal', 8)
  assert.doesNotMatch(prompt, /未通过校验/)
})

test('buildPlannerScript is a single agent() call with the plan schema', () => {
  const script = buildPlannerScript('the prompt text')
  assert.match(script, /return await agent\(/)
  assert.match(script, /label: "planner"/)
  assert.match(script, /schema:/)
  // the schema object is embedded verbatim
  assert.match(script, /"required":\["units","waves"\]/)
})

test('the planner script embeds the exact PLAN_SCHEMA', () => {
  const script = buildPlannerScript('p')
  const embedded = script.slice(script.indexOf('schema: '))
  assert.ok(embedded.includes(JSON.stringify(PLAN_SCHEMA.required)))
})
