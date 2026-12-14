/**
 * dsh-inventory — host half.
 *
 * A read-only snapshot of what this DSH installation actually has:
 *   - plugin packages declared by the profile, plus live loader rows
 *   - MCP servers from `@deepseek-ai/dsh-mcp-client` rows, with live tool counts
 *   - every skill on disk (including shadowed stubs) and runtime-registered ones
 *   - the full tool registry, with inferred ownership
 *   - skill -> tool edges: static text matching plus session-log evidence
 *
 * Ten HTTP routes, registered by one table (see `SURFACE`):
 *   `GET  /inventory/snapshot`         — the read-only snapshot.
 *   `POST /inventory/workspace`        — assign or remove one MCP server / skill
 *                                        for a registered workspace. It touches
 *                                        nothing but `<workspace>/.dsh/`.
 *   `POST /inventory/global`           — enable or disable one GLOBAL capability.
 *   `POST /inventory/vault`            — move skills into or out of the vault.
 *   `GET|POST /inventory/sync*`        — publish / apply the plugin manifest.
 *   `GET|POST /inventory/plugin-update*` — move this plugin's own checkout.
 *
 * This file is the wiring only: constants, one prompt section, and the route
 * table. The behaviour lives in `lib/domains/`, one entry per domain — this file
 * imports nothing else from a domain, and neither does a domain from another:
 *   snapshot  — the aggregate read (and its cache, in `shared/`)
 *   skills    — skill roots, the skill asset graph, the per-skill switch
 *   mcp       — installed declarations, the patch layer, the global switches
 *   workspace — registered workspaces and where their `.dsh/` is
 *   vault     — registered-but-inactive skills
 *   sync      — publish / apply the plugin manifest
 *   update    — move this plugin's own checkout
 *   commands  — the two write routes that span several domains
 * plus the shared infrastructure every domain sits on: `http-routes`,
 * `http-guard`, `atomic-write`, `redact`, `dsh-home`, `host-env`, `spawn.mjs`,
 * and `shared/` for the one piece of cross-domain mutable state (the snapshot
 * cache). See `lib/domains/commands.js` for why the write routes are their own
 * entry.
 */

import { isForbiddenOrigin } from './lib/http-guard.js'
import { HttpError, methodNotAllowed, methodOf, queryOf, registerRoutes } from './lib/http-routes.js'
import { getSnapshot } from './lib/domains/snapshot.js'
import { toggleGlobal } from './lib/domains/mcp.js'
import { assignForWorkspace, changeVault } from './lib/domains/commands.js'
import { handleSync, handleSyncApply, handleSyncConfig, handleSyncPreview, SYNC_STATUS_TTL_MS } from './lib/domains/sync.js'
import { handlePluginUpdate, handlePluginUpdateApply } from './lib/domains/update.js'

export const name = 'dsh-inventory'

/** Cordis services required at apply time; everything else is optional. */
export const inject = ['webServer']

export const SNAPSHOT_ROUTE = '/inventory/snapshot'
export const ASSIGN_ROUTE = '/inventory/workspace'
export const GLOBAL_ROUTE = '/inventory/global'
export const VAULT_ROUTE = '/inventory/vault'
export const SYNC_ROUTE = '/inventory/sync'
export const SYNC_CONFIG_ROUTE = '/inventory/sync/config'
export const SYNC_PREVIEW_ROUTE = '/inventory/sync/preview'
export const SYNC_APPLY_ROUTE = '/inventory/sync/apply'
export const PLUGIN_UPDATE_ROUTE = '/inventory/plugin-update'
export const PLUGIN_UPDATE_APPLY_ROUTE = '/inventory/plugin-update/apply'

export { SYNC_STATUS_TTL_MS, HttpError }

/**
 * Prompt section that teaches the model how capabilities are registered and
 * enabled in this installation.
 *
 * Registration is inert on purpose: a globally registered MCP row is disabled,
 * a registered skill sits in a vault no skill root scans. A session therefore
 * sees only what its own workspace enables — and an agent asked to "install an
 * MCP/skill" has to follow this contract, or it will create a second, silently
 * global copy. The panel writes the same files; this section is what makes the
 * convention visible from inside a session.
 */
const WORKSPACE_MCP_SECTION = {
  name: 'dsh-inventory:workspace-capabilities',
  order: 150,
  text: [
    'Workspace-scoped capabilities (dsh-inventory): nothing here is mounted globally by default.',
    'An MCP server or skill is REGISTERED once and ENABLED per workspace; the enablement is read at agent creation,',
    'so a change applies to the next session, not the current one.',
    'MCP registry: a `@deepseek-ai/dsh-mcp-client` loader row with `disabled: true` in the profile patch',
    '(`~/.dsh/profiles/<profile>/cordis.patch.yml`) is a registration only — it mounts nowhere and costs no context.',
    'Enable it for one workspace by copying its `config` (serverName, transport, command/args/env or url/headers)',
    'into `<workspace>/.dsh/mcp.json` as {"servers": {"<name>": {...}}}; the dsh-inventory gate then mounts it for',
    'that workspace only, mounted as `<name>` plus the gate suffix from `GET /inventory/snapshot`',
    '(`gateServerNameSuffix`; tools `mcp__<name><suffix>__*`). The suffix is EMPTY on a default install, so the',
    'workspace copy keeps the plain name — never re-declare a server that is already ENABLED globally: the runtime',
    'rejects a duplicate serverName inside one agent and the workspace copy will not mount. Adding a per-workspace',
    'declaration only makes sense for a REGISTERED (globally disabled) server.',
    'Skill registry: registered skills live in the vault `$DSH_HOME/inventory/skills/` — a directory',
    '`<name>/SKILL.md` or a single file `<name>.md` — which no skill root scans. Enable one for a workspace by',
    'linking it into the project skill root (projectRoot is the nearest `.git` ancestor):',
    '`<projectRoot>/.dsh/skills/<name>` -> the vault directory, or `<projectRoot>/.dsh/skills/<name>.md` -> the',
    'single file. Disable by removing the link. `disable-model-invocation: true` still hides a skill from the',
    'model catalog.',
    'One switch per capability, but the scopes differ: MCP — if ENABLED globally it already serves every',
    'workspace (do not re-declare it); if DISABLED globally the workspace declaration is the only control. SKILLS',
    '— only vault skills can be enabled per workspace; a skill on a machine-wide root serves every workspace and',
    'its enable/disable lives in the overview, whatever its current state.',
    'The panel does all of this: sidebar Inventory -> 工作区 -> open a workspace, one live switch per capability.',
    'Inspect state with `GET /inventory/snapshot` (globalMcp, workspaces[].mcp, workspaces[].skills).',
  ].join(' '),
}

/** Register the prompt section; safe to call in a profile with no web server. */
function registerPromptSection(ctx) {
  if (typeof ctx.inject !== 'function') return
  ctx.effect(() =>
    ctx.inject(['systemPrompt'], (inner) => {
      inner.systemPrompt.section({ ...WORKSPACE_MCP_SECTION })
    }),
  )
}

/**
 * Every HTTP surface, in registration order.
 *
 * `guard` puts `isForbiddenOrigin` in front of the handler. `guardedFirst`
 * additionally moves it in front of the method check — the order the update
 * routes shipped with, kept because a cross-site request to them is refused
 * whether or not it names the right method.
 */
const SURFACE = [
  {
    path: SNAPSHOT_ROUTE,
    label: '快照',
    // `?refresh=1` forces a rebuild; everything else takes the warm cache.
    handler: async (ctx, req) => {
      if (methodOf(req) !== 'GET') return methodNotAllowed()
      try {
        return { status: 200, payload: await getSnapshot(ctx, { refresh: queryOf(req).get('refresh') === '1' }) }
      } catch (error) {
        // The panel needs to see WHY the snapshot failed, not a generic route label.
        return { status: 500, payload: { error: 'snapshot-failed', message: String(error?.message ?? error) } }
      }
    },
    guard: false,
  },
  { path: ASSIGN_ROUTE, label: '分配', guard: true, handler: assignForWorkspace },
  { path: GLOBAL_ROUTE, label: '开关', guard: true, handler: toggleGlobal },
  { path: VAULT_ROUTE, label: '仓库操作', guard: true, handler: changeVault },
  { path: PLUGIN_UPDATE_ROUTE, label: '插件更新检查', guard: true, guardedFirst: true, handler: handlePluginUpdate },
  { path: PLUGIN_UPDATE_APPLY_ROUTE, label: '插件更新', guard: true, guardedFirst: true, handler: handlePluginUpdateApply },
  { path: SYNC_ROUTE, label: '同步状态', guard: true, handler: handleSync },
  { path: SYNC_CONFIG_ROUTE, label: '同步配置', guard: true, handler: handleSyncConfig },
  { path: SYNC_PREVIEW_ROUTE, label: '清单预览', guard: true, handler: handleSyncPreview },
  { path: SYNC_APPLY_ROUTE, label: '同步执行', guard: true, handler: handleSyncApply },
]

/**
 * Cordis plugin entry.
 * @param {import('@deepseek-ai/cordis').Context} ctx
 */
export function apply(ctx) {
  // Registered before the webServer guard: the prompt section must reach the
  // model even in a profile without a web server (headless/ACP).
  registerPromptSection(ctx)

  if (typeof ctx.webServer?.register !== 'function') {
    ctx.logger?.warn?.('dsh-inventory: webServer service unavailable; snapshot route not registered')
    return
  }

  registerRoutes(ctx, { isForbiddenOrigin }, SURFACE)
}

/** Re-exported for callers that used to reach into the module for these. */
export { methodNotAllowed }

