/**
 * The read-only snapshot of what this installation actually has.
 *
 * Collects, in one place: profile packages and live loader rows, the tool
 * registry across both planes, every skill on disk plus runtime-registered
 * ones, skill → asset and skill → tool edges, per-workspace assignments, and
 * which capability switches are currently writable.
 *
 * The result is cached for `CACHE_MS` because the panel polls it. Every write
 * path calls `invalidateSnapshot()` — a warm entry is therefore already the
 * post-write truth, and only an explicit `refresh` rebuilds. The cache itself
 * lives in `shared/snapshot-cache.js`: five domains drop it, and none of them
 * should have to import this aggregator to do it (#531).
 */
import { isMcpServerModule } from './shared/mcp-client.js'
import { readWarmSnapshot, writeSnapshot } from './shared/snapshot-cache.js'
import { matchSkillTools } from './match-tools.js'
import { collectSessionEdges } from './collect-sessions.js'
import { buildSnapshot } from './inventory.js'
import { collectPackages } from './profile-packages.js'
import { buildPluginToolIndex } from './plugin-tool-index.js'
import { BUILTIN_TOOLS, CLI_NAMES, detectDeferred } from './tool-owners.js'

// Other domains are reached through their entry, never through an inner file.
import { patchLayerOf, patchIdOf } from './domains/mcp.js'
import {
  attachDeps,
  buildSkillDeps,
  GLOBAL_SKILL_SOURCES,
  globalSkillRoots,
  scanSkillRoots,
  skillRootsFor,
} from './domains/skills.js'
import { collectWorkspaces, readDefaultWorkspace } from './domains/workspace.js'
import { scanVault, vaultDir } from './domains/vault.js'

import {
  homePatchPath,
  isWritableFile,
  pluginManager,
  profilePatchPath,
  readPatchText,
  resolveProfileDir,
  writablePatchTarget,
} from './host-env.js'

const FIBER_PHASE = ['pending', 'loading', 'active', 'failed', null, 'unloading']

// Shared in-flight rebuild: concurrent refresh=1 requests cost one rebuild,
// not one per caller.
let snapshotRefresh = null

/** The live loader rows this plugin reports on (groups are not rows). */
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

/** Every skill reachable from this working directory, disk first, runtime after. */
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

/**
 * Attach the global-switch verdict to every MCP row and skill row.
 *
 * A row is switchable when SOME writable target exists for it: the plugin
 * manager (applies live), or the patch layer that actually defines its id. The
 * reason a row is not switchable is reported explicitly, so the panel never has
 * to guess one.
 */
function annotateToggleability(ctx, snapshot) {
  const manager = pluginManager(ctx)
  const patchPath = profilePatchPath(ctx)
  const homePatch = homePatchPath()
  const patchTexts = {
    profilePatch: readPatchText(patchPath) ?? null,
    homePatch: readPatchText(homePatch) ?? null,
  }
  const homePatchWritable = writablePatchTarget(homePatch)
  const profilePatchWritable = patchPath !== null && writablePatchTarget(patchPath)
  const skillSwitchable = globalSkillRoots().some((root) => isWritableFile(root.dir))

  snapshot.globalToggle = {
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
}

/** Build one snapshot from scratch. */
async function build(ctx) {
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
    .filter((row) => isMcpServerModule(row.name) && row.enabled !== false)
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

  annotateToggleability(ctx, snapshot)
  snapshot.vault = { dir: vaultDir(), count: vaultedSkills.length }

  const payload = JSON.stringify(snapshot)
  if (payload.length > 6 * 1024 * 1024) {
    snapshot.warnings.push({ code: 'payload-large', message: `快照 ${(payload.length / 1024 / 1024).toFixed(1)} MB，客户端可能渲染缓慢` })
  }
  return snapshot
}

/**
 * The snapshot, cached unless a rebuild is asked for.
 *
 * `refresh: false` takes the cache when it is warm: the sync status route
 * polls, and a rebuild per poll means rescanning every session and skill root
 * each time. Writes that make the cache a lie drop it explicitly (see
 * `invalidateSnapshot`), so a warm entry is already the post-write truth.
 *
 * `refresh: true` always rebuilds. The cache is keyed on nothing, so a warm
 * entry may describe a different profile, home or environment — and the paths
 * that ask for a forced rebuild (publish, preview, the panel's refresh=1) are
 * exactly the ones that must describe the disk as it is now.
 */
export async function getSnapshot(ctx, { refresh = false } = {}) {
  if (!refresh) {
    const warm = readWarmSnapshot()
    if (warm !== null) return warm
  }
  if (refresh && snapshotRefresh !== null) return snapshotRefresh
  const rebuild = (async () => {
    const payload = await build(ctx)
    // Observability only: how many times this process actually rebuilt. The
    // cache is otherwise invisible from outside, so a test cannot tell a reused
    // entry from a rebuilt one without a clock it does not control.
    payload.buildCount = writeSnapshot(payload)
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
