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
 * Surface: three HTTP routes.
 *   `GET  /inventory/snapshot`  — the read-only snapshot.
 *   `POST /inventory/workspace` — assign or remove one MCP server / skill for a
 *                                 registered workspace. It touches nothing but
 *                                 `<workspace>/.dsh/`.
 *   `POST /inventory/global`    — enable or disable one GLOBAL capability: an MCP
 *                                 server row (through `pluginManager`, or the
 *                                 profile patch as a fallback) or a skill on a
 *                                 global skill root (its SKILL.md flag).
 */

import { execFileSync } from 'node:child_process'
import {
  accessSync,
  constants as FS,
  existsSync,
  lstatSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  rmdirSync,
  statSync,
  symlinkSync,
  unlinkSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { dshHome } from './lib/dsh-home.js'
import { readSessionEvents } from './lib/decode-session.js'
import { isForbiddenOrigin } from './lib/http-guard.js'
import { scanSkillRoots } from './lib/scan-skills.js'
import { attachDeps, buildSkillDeps } from './lib/skill-deps.js'
import { matchSkillTools } from './lib/match-tools.js'
import { collectSkillToolEvidence } from './lib/collect-sessions.js'
import { buildSnapshot } from './lib/inventory.js'
import { collectPackages } from './lib/profile-packages.js'
import { buildPluginToolIndex } from './lib/plugin-tool-index.js'
import { collectWorkspaces, readDefaultWorkspace, sharedSkillRoots } from './lib/workspaces.js'
import { assignMcp, assignSkill, mcpFileOf, projectRootOf, readDeclaration, removeMcp, removeSkill } from './lib/assign.js'
import { normalizeDir, pathKey } from './lib/workspace-gate.js'
import { setSkillEnabled } from './lib/skill-toggle.js'
import { patchLayerOf, writePatchEnabled } from './lib/global-patch.js'
import { moveIntoVault, moveOutOfVault, scanVault, vaultDir } from './lib/vault.js'
import { BUILTIN_TOOLS, CLI_NAMES, detectDeferred } from './lib/tool-owners.js'
import {
  checkoutOverride,
  gitIn,
  localBundles,
  performUpdate,
  readCheckoutState,
  readLastOutcome,
  relationTo,
  remoteVersionsAt,
} from './lib/plugin-update.js'
import { invalidateRemoteCache, syncApply, syncConfigure, syncPreview, syncPublish, syncStatus } from './lib/sync-service.js'

export const name = 'dsh-inventory'

/** Cordis services required at apply time; everything else is optional. */
export const inject = ['webServer']

export const SNAPSHOT_ROUTE = '/inventory/snapshot'
export const ASSIGN_ROUTE = '/inventory/workspace'
export const GLOBAL_ROUTE = '/inventory/global'
export const VAULT_ROUTE = '/inventory/vault'
export const SYNC_ROUTE = '/inventory/sync'
// #371: how long a status read may reuse the remote manifest before re-fetching.
export const SYNC_STATUS_TTL_MS = 30_000

export const SYNC_CONFIG_ROUTE = '/inventory/sync/config'
export const SYNC_PREVIEW_ROUTE = '/inventory/sync/preview'
export const SYNC_APPLY_ROUTE = '/inventory/sync/apply'
export const PLUGIN_UPDATE_ROUTE = '/inventory/plugin-update'
export const PLUGIN_UPDATE_APPLY_ROUTE = '/inventory/plugin-update/apply'

const MCP_CLIENT_MODULE = '@deepseek-ai/dsh-mcp-client'

/**
 * Skill roots that are machine-wide rather than per-project. A skill on one of
 * these is what "global skill" means in the panel, and the only ones whose own
 * SKILL.md the global switch is allowed to edit.
 */
const GLOBAL_SKILL_SOURCES = new Set(['custom', 'user-dsh', 'user-agents', 'bundled'])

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

/** Contribute the section when the profile composes a system prompt. */
function registerPromptSection(ctx) {
  if (typeof ctx.inject !== 'function') return
  ctx.effect(() =>
    ctx.inject(['systemPrompt'], (inner) => {
      inner.systemPrompt.section({ ...WORKSPACE_MCP_SECTION })
    }),
  )
}

const CACHE_MS = 15_000
const SESSION_FILE_LIMIT = 12
const SESSION_WINDOW = 8

const FIBER_PHASE = ['pending', 'loading', 'active', 'failed', null, 'unloading']

/** @type {{at: number, payload: object|null}} */
const cache = { at: 0, payload: null }

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  })
  res.end(body)
}

function pathFromBaseUrl(baseUrl) {
  if (baseUrl === undefined || baseUrl === null) return undefined
  const raw = String(baseUrl)
  try {
    const url = baseUrl instanceof URL ? baseUrl : new URL(raw)
    if (url.protocol === 'file:') return fileURLToPath(url)
  } catch {
    // not a URL — fall through to a plain path probe
  }
  return existsSync(raw) ? raw : undefined
}

function resolveProfileDir(ctx) {
  const candidates = [
    pathFromBaseUrl(ctx?.baseUrl),
    process.env.DSH_PROFILE_DIR,
    join(dshHome(), 'profiles', 'desktop'),
  ]
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.length > 0 && existsSync(join(candidate, 'package.json'))) {
      return candidate
    }
  }
  return candidates.find((candidate) => typeof candidate === 'string') ?? null
}

function skillRootsFor(cwd) {
  return [
    { dir: join(cwd, '.dsh', 'skills'), source: 'project-dsh', rank: 100 },
    { dir: join(cwd, '.agents', 'skills'), source: 'project-agents', rank: 200 },
    ...globalSkillRoots(),
  ]
}

/** Machine-wide skill roots: user homes, custom dirs, the bundled tree. */
function globalSkillRoots() {
  const home = dshHome()
  const agentsHome = process.env.DSH_AGENTS_HOME ?? join(homedir(), '.agents')
  const roots = []
  const custom = (process.env.DSH_CUSTOM_SKILL_DIRS ?? '').split(delimiter).filter(Boolean)
  custom.forEach((dir, index) => roots.push({ dir, source: 'custom', rank: 300 + index }))
  roots.push({ dir: join(home, 'skills'), source: 'user-dsh', rank: 400 })
  roots.push({ dir: join(agentsHome, 'skills'), source: 'user-agents', rank: 500 })
  if (process.env.DSH_BUNDLED_SKILL_DIR) {
    roots.push({ dir: process.env.DSH_BUNDLED_SKILL_DIR, source: 'bundled', rank: 600 })
  }
  return roots
}

function collectRows(ctx) {
  const loader = ctx.get('loader')
  if (loader === undefined) return []
  const rows = []
  for (const entry of loader.entries()) {
    const options = entry.options ?? {}
    if (options.group) continue
    const phase = entry.fiber === undefined ? null : FIBER_PHASE[entry.fiber.state] ?? null
    rows.push({
      id: entry.id ?? options.id ?? options.name,
      name: options.name,
      enabled: !entry.disabled,
      fiberPhase: phase,
      config: options.config,
    })
  }
  return rows
}

/**
 * Collect the tool surface across BOTH registry planes.
 *
 * `tools.schemas()` with no scope reports the GLOBAL layer only. Core tools
 * (read/write/edit/pwsh/skill/todo_write) are registered on the per-agent layer
 * by the agent preset composition, so a global-only read silently misses them.
 * We therefore union the global view with every live agent's view.
 * @returns {{tools: object[], planes: Array<{plane: string, added: number}>, agentCount: number}}
 */
function collectTools(ctx, warnings) {
  const registry = ctx.get('tools')
  if (registry === undefined || typeof registry.schemas !== 'function') {
    return { tools: [], planes: [], agentCount: 0 }
  }

  const byName = new Map()
  const planes = []
  const add = (schemas, plane) => {
    if (!Array.isArray(schemas)) return
    let added = 0
    for (const schema of schemas) {
      if (!schema || typeof schema.name !== 'string' || byName.has(schema.name)) continue
      byName.set(schema.name, {
        name: schema.name,
        descLen: typeof schema.description === 'string' ? schema.description.length : 0,
        deferred: schema.deferLoading === true,
        plane,
      })
      added += 1
    }
    if (added > 0) planes.push({ plane, added })
  }

  try {
    add(registry.schemas(), 'global')
  } catch (error) {
    warnings.push({ code: 'tools-global-failed', message: String(error?.message ?? error) })
  }

  const agents = ctx.get('agents')
  let liveAgents = []
  if (agents !== undefined && typeof agents.list === 'function') {
    try {
      liveAgents = agents.list() ?? []
    } catch (error) {
      warnings.push({ code: 'agents-list-failed', message: String(error?.message ?? error) })
    }
  }
  for (const agent of liveAgents) {
    for (const scope of [agent, agent?.ctx]) {
      if (scope === undefined || scope === null) continue
      try {
        add(registry.schemas(scope), 'agent')
      } catch {
        // A disposed agent racing the snapshot must not fail the response.
      }
    }
  }
  if (liveAgents.length === 0) {
    warnings.push({
      code: 'tools-global-only',
      message: '没有活跃 agent，工具清单只含全局平面；核心工具（read/write/edit/pwsh 等）属于 agent 平面，开会话后才会出现',
    })
  }

  return { tools: [...byName.values()], planes, agentCount: liveAgents.length }
}

function listSessionFiles(root, limit) {
  const files = []
  let projects = []
  try {
    projects = readdirSync(root, { withFileTypes: true }).filter((entry) => entry.isDirectory())
  } catch {
    return files
  }
  for (const project of projects) {
    const projectDir = join(root, project.name)
    let sessions = []
    try {
      sessions = readdirSync(projectDir, { withFileTypes: true }).filter((entry) => entry.isDirectory())
    } catch {
      continue
    }
    for (const session of sessions) {
      const sessionDir = join(projectDir, session.name)
      let entries = []
      try {
        entries = readdirSync(sessionDir)
      } catch {
        continue
      }
      for (const file of entries) {
        if (!file.startsWith('session.') || !file.includes('jsonl')) continue
        const full = join(sessionDir, file)
        try {
          files.push({ path: full, mtime: statSync(full).mtimeMs })
        } catch {
          // ignore
        }
      }
    }
  }
  return files.sort((a, b) => b.mtime - a.mtime).slice(0, limit)
}

/**
 * Decoded session events, keyed by path and invalidated by mtime+size.
 *
 * Decoding the newest 12 session logs costs ~0.9 s of synchronous work (zstd +
 * JSON.parse over ~12 MB). Until #177 that cost was zero only because the path
 * was wrong and the read failed immediately; now that it works, every forced
 * refresh would block the event loop for that long without this cache.
 */
const sessionEventCache = new Map()

/** Decode one session file, reusing the previous result when the file is unchanged. */
function readSessionEventsCached(file) {
  const stat = statSync(file.path)
  const key = file.path
  const hit = sessionEventCache.get(key)
  if (hit !== undefined && hit.mtime === stat.mtimeMs && hit.size === stat.size) return hit
  const events = readSessionEvents(file.path).events
  const rows = collectSkillToolEvidence(events, { window: SESSION_WINDOW })
  const entry = { mtime: stat.mtimeMs, size: stat.size, rows }
  sessionEventCache.set(key, entry)
  return entry
}
function collectSessionEdges(warnings) {
  // dshHome() already resolves to the .dsh directory itself ($DSH_HOME, or
  // ~/.dsh). Appending .dsh again pointed at $DSH_HOME/.dsh/sessions, which does
  // not exist, so every session-evidence read came back empty (#177).
  const root = join(dshHome(), 'sessions')
  const files = listSessionFiles(root, SESSION_FILE_LIMIT)
  const merged = new Map()
  let decoded = 0
  for (const file of files) {
    let rows
    try {
      rows = readSessionEventsCached(file).rows
      decoded += 1
    } catch (error) {
      continue
    }
    for (const row of rows) {
      for (const [tool, count] of row.tools) {
        const key = `${row.skill}\u0000${tool}`
        merged.set(key, (merged.get(key) ?? 0) + count)
      }
    }
  }
  const failed = files.length - decoded
  if (files.length > 0 && decoded === 0) {
    warnings.push({ code: 'sessions-unreadable', message: '最近会话日志全部解析失败，会话实证已跳过' })
  } else if (failed > 0) {
    warnings.push({
      code: 'sessions-partial',
      message: `${failed}/${files.length} 个会话文件解析失败，会话实证可能不完整`,
    })
  }
  return [...merged.entries()].map(([key, count]) => {
    const [skill, tool] = key.split('\u0000')
    return { skill, tool, count }
  })
}

async function collectSkills(ctx, cwd, warnings) {
  const { skills, diagnostics } = scanSkillRoots(skillRootsFor(cwd))
  for (const diagnostic of diagnostics) {
    if (diagnostic.kind === 'duplicate') {
      warnings.push({ code: 'skill-duplicate', message: diagnostic.message })
    } else if (diagnostic.kind === 'invalid-frontmatter') {
      warnings.push({ code: 'skill-invalid', message: `${diagnostic.path}: ${diagnostic.reason}` })
    }
  }

  const seen = new Set(skills.map((skill) => skill.name))
  const registry = ctx.get('skills')
  if (registry !== undefined && typeof registry.list === 'function') {
    try {
      const list = await registry.list({ cwd })
      for (const summary of list) {
        if (seen.has(summary.name)) continue
        let body = ''
        try {
          const full = typeof registry.get === 'function' ? await registry.get(summary.name, { cwd }) : undefined
          body = typeof full?.body === 'string' ? full.body : ''
        } catch {
          body = ''
        }
        skills.push({
          name: summary.name,
          description: summary.description ?? '',
          path: summary.path,
          source: 'runtime',
          rank: 0,
          modelInvocable: summary.invocation?.modelInvocable !== false,
          userInvocable: summary.invocation?.userInvocable !== false,
          disabled: summary.invocation?.modelInvocable === false,
          bodyBytes: body.length,
          body,
        })
        seen.add(summary.name)
      }
    } catch (error) {
      warnings.push({ code: 'skills-registry-failed', message: String(error?.message ?? error) })
    }
  }
  return skills.sort((a, b) => a.name.localeCompare(b.name))
}

async function loadSnapshot(ctx) {
  const warnings = []
  const cwd = process.cwd()
  const profileDir = resolveProfileDir(ctx)

  const rows = collectRows(ctx)
  const packages = collectPackages(profileDir, rows)
  const collected = collectTools(ctx, warnings)
  const toolSearchRow = rows.find((row) => row.name === 'dsh-tool-search')
  const deferred = detectDeferred({
    toolNames: collected.tools.map((tool) => tool.name),
    toolSearch: toolSearchRow?.config ?? null,
  })
  const tools = collected.tools.map((tool) => ({ ...tool, deferred: tool.deferred || deferred.has(tool.name) }))
  const skillList = await collectSkills(ctx, cwd, warnings)
  // Registered-but-inactive skills live in the vault, which is deliberately not
  // a skill root, so the scan above never sees them. A name that also exists on
  // a real root keeps the real-root row: that is the copy DSH would load.
  const knownNames = new Set(skillList.map((skill) => skill.name))
  const vaultedSkills = scanVault()
    .skills.filter((skill) => !knownNames.has(skill.name))
    .map((skill) => ({ ...skill, source: 'vault', vaulted: true }))
  const allSkills = [...skillList, ...vaultedSkills].sort((a, b) => a.name.localeCompare(b.name))

  // Skill → asset graph: what each skill's own body and its `refs/` tree point
  // at, and which of those targets no longer exist. Depth-1 discovery never
  // sees `refs/`, so this is the only way the panel can show it.
  const skillDeps = buildSkillDeps({
    skills: allSkills,
    roots: [...skillRootsFor(cwd).map((root) => root.dir), vaultDir()],
  })
  for (const miss of skillDeps.missing) {
    warnings.push({ code: 'skill-ref-missing', message: `技能引用缺失：${miss.from} → ${miss.to}` })
  }

  // Only an ENABLED mcp-client row mounts everywhere. A disabled row is a
  // registration (the panel's "仅注册" state) and must not read as mounted.
  const mcpServers = rows
    .filter((row) => row.name === MCP_CLIENT_MODULE && row.enabled !== false)
    .map((row) => row.config?.serverName)
    .filter((server) => typeof server === 'string')

  const toolNames = tools.map((tool) => tool.name)
  const pluginTools = buildPluginToolIndex({
    profileDir,
    packages,
    toolNames,
    builtinTools: BUILTIN_TOOLS,
    selfPackage: 'dsh-inventory',
  })
  const cliNames = CLI_NAMES.filter((cli) => !mcpServers.includes(cli))

  const skillEdges = []
  for (const skill of allSkills) {
    const body = typeof skill.body === 'string' ? skill.body : ''
    for (const edge of matchSkillTools({ body, toolNames, mcpServers, cliNames })) {
      skillEdges.push({ skill: skill.name, ...edge })
    }
  }

  const sessionEdges = collectSessionEdges(warnings)
  const builtinTools = BUILTIN_TOOLS.filter((tool) => toolNames.includes(tool))

  const snapshot = buildSnapshot({
    now: Date.now(),
    profile: profileDir === null ? null : { dir: profileDir, bundles: packages.filter((pkg) => pkg.declaredBy.includes('bundles')).map((pkg) => pkg.name) },
    packages,
    rows,
    skills: attachDeps(allSkills, skillDeps).map(({ body, ...rest }) => rest),
    tools,
    builtinTools,
    pluginTools,
    skillEdges,
    sessionEdges,
    warnings,
  })
  // Which registry planes contributed, and how many live agents were read.
  snapshot.toolPlanes = collected.planes
  snapshot.agentPlaneAgents = collected.agentCount
  // Totals only: the per-skill detail already rides on each skill row.
  snapshot.skillDeps = skillDeps.totals

  // Per-workspace view: the MCP each workspace declares, and the skills its
  // project roots contribute. The gate row's suffix is read from the loader so
  // the page can show the name the tools will actually carry.
  const gateRow = rows.find((row) => row.name === 'dsh-inventory/gate' || row.name === 'dsh-mcp-workspace-gate')
  const serverNameSuffix = typeof gateRow?.config?.serverNameSuffix === 'string' ? gateRow.config.serverNameSuffix : ''
  const workspaceView = collectWorkspaces({
    registry: ctx.get('workspaceRegistry'),
    globalMcp: mcpServers,
    serverNameSuffix,
    // The default workspace is not a registry entry on every install: DSH keeps
    // its identity in its own storage, so read it from there and keep it listed.
    defaultWorkspace: readDefaultWorkspace(),
    warnings,
  })
  snapshot.workspaces = workspaceView.workspaces
  snapshot.globalMcp = workspaceView.globalMcp
  snapshot.defaultWorkspaceId = workspaceView.defaultWorkspaceId
  snapshot.sharedSkills = workspaceView.sharedSkills
  snapshot.sharedSkillCount = workspaceView.sharedSkillCount
  snapshot.workspaceRegistryAvailable = workspaceView.registryAvailable
  snapshot.gateServerNameSuffix = serverNameSuffix

  // ---- global enablement -------------------------------------------------
  // A global switch needs a write target: the plugin manager (persists into the
  // profile patch and reloads live) or that patch file itself (persists, applies
  // on the next start). A skill is switchable when it sits on a machine-wide root
  // and its own SKILL.md can be written — the flag lives in that file.
  const manager = pluginManager(ctx)
  const patchPath = profilePatchPath(ctx)
  const homePatch = join(dshHome(), 'cordis.patch.yml')
  const patchTexts = {
    profilePatch: readPatchText(patchPath) ?? null,
    homePatch: readPatchText(homePatch) ?? null,
  }
  const homePatchWritable = writablePatchTarget(homePatch)
  const profilePatchWritable = patchPath !== null && writablePatchTarget(patchPath)
  const skillSwitchable = globalSkillRoots().some((root) => isWritableFile(root.dir))
  snapshot.globalToggle = {
    // A row is switchable when SOME patch layer can take its override (the
    // toggle route picks the right one per row) or the manager can apply it
    // live.
    mcp: manager !== undefined || profilePatchWritable || homePatchWritable,
    skill: skillSwitchable,
    via: manager !== undefined ? 'pluginManager' : profilePatchWritable || homePatchWritable ? 'patch' : null,
  }
  for (const entry of snapshot.mcp) {
    // `snapshot.mcp` rows are rebuilt with `entryId` (not the loader `id`), so
    // derive the patch id the same way the toggle route does. A row without a
    // string entryId cannot be classified: it keeps the bundle fallback.
    const layer = typeof entry.entryId === 'string'
      ? patchLayerOf({ id: patchIdOf({ options: { id: entry.entryId } }), ...patchTexts })
      : null
    const writable = layer === 'home' ? homePatchWritable : profilePatchWritable
    entry.source = layer === 'home' ? 'home-patch' : layer === 'profile' ? 'profile-patch' : 'bundle'
    entry.toggleable = manager !== undefined || writable
    entry.disabledReason = entry.toggleable ? null : 'no-writable-patch'
  }
  for (const skill of snapshot.skills) {
    const global = GLOBAL_SKILL_SOURCES.has(skill.source)
    const file = typeof skill.path === 'string' && skill.path.length > 0 ? skill.path : null
    skill.global = global
    // Every row carries the flag, so the client never has to guess.
    skill.vaulted = skill.vaulted === true
    // A vaulted skill is registered, not active: no global switch (the file it
    // would edit is already inert) and no per-project reason either.
    skill.toggleable = global && file !== null && isWritableFile(file)
    skill.disabledReason = skill.vaulted
      ? 'vaulted'
      : skill.toggleable
        ? null
        : file === null
          ? 'runtime'
          : global
            ? 'unreadable'
            : 'project-scope'
  }
  snapshot.vault = { dir: vaultDir(), count: vaultedSkills.length }

  const payload = JSON.stringify(snapshot)
  if (payload.length > 6 * 1024 * 1024) {
    snapshot.warnings.push({ code: 'payload-large', message: `快照 ${(payload.length / 1024 / 1024).toFixed(1)} MB，客户端可能渲染缓慢` })
  }
  return snapshot
}

// Shared in-flight rebuild: concurrent refresh=1 requests cost one rebuild,
// not one per caller.
let snapshotRefresh = null

async function getSnapshot(ctx, { refresh = false } = {}) {
  // `refresh: false` takes the cache when it is warm: the sync status route
  // polls, and a rebuild per poll means rescanning every session and skill
  // root each time. Writes that make the cache a lie drop it explicitly (see
  // `invalidateSnapshot`), so a warm entry is already the post-write truth.
  //
  // `refresh: true` always rebuilds. The cache is keyed on nothing, so a warm
  // entry may describe a different profile, home or environment — and the
  // paths that ask for a forced rebuild (publish, preview, the panel's
  // refresh=1) are exactly the ones that must describe the disk as it is now.
  if (!refresh) {
    const warm = cachedSnapshot()
    if (warm !== null) return warm
  }
  if (refresh && snapshotRefresh !== null) return snapshotRefresh
  const rebuild = (async () => {
    const payload = await loadSnapshot(ctx)
    cache.at = Date.now()
    cache.payload = payload
    return payload
  })()
  if (refresh) {
    snapshotRefresh = rebuild
    try {
      return await rebuild
    } finally {
      snapshotRefresh = null
    }
  }
  return rebuild
}

/** The cached snapshot while it is still fresh, otherwise null. */
function cachedSnapshot() {
  if (cache.payload === null) return null
  return Date.now() - cache.at < CACHE_MS ? cache.payload : null
}

/** A write makes the cached snapshot a lie; drop it instead of serving stale state. */
function invalidateSnapshot() {
  cache.at = 0
  cache.payload = null
}

// ---- POST /inventory/workspace ------------------------------------------

const MAX_BODY_BYTES = 64 * 1024

function readBody(req, limit = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) {
        // Stop reading and drop the socket: a client that keeps streaming
        // would otherwise hang the handler until its own socket timeout.
        req.destroy()
        reject(new Error(`请求体超过 ${limit} 字节`))
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

/** Registered workspaces — the only directories this route is allowed to write in. */
function registeredWorkspaces(ctx) {
  const registry = ctx.get('workspaceRegistry')
  if (registry === undefined || registry === null || typeof registry.list !== 'function') return []
  try {
    return (registry.list() ?? []).filter((entry) => typeof entry?.path === 'string' && entry.path.length > 0)
  } catch {
    return []
  }
}

/**
 * The default workspace, in the same shape the registry reports, only when the
 * registry does not already carry it.
 *
 * The snapshot synthesizes this card from `$DSH_HOME/storages/workspace.json`
 * when the registry omits it (or the registry service is down); a write path
 * that only matched the registry would show a card whose switches always
 * answer 404. The two sides must agree — every workspace the panel lists must
 * be assignable (issue #72).
 */
function defaultWorkspaceEntry(ctx) {
  const id = readDefaultWorkspace()?.id
  if (id === undefined) return undefined
  if (registeredWorkspaces(ctx).some((entry) => entry?.id === id)) return undefined
  return readDefaultWorkspace()
}

function findWorkspace(ctx, requested) {
  if (typeof requested !== 'string' || requested.trim() === '') return undefined
  let key
  try {
    key = pathKey(requested)
  } catch {
    return undefined
  }
  const registered = registeredWorkspaces(ctx)
  for (const entry of registered) {
    try {
      if (pathKey(entry.path) === key) return entry
    } catch {
      // An unparsable registered path cannot match a request.
    }
  }
  const fallback = defaultWorkspaceEntry(ctx)
  if (fallback?.path !== undefined) {
    try {
      if (pathKey(fallback.path) === key) return { id: fallback.id, title: fallback.title ?? '', path: fallback.path }
    } catch {
      // An unparsable default path cannot match either.
    }
  }
  return undefined
}

/** Project a live mcp-client row config back onto a declaration entry. */
function declarationFromConfig(config) {
  if (config === null || typeof config !== 'object') return undefined
  if (config.transport === 'streamable-http') {
    if (typeof config.url !== 'string' || config.url === '') return undefined
    return {
      transport: 'streamable-http',
      url: config.url,
      ...(config.headers !== undefined ? { headers: config.headers } : {}),
    }
  }
  if (typeof config.command !== 'string' || config.command === '') return undefined
  return {
    transport: 'stdio',
    command: config.command,
    ...(Array.isArray(config.args) && config.args.length > 0 ? { args: config.args.map(String) } : {}),
    ...(config.env !== undefined ? { env: config.env } : {}),
    ...(typeof config.cwd === 'string' && config.cwd !== '' ? { cwd: config.cwd } : {}),
  }
}

/**
 * The declaration for an installed MCP server, wherever it currently lives:
 * a global mcp-client row first, then another workspace's declaration (that is
 * how a server mounted only in one workspace can be copied into a second one).
 */
function installedMcp(ctx, name) {
  const loader = ctx.get('loader')
  if (loader !== undefined && typeof loader.entries === 'function') {
    for (const entry of loader.entries()) {
      const options = entry.options ?? {}
      if (options.name !== '@deepseek-ai/dsh-mcp-client') continue
      const config = options.config ?? {}
      if (config.serverName !== name) continue
      const declaration = declarationFromConfig(config)
      if (declaration !== undefined) return declaration
    }
  }
  for (const entry of registeredWorkspaces(ctx)) {
    const parsed = readDeclaration(mcpFileOf(entry.path))
    if (!parsed.ok) continue
    const server = parsed.servers[name]
    if (server !== undefined && server !== null && typeof server === 'object') return server
  }
  return undefined
}

/**
 * Disk path of an installed skill, with the scope it came from.
 *
 * `vault` means no skill root scans it, so a project link is the only way to
 * enable it there. `global` means a machine-wide root already serves it to
 * every workspace: linking it would duplicate the skill (rank 100 shadows rank
 * 400) and a globally shadowed skill would stay shadowed, because the link
 * points at the same SKILL.md.
 */
function installedSkillPath(name) {
  const vaulted = scanVault().skills.find((skill) => skill.name === name)
  if (vaulted !== undefined) return { path: vaulted.path, scope: 'vault' }
  const { skills } = scanSkillRoots(sharedSkillRoots())
  const global = skills.find((skill) => skill.name === name)
  return global === undefined ? undefined : { path: global.path, scope: 'global' }
}

// ---- global enablement ----------------------------------------------------

/** The profile patch file a global switch persists into, when there is one. */
function profilePatchPath(ctx) {
  const profileContext = ctx.get('profileContext')
  if (profileContext !== undefined && typeof profileContext?.patchPath === 'string' && profileContext.patchPath.length > 0) {
    return profileContext.patchPath
  }
  const dir = resolveProfileDir(ctx)
  return typeof dir === 'string' && dir.length > 0 ? join(dir, 'cordis.patch.yml') : null
}

/** Writable file, or a writable directory when the file itself is not there yet. */
function isWritableFile(file) {
  try {
    accessSync(existsSync(file) ? file : dirname(file), FS.W_OK)
    return true
  } catch {
    return false
  }
}

/** The host's plugin manager, when this installation exposes one. */
function pluginManager(ctx) {
  const manager = ctx.get('pluginManager')
  return manager !== undefined && manager !== null && typeof manager.setPluginEnabled === 'function' ? manager : undefined
}

/** The live loader entry of one globally configured MCP server. */
function findMcpEntry(ctx, name) {
  const loader = ctx.get('loader')
  if (loader === undefined || typeof loader.entries !== 'function') return undefined
  for (const entry of loader.entries()) {
    const options = entry.options ?? {}
    if (options.name !== MCP_CLIENT_MODULE) continue
    if (options.config?.serverName === name) return entry
  }
  return undefined
}

/** The id a profile patch addresses: `include:` is a tree prefix, not part of the id. */
function patchIdOf(entry) {
  const id = typeof entry.options?.id === 'string' ? entry.options.id : entry.id
  return typeof id === 'string' ? id.replace(/^include:/, '') : String(id)
}

/**
 * Enable or disable one global MCP server.
 *
 * The loader row is the authority for "is it running now". It only agrees with
 * the request when the plugin manager can apply the change live; the patch
 * fallback is a pending write (it lands on the next start), so it never
 * short-circuits on the loader's current state — otherwise a re-enable after a
 * fallback disable would be dropped and the row would come back disabled.
 * @returns {Promise<{status: number, payload: object}>}
 */
async function toggleGlobalMcp(ctx, name, enabled) {
  const entry = findMcpEntry(ctx, name)
  if (entry === undefined) {
    return { status: 404, payload: { ok: false, error: `没有全局 MCP 服务器 ${name}` } }
  }

  // The layer decision comes before the manager: the built-in
  // `dsh-plugin-manager` persists into the profile patch only, and the
  // compositor applies the home patch after the profile one — a manager write
  // for a home-patch id is the dead write this route exists to avoid. Those
  // ids go through the layered patch fallback below, and they are pending
  // writes (`live: false`): the home layer is not hot-reloaded.
  const manager = pluginManager(ctx)
  const layerDecides = patchLayerOf({
    id: patchIdOf(entry),
    profilePatch: readPatchText(profilePatchPath(ctx)) ?? null,
    homePatch: readPatchText(join(dshHome(), 'cordis.patch.yml')) ?? null,
  }) === 'home'
  if (manager !== undefined && !layerDecides) {
    if ((entry.disabled !== true) === enabled) {
      return { status: 200, payload: { ok: true, kind: 'mcp', name, enabled, changed: false, live: true } }
    }
    try {
      await manager.setPluginEnabled(entry.id, enabled)
    } catch (error) {
      return { status: 400, payload: { ok: false, error: `pluginManager 拒绝：${error?.message ?? error}` } }
    }
    invalidateSnapshot()
    const after = findMcpEntry(ctx, name)
    return {
      status: 200,
      payload: {
        ok: true,
        kind: 'mcp',
        name,
        enabled,
        changed: true,
        live: after !== undefined && (after.disabled !== true) === enabled,
        via: 'pluginManager',
      },
    }
  }

  // The compositor applies the profile patch first and the home patch last, so
  // an override in the profile layer can never reach an id the home layer
  // inserts (the disable runs before the insert exists and is silently
  // dropped). Write the override into the layer that actually defines the id.
  const patchPath = patchTargetFor(ctx, patchIdOf(entry))
  if (patchPath === null) {
    return { status: 400, payload: { ok: false, error: '没有可写的 patch 文件，无法持久化全局开关' } }
  }
  let result
  try {
    result = writePatchEnabled(patchPath, { id: patchIdOf(entry), enabled })
  } catch (error) {
    return { status: 500, payload: { ok: false, error: `写入失败：${error?.message ?? error}` } }
  }
  invalidateSnapshot()
  return {
    status: 200,
    payload: { ok: true, kind: 'mcp', name, enabled, changed: result.changed, live: false, via: 'patch', path: patchPath },
  }
}

/**
 * Patch file text. `null` when the file is absent; `undefined` when it exists
 * but cannot be read (a directory squatting on the path, permissions) — the
 * caller must not guess a layer it cannot see.
 */
function readPatchText(file) {
  if (file === null || !existsSync(file)) return null
  try {
    return readFileSync(file, 'utf8')
  } catch {
    return undefined
  }
}

/** A patch write target must be a regular file now, or creatable in its directory. */
function writablePatchTarget(file) {
  try {
    if (existsSync(file)) return statSync(file).isFile() && accessSync(file, FS.W_OK) === undefined
    accessSync(dirname(file), FS.W_OK)
    return true
  } catch {
    return false
  }
}

/**
 * The patch file a global-switch override for `id` must land in: the home
 * patch when that layer defines the id, the profile patch otherwise (the
 * historical behaviour, still right for bundle and profile-patch ids).
 * @returns {string|null} absolute path, or null when no writable target exists.
 */
function patchTargetFor(ctx, id) {
  const profilePatch = profilePatchPath(ctx)
  const homePatch = join(dshHome(), 'cordis.patch.yml')
  const profileText = readPatchText(profilePatch)
  const homeText = readPatchText(homePatch)
  if (profileText === undefined || homeText === undefined) {
    // A layer we cannot read might define the id; writing anywhere would be a
    // guess, and a wrong guess is the dead write this route exists to avoid.
    return null
  }
  const layer = patchLayerOf({ id, profilePatch: profileText, homePatch: homeText })
  if (layer === 'home') {
    // Falling back to the profile patch here would silently resurrect the bug
    // this route exists to fix: the compositor drops a profile-layer disable
    // for an id the home layer inserts. A 400 is honest; a 200 with a dead
    // write is not.
    return writablePatchTarget(homePatch) ? homePatch : null
  }
  return profilePatch
}

/** Names the runtime skill registry reports; these have no disk file to edit. */
async function runtimeSkillNames(ctx) {
  const registry = ctx.get('skills')
  if (registry === undefined || typeof registry.list !== 'function') return []
  try {
    const list = await registry.list({ cwd: process.cwd() })
    return (list ?? []).map((summary) => summary?.name).filter((item) => typeof item === 'string')
  } catch {
    return []
  }
}

/**
 * Enable or disable one global skill by rewriting its own frontmatter flag.
 *
 * Only machine-wide roots are switchable. A skill that exists but is
 * project-scoped, or is registered at runtime without a file, is a 400 with the
 * reason — not a 404, because the caller did name a real skill.
 * @returns {Promise<{status: number, payload: object}>}
 */
async function toggleGlobalSkill(ctx, name, enabled) {
  const { skills } = scanSkillRoots(globalSkillRoots())
  const skill = skills.find((item) => item.name === name)

  if (skill === undefined) {
    const local = scanSkillRoots(skillRootsFor(process.cwd())).skills.find((item) => item.name === name)
    if (local !== undefined) {
      return {
        status: 400,
        payload: { ok: false, error: `技能 ${name} 是项目级技能（${local.source}），只能在工作区详情页处理` },
      }
    }
    if ((await runtimeSkillNames(ctx)).includes(name)) {
      return { status: 400, payload: { ok: false, error: `技能 ${name} 是运行时注册的，没有可写的 SKILL.md` } }
    }
    return { status: 404, payload: { ok: false, error: `没有全局技能 ${name}` } }
  }

  if (typeof skill.path !== 'string' || skill.path.length === 0) {
    return { status: 400, payload: { ok: false, error: `技能 ${name} 是运行时注册的，没有可写的 SKILL.md` } }
  }
  try {
    const result = setSkillEnabled({ path: skill.path, enabled })
    invalidateSnapshot()
    return { status: 200, payload: { ok: true, kind: 'skill', name, enabled, changed: result.changed, live: true, path: result.path } }
  } catch (error) {
    return { status: 400, payload: { ok: false, error: `技能开关失败：${error?.message ?? error}` } }
  }
}

/**
 * Enable or disable one global capability.
 * @returns {Promise<{status: number, payload: object}>}
 */
async function toggleGlobal(ctx, req) {
  const method = typeof req.method === 'string' ? req.method.toUpperCase() : 'GET'
  if (method !== 'POST') return { status: 405, payload: { ok: false, error: 'method-not-allowed' } }
  if (isForbiddenOrigin(req)) return { status: 403, payload: { ok: false, error: 'forbidden-origin' } }

  let body
  try {
    body = JSON.parse(await readBody(req))
  } catch (error) {
    return { status: 400, payload: { ok: false, error: `请求体无法解析：${error?.message ?? error}` } }
  }
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return { status: 400, payload: { ok: false, error: '请求体必须是对象' } }
  }
  const kind = body.kind
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  if (kind !== 'mcp' && kind !== 'skill') {
    return { status: 400, payload: { ok: false, error: 'kind 必须是 mcp 或 skill' } }
  }
  if (typeof body.enabled !== 'boolean') {
    return { status: 400, payload: { ok: false, error: 'enabled 必须是布尔值' } }
  }
  if (name === '') return { status: 400, payload: { ok: false, error: 'name 不能为空' } }
  return kind === 'mcp' ? toggleGlobalMcp(ctx, name, body.enabled) : toggleGlobalSkill(ctx, name, body.enabled)
}

// ---- vault (registered but inactive skills) -------------------------------

/**
 * Re-point a workspace's skill link after its target moved.
 *
 * A link written before the move still names the old directory; left alone it
 * dangles and the skill silently disappears from that workspace. Only links this
 * plugin would have written are touched — a real directory is never replaced.
 * @returns {boolean} whether a link was repaired
 */
function relinkWorkspaceSkill(workspaceDir, { name, from, to }) {
  const root = join(projectRootOf(workspaceDir), '.dsh', 'skills')
  for (const target of [join(root, name), join(root, `${name}.md`)]) {
    let stat
    try {
      stat = lstatSync(target)
    } catch {
      continue
    }
    if (!stat.isSymbolicLink()) continue
    let link
    try {
      link = readlinkSync(target)
    } catch {
      continue
    }
    if (pathKey(link) !== pathKey(from)) continue
    try {
      unlinkSync(target)
    } catch {
      try {
        rmdirSync(target)
      } catch {
        continue
      }
    }
    try {
      symlinkSync(to, target, /\.md$/i.test(target) ? 'file' : process.platform === 'win32' ? 'junction' : 'dir')
    } catch {
      // Best effort: the workspace view reports a dangling link as unassigned.
    }
    return true
  }
  return false
}

/** Repair every registered workspace (and the synthesized default one) that linked a moved skill. */
function relinkWorkspaces(ctx, moved) {
  const registry = ctx.get('workspaceRegistry')
  let entries = []
  if (registry !== undefined && registry !== null && typeof registry.list === 'function') {
    try {
      entries = registry.list() ?? []
    } catch {
      entries = []
    }
  }
  // The snapshot also synthesizes the default workspace card when the registry
  // omits it; a link there must be repaired too, or the panel would show the
  // dangling row that the view promises to keep honest (issue #72).
  const fallback = defaultWorkspaceEntry(ctx)
  if (fallback?.path !== undefined && !entries.some((entry) => entry?.id === fallback.id)) {
    entries = [...entries, fallback]
  }
  for (const entry of entries) {
    const dir = typeof entry?.path === 'string' && entry.path.length > 0 ? entry.path : null
    if (dir === null || !existsSync(dir)) continue
    for (const item of moved) relinkWorkspaceSkill(dir, item)
  }
}

/**
 * Move skills between the vault and the live user skill root.
 * @returns {Promise<{status: number, payload: object}>}
 */
async function changeVault(ctx, req) {
  const method = typeof req.method === 'string' ? req.method.toUpperCase() : 'GET'
  if (method !== 'POST') return { status: 405, payload: { ok: false, error: 'method-not-allowed' } }
  if (isForbiddenOrigin(req)) return { status: 403, payload: { ok: false, error: 'forbidden-origin' } }

  let body
  try {
    body = JSON.parse(await readBody(req))
  } catch (error) {
    return { status: 400, payload: { ok: false, error: `请求体无法解析：${error?.message ?? error}` } }
  }
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return { status: 400, payload: { ok: false, error: '请求体必须是对象' } }
  }
  const action = body.action
  if (action !== 'in' && action !== 'out' && action !== 'in-all') {
    return { status: 400, payload: { ok: false, error: 'action 必须是 in、out 或 in-all' } }
  }

  const moved = []
  const skipped = []
  if (action === 'in-all') {
    for (const skill of scanSkillRoots(sharedSkillRoots()).skills) {
      if (skill.source === 'bundled') {
        skipped.push({ name: skill.name, reason: 'bundled' })
        continue
      }
      const result = moveIntoVault(skill)
      if (!result.ok) {
        skipped.push({ name: skill.name, reason: result.error })
        continue
      }
      moved.push(result)
    }
  } else {
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    if (name === '') return { status: 400, payload: { ok: false, error: 'name 不能为空' } }
    if (action === 'in') {
      const skill = scanSkillRoots(sharedSkillRoots()).skills.find((item) => item.name === name)
      if (skill === undefined) return { status: 404, payload: { ok: false, error: `没有全局技能 ${name}` } }
      if (skill.source === 'bundled') {
        return { status: 400, payload: { ok: false, error: `随包技能 ${name} 不能移动（只读）` } }
      }
      const result = moveIntoVault(skill)
      if (!result.ok) {
        return { status: result.code === 'exists' ? 400 : 500, payload: { ok: false, error: result.error } }
      }
      moved.push(result)
    } else {
      const result = moveOutOfVault(name)
      if (!result.ok) {
        const status = result.code === 'missing' ? 404 : result.code === 'exists' ? 400 : 500
        return { status, payload: { ok: false, error: result.error } }
      }
      moved.push(result)
    }
  }

  if (moved.length > 0) relinkWorkspaces(ctx, moved)
  invalidateSnapshot()
  return { status: 200, payload: { ok: true, moved: moved.map((item) => item.name), skipped } }
}

/**
 * Assign or remove one capability for one workspace.
 * @returns {Promise<{status: number, payload: object}>}
 */
async function assignForWorkspace(ctx, req) {
  const method = typeof req.method === 'string' ? req.method.toUpperCase() : 'GET'
  if (method !== 'POST') return { status: 405, payload: { ok: false, error: 'method-not-allowed' } }
  if (isForbiddenOrigin(req)) return { status: 403, payload: { ok: false, error: 'forbidden-origin' } }

  let body
  try {
    body = JSON.parse(await readBody(req))
  } catch (error) {
    return { status: 400, payload: { ok: false, error: `请求体无法解析：${error?.message ?? error}` } }
  }
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return { status: 400, payload: { ok: false, error: '请求体必须是对象' } }
  }
  const kind = body.kind
  const action = body.action
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  if (kind !== 'mcp' && kind !== 'skill') {
    return { status: 400, payload: { ok: false, error: 'kind 必须是 mcp 或 skill' } }
  }
  if (action !== 'add' && action !== 'remove') {
    return { status: 400, payload: { ok: false, error: 'action 必须是 add 或 remove' } }
  }
  if (name === '') return { status: 400, payload: { ok: false, error: 'name 不能为空' } }

  const workspace = findWorkspace(ctx, body.workspace)
  if (workspace === undefined) {
    return { status: 404, payload: { ok: false, error: `工作区未登记：${String(body.workspace)}` } }
  }
  const dir = workspace.path
  if (!existsSync(dir)) {
    return { status: 400, payload: { ok: false, error: `工作区目录不可用：${dir}` } }
  }

  let result
  try {
    if (kind === 'mcp') {
      if (action === 'remove') {
        result = removeMcp({ workspaceDir: dir, name })
      } else {
        const server = installedMcp(ctx, name)
        if (server === undefined) {
          return { status: 404, payload: { ok: false, error: `没有已安装的 MCP 服务器 ${name}` } }
        }
        result = assignMcp({ workspaceDir: dir, name, server })
      }
    } else if (action === 'remove') {
      result = removeSkill({ workspaceDir: dir, name })
    } else {
      const installed = installedSkillPath(name)
      if (installed === undefined) {
        return {
          status: 404,
          payload: { ok: false, error: `没有可链接的已安装技能 ${name}（运行时注册的技能没有磁盘目录）` },
        }
      }
      // A skill on a machine-wide root already reaches every workspace. Linking
      // it here is not "enable for this workspace": it duplicates the skill and
      // cannot override a global `disable-model-invocation` flag. Refuse instead
      // of writing a link that lies.
      if (installed.scope === 'global') {
        return {
          status: 400,
          payload: {
            ok: false,
            error: `技能 ${name} 在全局根上，所有工作区已经可用；按工作区开关只对仓库技能有意义`,
          },
        }
      }
      result = assignSkill({ workspaceDir: dir, name, sourcePath: installed.path })
    }
  } catch (error) {
    return { status: 500, payload: { ok: false, error: `写入失败：${error?.message ?? error}` } }
  }

  if (!result.ok) return { status: 400, payload: { ok: false, error: result.error } }
  invalidateSnapshot()
  return {
    status: 200,
    payload: { ok: true, workspace: normalizeDir(dir), kind, action, name, path: result.path },
  }
}

// ---- /inventory/sync/* --------------------------------------------------
//
// The sync half of this plugin. Every handler reads the cached snapshot
// rather than rebuilding one: the cache is invalidated explicitly by each
// write that changes what is installed (assign, global toggle, vault, apply),
// so a warm cache is already the truth — and a pull repeats on every panel
// poll, which must not cost a full scan of every session and skill root each
// time. The publish path alone asks for a forced rebuild, because what it
// writes to the repository is a durable claim about this machine and has to
// reflect the disk at that moment.

/** Where a pulled plugin repository lives on this machine. */
function pluginRepoRoot(ctx) {
  const explicit = process.env.DSH_PLUGIN_REPO
  if (typeof explicit === 'string' && explicit.length > 0) return explicit
  return join(dshHome(), 'plugin-repo')
}

/** Everything `applyItems` needs to actually install a selection. */
function installContext(ctx) {
  return {
    profileDir: resolveProfileDir(ctx),
    repoRoot: pluginRepoRoot(ctx),
    vaultDir: vaultDir(),
  }
}

async function handleSync(ctx, req) {
  const method = typeof req.method === 'string' ? req.method.toUpperCase() : 'GET'
  if (method !== 'GET') return { status: 405, payload: { ok: false, error: 'method-not-allowed' } }
  // The panel polls this route; a rebuild per poll is the cost the cache exists
  // to avoid. `?refresh=1` is the escape hatch when the user knows the disk
  // changed behind this plugin's back.
  const query = new URL(req.url ?? '/', 'http://localhost').searchParams
  const snapshot = await getSnapshot(ctx, { refresh: query.get('refresh') === '1' })
  // #371: the remote TTL only ever applied when a caller passed `ttlMs`, and no
  // production caller did — the panel re-fetched the whole remote on every poll.
  // `?refresh=1` asks for a fresh read: bypass the remote TTL as well.
  const ttlMs = query.get('refresh') === '1' ? 0 : SYNC_STATUS_TTL_MS
  const status = await syncStatus({ snapshot, options: { ttlMs } })
  return { status: 200, payload: status }
}

async function handleSyncConfig(ctx, req) {
  const method = typeof req.method === 'string' ? req.method.toUpperCase() : 'GET'
  if (method === 'GET') {
    const { readState, publicState } = await import('./lib/sync-state.js')
    return { status: 200, payload: { ok: true, state: publicState(readState()) } }
  }
  if (method !== 'POST') return { status: 405, payload: { ok: false, error: 'method-not-allowed' } }
  if (isForbiddenOrigin(req)) return { status: 403, payload: { ok: false, error: 'forbidden-origin' } }
  const body = await readBody(req)
  let patch
  try {
    patch = JSON.parse(body.length === 0 ? '{}' : body)
  } catch {
    return { status: 400, payload: { ok: false, error: '请求体不是合法 JSON' } }
  }
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) {
    return { status: 400, payload: { ok: false, error: '请求体必须是对象' } }
  }
  try {
    // #376: the save is async now — without the await the panel got a Promise
    // and a failed disk write was reported as success.
    return { status: 200, payload: { ok: true, state: await syncConfigure(patch) } }
  } catch (error) {
    return { status: 500, payload: { ok: false, error: `保存配置失败：${error?.message ?? error}` } }
  }
}

async function handleSyncPreview(ctx) {
  // A preview is what a publish WOULD write, so it must describe the disk as it
  // is now, not as the cache remembers it.
  const snapshot = await getSnapshot(ctx, { refresh: true })
  return { status: 200, payload: { ok: true, ...syncPreview({ snapshot }) } }
}

/**
 * The checkout this plugin is running from.
 *
 * Not `pluginRepoRoot()`: that one is where the *sync* lane clones a repository
 * into (`$DSH_HOME/plugin-repo`). The update button has to move the tree the
 * profile actually loads, so it asks git for the top level above this file.
 *
 * @returns {string|null} absolute path, or null when this install is not a git
 *   checkout (a copied bundle inside a profile has no history to update from).
 */
async function pluginCheckoutRoot() {
  // An explicit override exists so an unusual layout (a copied bundle, a nested
  // clone) can name its repository, and so tests can point the route at a
  // throwaway checkout instead of the one this process was loaded from.
  const override = checkoutOverride()
  const here = dirname(fileURLToPath(import.meta.url))
  const top = override !== undefined && override.length > 0 ? { ok: true, stdout: override } : await gitIn(here, ['rev-parse', '--show-toplevel'])
  if (top.ok !== true || top.stdout.trim().length === 0) return null
  const root = top.stdout.trim()
  // A checkout that merely CONTAINS this bundle is not ours to move: the repo
  // may have been cloned inside another repository, or $HOME may itself be one.
  // Requiring our own packages/<name>/package.json keeps `git fetch` off
  // strangers' trees.
  const own = await gitIn(root, ['show', 'HEAD:packages/dsh-inventory/package.json'])
  if (own.ok !== true) return null
  try {
    return JSON.parse(own.stdout).name === 'dsh-inventory' ? root : null
  } catch {
    return null
  }
}

/** The directory the update outcome lives in. Resolved once, so tests can inject one. */
function updateStateDir() {
  return join(dshHome(), 'plugin-update')
}

/** `logger?.warn` without requiring a ctx in module scope. */
let warnSink = null
function ctxLoggerWarn(message) {
  if (typeof warnSink === 'function') warnSink(message)
}

/** The remote-tracking ref the update follows. */
const UPDATE_TARGET = 'origin/main'

async function handlePluginUpdate(ctx, req) {
  const method = typeof req.method === 'string' ? req.method.toUpperCase() : 'GET'
  if (method !== 'GET') return { status: 405, payload: { ok: false, error: 'method-not-allowed' } }

  const repo = await pluginCheckoutRoot()
  if (repo === null) {
    return {
      status: 200,
      payload: {
        ok: false,
        error: 'this plugin is not running from a git checkout, so there is nothing to update from',
        last: readLastOutcome(updateStateDir()),
      },
    }
  }

  // Reading the remote needs a fetch. A failure here still leaves the local side
  // worth reporting: the panel shows the checkout's state and says why the remote
  // side is unknown.
  const fetched = await gitIn(repo, ['fetch', '--quiet', 'origin', 'main'], { timeoutMs: 60_000 })
  const state = await readCheckoutState(repo)
  const { relation, ahead, behind } = await relationTo(repo, UPDATE_TARGET)
  const local = await localBundles(repo)
  const remote = fetched.ok === true ? await remoteVersionsAt(repo, UPDATE_TARGET) : {}

  return {
    status: 200,
    payload: {
      ok: true,
      repo,
      branch: state.branch ?? null,
      head: state.head ?? null,
      clean: state.clean === true,
      dirty: state.dirty ?? [],
      relation,
      ahead,
      behind,
      ...(fetched.ok === true ? {} : { fetchError: fetched.error }),
      bundles: local.map((item) => ({
        name: item.name,
        version: item.version,
        nextVersion: remote[item.name] ?? null,
        updatable: typeof remote[item.name] === 'string' && remote[item.name] !== item.version,
      })),
      last: readLastOutcome(updateStateDir()),
    },
  }
}

async function handlePluginUpdateApply(ctx, req, res) {
  const method = typeof req.method === 'string' ? req.method.toUpperCase() : 'GET'
  if (method !== 'POST') return { status: 405, payload: { ok: false, error: 'method-not-allowed' } }
  warnSink = typeof ctx.logger?.warn === 'function' ? ctx.logger.warn.bind(ctx.logger) : null

  const repo = await pluginCheckoutRoot()
  if (repo === null) {
    return { status: 400, payload: { ok: false, error: 'this plugin is not running from its own git checkout' } }
  }

  const hmr = ctx.get('hmr')
  const reconcilable =
    hmr !== undefined && typeof hmr?.runExclusive === 'function'
      ? () => hmr.runExclusive(() => hmr.reconcileProfile())
      : undefined

  // The whole sequence lives in `performUpdate` so it can be exercised on a
  // throwaway checkout: this handler's job is to name the real repository, the
  // real state directory and the real response — nothing else.
  const result = await performUpdate({
    repo,
    stateDir: updateStateDir(),
    respond: (payload) => sendJson(res, 200, payload),
    reconcile: reconcilable,
  })

  invalidateSnapshot()
  return { status: result?.ok === true ? 200 : 400, payload: result }
}

async function handleSyncApply(ctx, req) {
  const method = typeof req.method === 'string' ? req.method.toUpperCase() : 'GET'
  if (method !== 'POST') return { status: 405, payload: { ok: false, error: 'method-not-allowed' } }
  if (isForbiddenOrigin(req)) return { status: 403, payload: { ok: false, error: 'forbidden-origin' } }
  const body = await readBody(req)
  let parsed
  try {
    parsed = JSON.parse(body.length === 0 ? '{}' : body)
  } catch {
    return { status: 400, payload: { ok: false, error: '请求体不是合法 JSON' } }
  }
  // `publish` and `apply` share this route: the body says which.
  if (parsed?.action === 'publish') {
    // Publishing states a durable fact about this machine in a shared
    // repository, so it always reads the disk — the one path that keeps the
    // forced rebuild.
    const snapshot = await getSnapshot(ctx, { refresh: true })
    const result = await syncPublish({ snapshot, options: { force: parsed.force === true } })
    return { status: result.ok === true ? 200 : 400, payload: result }
  }
  // Applying only reads the local side to diff against the manifest; the cache
  // is invalidated below when anything was actually installed, and `applyItems`
  // runs an install that would dominate a cache miss anyway.
  const snapshot = await getSnapshot(ctx)
  const result = await syncApply({
    snapshot,
    selection: parsed?.selection,
    options: installContext(ctx),
  })
  if (result.applied > 0) {
    invalidateSnapshot()
    // #371 review: the next status read must not serve the pre-install rows.
    invalidateRemoteCache()
  }
  return { status: result.ok === true ? 200 : 400, payload: result }
}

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

  ctx.effect(() =>
    ctx.webServer.register({
      kind: 'exact',
      path: SNAPSHOT_ROUTE,
      handler: async (req, res) => {
        const method = typeof req.method === 'string' ? req.method.toUpperCase() : 'GET'
        if (method !== 'GET') {
          sendJson(res, 405, { error: 'method-not-allowed' })
          return
        }
        let refresh = false
        try {
          const url = new URL(req.url ?? '/', 'http://127.0.0.1')
          refresh = url.searchParams.get('refresh') === '1'
        } catch {
          refresh = false
        }
        try {
          const payload = await getSnapshot(ctx, { refresh })
          sendJson(res, 200, payload)
        } catch (error) {
          sendJson(res, 500, {
            error: 'snapshot-failed',
            message: String(error?.message ?? error),
          })
        }
      },
    }),
  )

  ctx.effect(() =>
    ctx.webServer.register({
      kind: 'exact',
      path: ASSIGN_ROUTE,
      handler: async (req, res) => {
        try {
          const { status, payload } = await assignForWorkspace(ctx, req)
          sendJson(res, status, payload)
        } catch (error) {
          sendJson(res, 500, { ok: false, error: `分配失败：${error?.message ?? error}` })
        }
      },
    }),
  )

  ctx.effect(() =>
    ctx.webServer.register({
      kind: 'exact',
      path: GLOBAL_ROUTE,
      handler: async (req, res) => {
        try {
          const { status, payload } = await toggleGlobal(ctx, req)
          sendJson(res, status, payload)
        } catch (error) {
          sendJson(res, 500, { ok: false, error: `开关失败：${error?.message ?? error}` })
        }
      },
    }),
  )

  ctx.effect(() =>
    ctx.webServer.register({
      kind: 'exact',
      path: VAULT_ROUTE,
      handler: async (req, res) => {
        try {
          const { status, payload } = await changeVault(ctx, req)
          sendJson(res, status, payload)
        } catch (error) {
          sendJson(res, 500, { ok: false, error: `仓库操作失败：${error?.message ?? error}` })
        }
      },
    }),
  )

  const updateRoutes = [
    { path: PLUGIN_UPDATE_ROUTE, handler: handlePluginUpdate, label: '插件更新检查' },
    { path: PLUGIN_UPDATE_APPLY_ROUTE, handler: handlePluginUpdateApply, label: '插件更新' },
  ]
  for (const route of updateRoutes) {
    ctx.effect(() =>
      ctx.webServer.register({
        kind: 'exact',
        path: route.path,
        handler: async (req, res) => {
          try {
            if (isForbiddenOrigin(req)) {
              sendJson(res, 403, { ok: false, error: 'forbidden-origin' })
              return
            }
            const { status, payload } = await route.handler(ctx, req, res)
            // A handler that already answered (the update path) must not be
            // written to twice.
            if (res.writableEnded !== true) sendJson(res, status, payload)
          } catch (error) {
            if (res.writableEnded !== true) {
              sendJson(res, 500, { ok: false, error: `${route.label}失败：${error?.message ?? error}` })
            }
          }
        },
      }),
    )
  }

  const syncRoutes = [
    { path: SYNC_ROUTE, handler: handleSync, label: '同步状态' },
    { path: SYNC_CONFIG_ROUTE, handler: handleSyncConfig, label: '同步配置' },
    { path: SYNC_PREVIEW_ROUTE, handler: handleSyncPreview, label: '清单预览' },
    { path: SYNC_APPLY_ROUTE, handler: handleSyncApply, label: '同步执行' },
  ]
  for (const route of syncRoutes) {
    ctx.effect(() =>
      ctx.webServer.register({
        kind: 'exact',
        path: route.path,
        handler: async (req, res) => {
          try {
            if (isForbiddenOrigin(req)) {
              sendJson(res, 403, { ok: false, error: 'forbidden-origin' })
              return
            }
            const { status, payload } = await route.handler(ctx, req)
            sendJson(res, status, payload)
          } catch (error) {
            sendJson(res, 500, { ok: false, error: `${route.label}失败：${error?.message ?? error}` })
          }
        },
      }),
    )
  }
}
