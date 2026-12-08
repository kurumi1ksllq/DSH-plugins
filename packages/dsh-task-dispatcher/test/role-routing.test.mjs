import { test } from 'node:test'
import assert from 'node:assert/strict'

import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { renderDelegationText } from '../lib/delegation-text.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '..', '..', '..')

// ---------------------------------------------------------------------------
// #207: the injected text must not send the model down a dead path.
//
// Measured on this deployment (two live children, one per path):
//   subagent({})                        -> 56 tools, files present, no persona
//   subagent({agent_preset:'code-reviewer'}) -> 28 tools, NO read/write/edit/
//                                               glob/grep, NO persona
//   delegate_role({role:'code-reviewer'})    -> full toolset AND the persona
//
// The text used to carry a routing table telling the model to pick
// `agent_preset`, i.e. it advertised the shell-child path while the plugin's
// own README documented that path as broken. A model that follows the text gets
// a child that cannot work, which is exactly the "the feature does nothing"
// report. These tests pin the one surviving route.
//
// issue-279: the ecc-agent-presets roster bundle is gone, so the example ids no
// longer have a shipped roster to be checked against. What still holds without
// one — and what these tests pin — is the SHAPE of the routing: agent_preset is
// never named, both tools are, the example table stays a short example set, and
// the text tells the reader how to enumerate whatever roster the deployment has.
// ---------------------------------------------------------------------------

/** The role-example lines of the injected text: "- `<id>` → …". */
function roleExampleIds(text) {
  return [...text.matchAll(/^- `([a-z0-9][a-z0-9-]*)` → /gm)].map((match) => match[1])
}

test('the injected text never sends the model to the removed agent_preset path', () => {
  for (const locale of ['zh', 'en']) {
    const text = renderDelegationText(locale)
    assert.doesNotMatch(
      text,
      /agent_preset/,
      locale + ': naming agent_preset makes the model choose a child with no file tools',
    )
  }
})

test('role delegation is routed through role_search and delegate_role only', () => {
  for (const locale of ['zh', 'en']) {
    const text = renderDelegationText(locale)
    assert.match(text, /role_search/, locale + ': the discovery tool must be named')
    assert.match(text, /delegate_role/, locale + ': the delegation tool must be named')
  }
})

test('the text names a short example set, and zh and en agree on it', () => {
  // A lower bound alone is vacuous: listing every roster role would also pass.
  // Pin the band so the table stays a short set of examples.
  const examples = roleExampleIds(renderDelegationText('zh'))
  assert.ok(
    examples.length >= 3 && examples.length <= 12,
    'the role table must stay a short example set, got ' + examples.length,
  )
  // zh and en must advertise the same roles: one table, two renderings.
  assert.deepEqual(roleExampleIds(renderDelegationText('en')), examples)
})

test('the text says how to reach the whole roster instead of listing five presets', () => {
  const examples = roleExampleIds(renderDelegationText('zh'))
  assert.ok(examples.length >= 3, 'an enumeration pointer needs an example table to point away from')
  // Scoped to the bullet that carries the instruction, not the whole document:
  // a document-wide regex stays green after the clause is gone, because a
  // sibling bullet often contains the same words (the lesson behind
  // bundle.test.mjs's bulletWith helper).
  for (const [locale, discovery] of [
    ['zh', /无 query|不带 query|不传 query|列出全部/],
    ['en', /no query|without a query|omit the query|every role/i],
  ]) {
    const bullet = renderDelegationText(locale)
      .split('\n')
      .find((line) => line.startsWith('- `role_search`'))
    assert.ok(bullet, locale + ': the enumeration rule must be its own role_search bullet')
    assert.match(bullet, discovery,
      locale + ': that bullet must say how to enumerate the rest of the roster')
  }
})

test('the repo front page does not advertise the removed agent_preset path', async () => {
  // Moved here from the deleted synonyms-live test (issue-279): it only reads
  // the root README and pins #207 semantics, so it survives the roster removal.
  const readme = await readFile(join(ROOT, 'README.md'), 'utf8')
  assert.doesNotMatch(readme, /agent_preset/, 'the front page must not name the removed argument')
})

test('the delegation text does not claim role delegation is the only specialist route (issue-514)', () => {
  // issue-514: agency-agents 的纪律段声明"需要具体领域专才时优先 summon_expert"，
  // 而本段曾声称"角色化委派是唯一通路"。两段冲突时模型倾向跟随更强势的"唯一通路"，
  // 导致专家从不被自动召唤。本测试锁定：本段不得声称"唯一通路"，且必须承认
  // Agency 专家在场时领域专才优先走专家召唤。
  //
  // 断言口径：zh 与 en 用同一组判定（工具名 + 优先级动词），避免"只改一侧
  // locale 仍然变绿"（#514 轴2）。每条断言都收窄到含 delegate_role 的那一条
  // bullet，不被其他段落的同名措辞误放。
  const priorityWord = { zh: /优先/, en: /prefer/i }
  for (const locale of ['zh', 'en']) {
    const text = renderDelegationText(locale)
    assert.doesNotMatch(
      text,
      /唯一通路|only way to give/i,
      locale + ': the text must not claim role delegation is the only specialist route',
    )
    const bullet = text.split('\n').find((line) => line.startsWith('- ') && line.includes('delegate_role'))
    assert.ok(bullet, locale + ': the role bullet must exist')
    assert.ok(
      bullet.includes('summon_expert'),
      locale + ': the role bullet must name summon_expert as the preferred route for domain specialists',
    )
    assert.match(
      bullet,
      priorityWord[locale],
      locale + ': the role bullet must state that preference explicitly, not merely mention the tool',
    )
  }
})
