// #388: the first-party tool list must cover the host's registration surface.
//
// Names the host itself registers were missing from `BUILTIN_TOOLS`, so they were
// shown as `unknown` AND handed to the plugin scan's weak match — a third-party
// package that merely quotes `['plugin_manager', 'schedule_view']` in its docs
// became their owner. The host registers these; nothing else may claim them.

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { BUILTIN_TOOLS } from '../lib/tool-owners.js'
import { buildPluginToolIndex } from '../lib/plugin-tool-index.js'

/** Names the host registers (extracted from the running app.asar, #388). */
// `greet`/`my_cap`/`read_file` are doc-example names, not registrations
// (review round 2): they must stay OFF the list so a plugin that really
// registers them keeps its attribution.
const HOST_REGISTERED = [
  'apply_patch', 'cordis_inspect_list', 'cordis_inspect_query',
  'list_subagent_models', 'office_convert', 'office_recalculate', 'office_render',
  'plugin_manager', 'plugin_market',
  'schedule_edit', 'schedule_view', 'str_replace_editor',
  'user_terminal_list', 'user_terminal_read',
]

const scratch = []
after(() => {
  for (const dir of scratch) {
    try { rmSync(dir, { recursive: true, force: true }) } catch { /* held handle */ }
  }
})

test("the host's registered first-party tools are all listed as builtin", () => {
  const missing = HOST_REGISTERED.filter((name) => !BUILTIN_TOOLS.includes(name))
  assert.deepEqual(missing, [], `host tools missing from BUILTIN_TOOLS: ${missing.join(', ')}`)
})

test('a third-party package that merely mentions them cannot claim them', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-388-'))
  scratch.push(dir)
  const pkgDir = join(dir, 'node_modules', 'docs-only-plugin')
  mkdirSync(pkgDir, { recursive: true })
  writeFileSync(join(pkgDir, 'index.js'), "const bridge = ['plugin_manager', 'schedule_view', 'read_file']\n")

  const index = buildPluginToolIndex({
    profileDir: dir,
    packages: [{ name: 'docs-only-plugin', installed: true }],
    toolNames: ['plugin_manager', 'schedule_view', 'read_file'],
    builtinTools: BUILTIN_TOOLS,
  })

  for (const name of ['plugin_manager', 'schedule_view']) {
    assert.equal(index[name], undefined, `${name} was attributed to a third-party package`)
  }
})
test('doc-example names stay off the builtin list', () => {
  for (const name of ['greet', 'my_cap', 'read_file']) {
    assert.equal(BUILTIN_TOOLS.includes(name), false, `${name} is a doc example, not a registration`)
  }
})
