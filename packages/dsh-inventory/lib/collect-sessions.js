/**
 * Session evidence: which tools a skill actually pulled in.
 *
 * A skill load is a tool event named `skill` whose arguments carry
 * `{"name": "<skill>"}`. Every tool event in the following window counts as a
 * witnessed use of that skill's toolchain.
 *
 * Two event shapes carry tool calls: native sessions record `tool/call` (with
 * `arguments` as a JSON string), while Deep PTC records `tool/ptc-dispatch`
 * (with `arguments` already an object). Reading only `tool/call` left every
 * deep-ptc session with zero evidence, because there the outer call is always
 * `run_code` and the real skill load is the nested dispatch (#177).
 *
 * This module also owns the WINDOW of session files that evidence is read from:
 * which files count, how recently they are decoded, and the cache that keeps a
 * polled snapshot from re-decoding 12 MB of zstd on every rebuild (#531 moved
 * them here from the snapshot aggregator — the file scan and the decode belong
 * together, and neither knows anything about the snapshot payload).
 */

import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

import { dshHome } from './dsh-home.js'
import { readSessionEvents } from './decode-session.js'

/** How many of the newest session logs are read for evidence. */
const SESSION_FILE_LIMIT = 12

/** How many following tool events count as a witnessed use of a loaded skill. */
const SESSION_WINDOW = 8

/** Event types that carry a tool invocation. */
const TOOL_EVENTS = new Set(['tool/call', 'tool/ptc-dispatch'])

/**
 * Tools that load a skill into context. Mirrors dsh-skill-surface/lib/handoff.mjs
 * (LOADER_TOOLS): the official skill and this repo's skill_get fallback both
 * count as a load. A private single-value copy here silently excluded every
 * session that used the fallback loader (#177).
 */
const LOADER_TOOLS = new Set(['skill', 'skill_get'])

function parseArguments(raw) {
  if (raw !== null && typeof raw === 'object') return raw
  if (typeof raw !== 'string') return null
  try {
    const parsed = JSON.parse(raw)
    return parsed !== null && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

/**
 * Walk events and collect per-skill tool usage.
 * @param {object[]} events - decoded session events.
 * @param {{window?: number}} [options] - tool calls counted after each skill load.
 * @returns {Array<{skill: string, tools: Map<string, number>}>}
 */
export function collectSkillToolEvidence(events, { window = 8 } = {}) {
  const rows = []
  let current = null
  let remaining = 0
  // #383: a native `tool/call` does not carry isError; the failure arrives on
  // the matching `tool/result` (message.isError). Loads WAIT for their verdict:
  // one with a call id only opens its window when that id's result succeeds, one
  // without (older serial logs) waits for the next non-loader call. This keeps a
  // late failure from retracting an already-open window and keeps a sibling
  // tool's failure from cancelling a load that actually succeeded (#383 review).
  const pending = []
  const failedCalls = new Set()
  const resultId = (data) => data?.message?.toolCallId ?? data?.message?.callId ?? data?.callId ?? null

  const commitPending = () => {
    if (pending.length === 0) return
    const row = pending.shift().row
    current = row
    rows.push(row)
    remaining = window
  }

  for (const event of events) {
    // A failed result cancels the load that is still awaiting its verdict — but
    // only when the result belongs to that load. Results can interleave (#383
    // review: pairing by position mis-cancels a pending load), so the tool name
    // is kept on the pending row and compared here.
    if (event?.type === 'tool/result') {
      const data = event.data
      if (!data) continue
      const id = resultId(data)
      if (data.message?.isError === true && id !== null) failedCalls.add(id)
      // Pair by call id when both sides carry one; otherwise by tool NAME, and
      // only with an id-less load (an unnamed result must not claim a load whose
      // own id-carrying result may still be in flight).
      const index = id !== null
        ? pending.findIndex((entry) => entry.id === id)
        : pending.findIndex((entry) => entry.id === null && entry.tool === (typeof data.name === 'string' ? data.name : 'skill'))
      if (index !== -1 && index < pending.length) {
        const failed = data.message?.isError === true
        if (failed) pending.splice(index, 1)
        else commitPending()
      }
      continue
    }
    if (!event || !TOOL_EVENTS.has(event.type)) continue
    const data = event.data
    if (!data || typeof data !== 'object') continue
    const name = data.name
    if (typeof name !== 'string' || name.length === 0) continue

    if (LOADER_TOOLS.has(name)) {
      // A failed load did not put anything in context, so it must not open a
      // window of witnessed use (same rule as handoff.mjs). Only dispatch
      // events carry isError; tool/call reports failure on tool/result.
      if (data.isError === true) continue
      const args = parseArguments(data.arguments)
      const skill = args && typeof args.name === 'string' ? args.name : null
      if (skill !== null) {
        const id = data.callId ?? data.toolCallId ?? null
        if (id === null || !failedCalls.has(id)) pending.push({ id, tool: name, row: { skill, tools: new Map() } })
      }
      continue
    }

    // A non-loader call commits the pending loads that have NO id (older serial
    // logs have no verdict to wait for). An id-carrying load keeps waiting: a
    // late failure must not leave a window open on a skill that never loaded.
    while (pending.length > 0 && pending[0].id === null) commitPending()
    if (current === null) continue
    if (remaining <= 0) {
      current = null
      continue
    }
    current.tools.set(name, (current.tools.get(name) ?? 0) + 1)
    remaining -= 1
  }

  commitPending()
  return rows
}

/** The newest N session logs on disk, newest first. */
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

/** Skill → tool edges actually observed in recent session logs. */
export function collectSessionEdges(warnings) {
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
