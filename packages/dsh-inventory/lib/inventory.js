/**
 * Snapshot assembly: merge the four inventory surfaces into one JSON payload.
 *
 * Pure function — no Cordis, no filesystem, no clock beyond `input.now`. The
 * host plugin collects the raw inputs and hands them here, which keeps the
 * merge logic testable offline.
 */

import { isMcpServerModule } from './shared/mcp-client.js'

const SECRET_KEY = /(api[-_]?key|secret|token|passw|bearer|credential|authorization|private[-_]?key)/i
const SECRET_FLAG = /^--?[A-Za-z0-9-]*(key|token|secret|passw|credential)[A-Za-z0-9-]*$/i
const REDACTED = '<redacted>'

/** Redact one argument value: header form, env form, inline flag, opaque token. */
function redactValue(value) {
  const header = /^([A-Za-z0-9-]+): ?(.+)$/.exec(value)
  if (header !== null && SECRET_KEY.test(header[1])) return `${header[1]}: ${REDACTED}`

  const env = /^([A-Za-z0-9_]+)=(.+)$/.exec(value)
  if (env !== null && SECRET_KEY.test(env[1])) return `${env[1]}=${REDACTED}`

  const flag = /^(--?[A-Za-z0-9-]+)=(.+)$/.exec(value)
  if (flag !== null && SECRET_KEY.test(flag[1])) return `${flag[1]}=${REDACTED}`

  // A long path stays readable (it is not a secret); a long opaque token is
  // masked. Length alone is the signal — real tokens need not mix letters and
  // digits.
  if (value.length > 40 && !/[/\\]/.test(value)) {
    return `${value.slice(0, 6)}…${REDACTED}`
  }
  return value
}

/**
 * Replace a header value, keeping its quotes.
 *
 * The value must stop at a quote (#389 review): matching `\S+` swallowed the
 * closing quote of `-H "Authorization: Bearer sk"` and then the URL after it.
 */
function redactHeaderValue(value) {
  const quote = value[0]
  const quoted = (quote === '"' || quote === "'") && value.length >= 2 && value.endsWith(quote)
  return quoted ? `${quote}${REDACTED}${quote}` : REDACTED
}

/** Redact `--flag value` pairs embedded in a command line. */
function redactCommand(command) {
  if (typeof command !== 'string') return command
  return command
    // --api-key=… / --token … (the original rule)
    // `(?<!\S)` anchors the flag to a token start: without it the `-SECRET123`
    // tail of an env value was read as a flag and the NEXT word was redacted
    // (#389 review).
    .replace(
      /(?<!\S)(--?[A-Za-z0-9-]*(?:key|token|secret|passw|credential)[A-Za-z0-9-]*)(?:=|\s+)(\S+)/gi,
      (_match, flag) => `${flag} ${REDACTED}`,
    )
    // `-H "Authorization: Bearer …"` / `--header X-Api-Key: …` (#389): a header
    // value is a credential even though the flag name says nothing about it.
    .replace(/\b(authorization\s*:\s*(?:bearer|basic|token)\s+)("[^"]*"|'[^']*'|[^\s"']+)/gi,
      (_match, prefix, value) => `${prefix}${redactHeaderValue(value)}`)
    // Any other credential-named header (`X-Gitlab-Private-Token`, `X-Gitea-Token`,
    // …). Matching by name semantics instead of a fixed list was the review
    // finding: the fixed list only knew four spellings (#389 review).
    .replace(
      /\b([A-Za-z][A-Za-z0-9-]*(?:api-key|key|token|secret|passw|credential)[A-Za-z0-9-]*)\s*:\s*("[^"]*"|'[^']*'|[^\s"']+)/gi,
      (_match, name, value) => `${name}: ${redactHeaderValue(value)}`,
    )
    // Env-prefixed credential: `API_KEY=… node server.js` is how a stdio MCP
    // server is usually launched (#389 review).
    .replace(
      /\b([A-Za-z_][A-Za-z0-9_]*(?:key|token|secret|passw|credential)[A-Za-z0-9_]*)=("[^"]*"|'[^']*'|\S+)/gi,
      (_match, name) => `${name}=${REDACTED}`,
    )
    // `scheme://user:pass@host`: same rule as the URL userinfo redaction (#385);
    // a username-only clone address keeps its user, as it is not a credential.
    .replace(/(?<=[a-z][a-z0-9+.-]*:\/\/)[^\/\s"'`<>@?#]*:[^\/\s"'`<>@?#]*(?=@)/gi, REDACTED)
}

/** Redact secret-looking argument pairs and long opaque tokens. */
function redactArgs(args) {
  if (!Array.isArray(args)) return undefined
  const out = []
  let hideNext = false
  for (const raw of args) {
    const value = String(raw)
    if (hideNext) {
      out.push(REDACTED)
      hideNext = false
      continue
    }
    out.push(redactValue(value))
    if (SECRET_FLAG.test(value)) hideNext = true
  }
  return out
}

/** Project a loader row config onto display-safe fields. */
export function summarizeConfig(config) {
  if (config === null || typeof config !== 'object') return undefined
  const summary = {}
  const keep = ['serverName', 'transport', 'cwd', 'toolCallTimeoutMs', 'failOnStartupError', 'enabled']
  for (const key of keep) if (config[key] !== undefined) summary[key] = config[key]
  if (typeof config.command === 'string') summary.command = redactCommand(config.command)
  if (Array.isArray(config.args)) summary.args = redactArgs(config.args)
  if (typeof config.url === 'string') {
    summary.url = config.url
      // userinfo form (#274 F2): https://user:token@host — the token must not survive
      .replace(/(\/\/)[^/@\s]+@/, `$1${REDACTED}@`)
      .replace(/([?&](?:key|token|apikey|api_key|secret)=)[^&]*/gi, `$1${REDACTED}`)
  }
  const dropped = ['env', 'headers'].filter((key) => config[key] !== undefined)
  if (dropped.length > 0) summary.redacted = dropped
  return Object.keys(summary).length > 0 ? summary : undefined
}

function ownerOf(name, { builtin, pluginTools }) {
  if (typeof name !== 'string' || name.length === 0) return { kind: 'unknown', ref: null }
  if (name.startsWith('mcp__')) return { kind: 'mcp', ref: name.slice(5).split('__')[0] }
  if (builtin.has(name)) return { kind: 'builtin', ref: 'deepseek-harness' }
  if (pluginTools[name]) return { kind: 'plugin', ref: pluginTools[name] }
  return { kind: 'unknown', ref: null }
}

/**
 * Build the snapshot served at `GET /inventory/snapshot`.
 * @param {object} input - raw inputs.
 * @returns {object} snapshot payload.
 */
export function buildSnapshot(input) {
  const generatedAt = input.now ?? Date.now()
  const warnings = [...(input.warnings ?? [])]
  const builtin = new Set(input.builtinTools ?? [])
  const pluginTools = input.pluginTools ?? {}

  const packages = (input.packages ?? []).map((pkg) => ({
    ...pkg,
    orphan: pkg.installed === false,
  }))
  for (const pkg of packages) {
    if (pkg.orphan) {
      warnings.push({
        code: 'orphan-package',
        message: `${pkg.name} 已在 profile 中声明，但 node_modules 里没有可解析的安装`,
      })
    }
  }

  const tools = (input.tools ?? []).map((tool) => ({
    ...tool,
    owner: ownerOf(tool.name, { builtin, pluginTools }),
  }))

  const rows = (input.rows ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    enabled: row.enabled !== false,
    fiberPhase: row.fiberPhase ?? null,
    group: row.group === true,
    ...(row.config === undefined ? {} : { config: summarizeConfig(row.config) }),
  }))

  const mcp = (input.rows ?? [])
    .filter((row) => isMcpServerModule(row.name))
    .map((row) => {
      const config = row.config && typeof row.config === 'object' ? row.config : {}
      const server = typeof config.serverName === 'string' ? config.serverName : row.id
      const prefix = `mcp__${server}__`
      const toolNames = tools.filter((tool) => tool.name.startsWith(prefix)).map((tool) => tool.name)
      const enabled = row.enabled !== false
      // A row the user switched off is not a broken row: it has no tools because
      // it is not loaded, and saying "configured but no tools" would read as a
      // failure. Disabled rows therefore get their own status and no warning.
      const status = !enabled
        ? 'disabled'
        : toolNames.length > 0
          ? 'connected'
          : row.fiberPhase === 'failed'
            ? 'failed'
            : 'no-tools'
      if (status === 'no-tools') {
        warnings.push({ code: 'mcp-no-tools', message: `MCP 服务器 ${server} 已配置，但当前没有可用工具` })
      }
      if (status === 'failed') {
        warnings.push({ code: 'mcp-failed', message: `MCP 服务器 ${server} 的连接条目启动失败` })
      }
      return {
        entryId: row.id,
        server,
        transport: config.transport,
        // #389: the panel renders THIS field (`item.command ?? item.url`); it
        // used to pass the raw command through while the row config was redacted.
        command: typeof config.command === 'string' ? redactCommand(config.command) : undefined,
        url: typeof config.url === 'string' ? summarizeConfig({ url: config.url }).url : undefined,
        enabled,
        fiberPhase: row.fiberPhase ?? null,
        status,
        toolCount: toolNames.length,
        toolNames,
      }
    })

  // ---- edges -------------------------------------------------------------
  const edgeMap = new Map()
  const keyOf = (skill, id) => `${skill}\u0000${id}`
  const ensureEdge = (skill, id, kind, confidence, sample) => {
    const key = keyOf(skill, id)
    let edge = edgeMap.get(key)
    if (edge === undefined) {
      edge = {
        skill,
        id,
        kind,
        confidence,
        evidence: { sources: [], count: 0, sample: sample ?? null },
      }
      edgeMap.set(key, edge)
    } else if (sample !== null && sample !== undefined && edge.evidence.sample === null) {
      edge.evidence.sample = sample
    }
    return edge
  }

  for (const edge of input.skillEdges ?? []) {
    const target = ensureEdge(edge.skill, edge.id, edge.kind, edge.confidence, edge.evidence)
    if (!target.evidence.sources.includes('static')) target.evidence.sources.push('static')
  }
  for (const edge of input.sessionEdges ?? []) {
    const target = ensureEdge(edge.skill, edge.tool, 'tool', 'observed', null)
    if (!target.evidence.sources.includes('session')) target.evidence.sources.push('session')
    target.evidence.count += edge.count ?? 0
    // A session-only edge has no source text to quote; state the observation
    // itself so the card is never count-without-evidence.
    if (target.evidence.sample === null) {
      target.evidence.sample = `${target.evidence.count} call(s) observed in session logs after loading this skill`
    }
  }

  const edges = [...edgeMap.values()]
  const edgesBySkill = new Map()
  for (const edge of edges) {
    if (!edgesBySkill.has(edge.skill)) edgesBySkill.set(edge.skill, [])
    edgesBySkill.get(edge.skill).push(edge)
  }

  const skills = (input.skills ?? []).map((skill) => ({
    ...skill,
    edges: edgesBySkill.get(skill.name) ?? [],
  }))

  return {
    generatedAt,
    profile: input.profile ?? null,
    packages,
    rows,
    mcp,
    skills,
    tools,
    edges,
    counts: {
      packages: packages.length,
      orphanPackages: packages.filter((pkg) => pkg.orphan).length,
      rows: rows.length,
      mcp: mcp.length,
      mcpConnected: mcp.filter((entry) => entry.status === 'connected').length,
      skills: skills.length,
      shadowedSkills: skills.filter((skill) => skill.disabled).length,
      tools: tools.length,
      edges: edges.length,
    },
    warnings,
  }
}
