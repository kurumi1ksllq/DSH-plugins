/**
 * Installed capabilities, looked up the way a workspace assignment needs them.
 *
 * A workspace assignment copies a declaration: an MCP server's transport
 * config, or a skill's directory. Both come from "wherever the capability is
 * already installed" — a live loader row, another workspace's declaration, the
 * user skill root, or the vault — and the lookup order below is the order the
 * panel promises.
 */
import { isMcpServerModule } from './shared/mcp-client.js'
// Three other domains, three entries — never their files.
import { scanSkillRoots } from './domains/skills.js'
import { mcpFileOf, readDeclaration, sharedSkillRoots } from './domains/workspace.js'
import { scanVault } from './domains/vault.js'

/** Registered workspaces — the only directories the write routes may touch. */
export function registeredWorkspaces(ctx) {
  const registry = ctx.get('workspaceRegistry')
  if (registry === undefined || registry === null || typeof registry.list !== 'function') return []
  try {
    return (registry.list() ?? []).filter((entry) => typeof entry?.path === 'string' && entry.path.length > 0)
  } catch {
    return []
  }
}

/** Project a live mcp-client row config back onto a declaration entry. */
export function declarationFromConfig(config) {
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
export function installedMcp(ctx, name) {
  const loader = ctx.get('loader')
  if (loader !== undefined && typeof loader.entries === 'function') {
    for (const entry of loader.entries()) {
      const options = entry.options ?? {}
      if (!isMcpServerModule(options.name)) continue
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
export function installedSkillPath(name) {
  const vaulted = scanVault().skills.find((skill) => skill.name === name)
  if (vaulted !== undefined) return { path: vaulted.path, scope: 'vault' }
  const { skills } = scanSkillRoots(sharedSkillRoots())
  const global = skills.find((skill) => skill.name === name)
  return global === undefined ? undefined : { path: global.path, scope: 'global' }
}
