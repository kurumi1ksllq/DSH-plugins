/**
 * Global loader-entry enablement, written into the profile's patch file.
 *
 * The profile composes its plugin tree from bundle layers plus
 * `cordis.patch.yml`; the last patch that names an id wins. `pluginManager`
 * (when this installation has it) persists a switch through
 * `writePluginEnabled`, which edits that same file. This module is the fallback
 * for installations without the manager, and the writer the tests drive: it only
 * touches a trailing override that holds nothing but `id` and `disabled`, so a
 * block carrying `config` or comments is never rewritten — a new override is
 * appended after it instead.
 */

import { existsSync, readFileSync } from 'node:fs'

import { atomicWrite } from './atomic-write.js'

const PLAIN_ID = /^[A-Za-z0-9_./@-]+$/
const ID_LINE = /^-\s*id:\s*(.+)$/
const FIELD_LINE = /^\s+([A-Za-z0-9_-]+):\s*(.*)$/

/**
 * The id a patch addresses: `include:` is a tree prefix, not part of the id.
 *
 * It lives beside the patch reader because every caller is a patch caller: the
 * snapshot classifier and the global switch must derive the id identically, or
 * a row is reported under one id and written under another (#531 moved this out
 * of the snapshot aggregator, which only ever borrowed it).
 */
export function patchIdOf(entry) {
  const id = typeof entry.options?.id === 'string' ? entry.options.id : entry.id
  return typeof id === 'string' ? id.replace(/^include:/, '') : String(id)
}

function quoteId(id) {
  return PLAIN_ID.test(id) ? id : JSON.stringify(id)
}

/**
 * Drop a YAML inline comment from a scalar: ` # …` outside quotes.
 *
 * Patch files are user-editable YAML and this module preserves comments, so the
 * id parser must ignore one instead of folding it into the value (#380). A `#`
 * inside quotes is part of the value (`"a#b"`), not a comment.
 */
function stripInlineComment(raw) {
  const value = String(raw ?? '')
  let quote = null
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index]
    if (quote !== null) {
      if (char === quote) quote = null
      continue
    }
    // Only a quote that STARTS the scalar opens quoting: `it's` is a plain
    // YAML scalar whose apostrophe is just a character (#380 review).
    if (char === '"' || char === "'") {
      if (index === 0 || /\s/.test(value[index - 1])) quote = char
      continue
    }
    if (char === '#' && (index === 0 || /\s/.test(value[index - 1]))) {
      return value.slice(0, index).trimEnd()
    }
  }
  return value
}

function unquote(raw) {
  const value = raw.trim()
  if (value.length >= 2 && ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))) {
    return value.slice(1, -1)
  }
  return value
}

/**
 * Inspect one top-level sequence item.
 * @returns {{simple: boolean, id?: string, disabledIndex?: number, disabled?: boolean}}
 */
function inspectBlock(block) {
  const first = ID_LINE.exec(block[0] ?? '')
  if (first === null) return { simple: false }
  let disabledIndex
  let disabled
  for (let index = 1; index < block.length; index += 1) {
    const line = block[index]
    if (line.trim() === '') continue
    const field = FIELD_LINE.exec(line)
    if (field === null) return { simple: false }
    const [, key, rawValue] = field
    if (key !== 'disabled') return { simple: false }
    const value = stripInlineComment(rawValue).trim()
    if (value !== 'true' && value !== 'false') return { simple: false }
    disabledIndex = index
    disabled = value === 'true'
  }
  return { simple: true, id: unquote(stripInlineComment(first[1])), disabledIndex, disabled }
}

/**
 * Turn an enablement switch into patch text.
 * @param {string} text - current patch file text.
 * @param {{id: string, enabled: boolean}} input
 * @returns {{text: string, changed: boolean}}
 */
export function setPatchEnabled(text, { id, enabled }) {
  const source = typeof text === 'string' ? text : ''
  const eol = source.includes('\r\n') ? '\r\n' : '\n'
  const desired = enabled !== true

  if (source.trim() === '' || source.trim() === '[]') {
    // An empty sequence cannot be appended to; replace it with the one override.
    const kept = source
      .split(/\r?\n/)
      .filter((line) => line.trim() !== '[]')
      .join(eol)
      .replace(/\s+$/, '')
    const head = kept.length === 0 ? '' : kept + eol
    return { text: `${head}- id: ${quoteId(id)}${eol}  disabled: ${String(desired)}${eol}`, changed: true }
  }

  const lines = source.split(/\r?\n/)
  const starts = []
  for (let index = 0; index < lines.length; index += 1) {
    if (/^-(?:\s|$)/.test(lines[index])) starts.push(index)
  }

  let target
  for (let index = 0; index < starts.length; index += 1) {
    const from = starts[index]
    const to = index + 1 < starts.length ? starts[index + 1] : lines.length
    const block = lines.slice(from, to)
    const info = inspectBlock(block)
    if (info.simple && info.id === id) target = { from, to, block, info }
  }

  if (target === undefined) {
    const base = source.endsWith('\n') ? source : source + eol
    const block = `- id: ${quoteId(id)}${eol}  disabled: ${String(desired)}${eol}`
    return { text: base + block, changed: true }
  }

  const { from, info } = target
  if (info.disabledIndex !== undefined) {
    if (info.disabled === desired) return { text: source, changed: false }
    lines[from + info.disabledIndex] = `  disabled: ${String(desired)}`
  } else {
    if (desired === false) return { text: source, changed: false }
    lines.splice(from + 1, 0, `  disabled: ${String(desired)}`)
  }
  return { text: lines.join(eol), changed: true }
}

/**
 * Persist one switch into a patch file.
 * @param {string} file - profile patch path (`cordis.patch.yml`).
 * @param {{id: string, enabled: boolean}} input
 * @returns {{path: string, changed: boolean}}
 */
export function writePatchEnabled(file, { id, enabled }) {
  const text = existsSync(file) ? readFileSync(file, 'utf8') : ''
  const next = setPatchEnabled(text, { id, enabled })
  if (!next.changed) return { path: file, changed: false }
  const eol = next.text.includes('\r\n') ? '\r\n' : '\n'
  // #270:这个文件决定宿主能不能起来,中断时被截断就等于「宿主起不来」。
  atomicWrite(file, next.text.endsWith('\n') ? next.text : next.text + eol)
  return { path: file, changed: true }
}

/**
 * Which patch layer defines a loader id, per the compositor's order
 * (bundle patches, then the profile patch, then the home patch last).
 * The home layer is applied over the profile one, so when both name the id
 * the home definition decides the final state.
 * @param {{id: string, profilePatch: string|null, homePatch: string|null}} input
 *   raw patch file texts (`null` when the file does not exist).
 * @returns {'home'|'profile'|null} `null` when no patch layer defines the id.
 */
export function patchLayerOf({ id, profilePatch, homePatch }) {
  if (definedIds(homePatch).has(id)) return 'home'
  if (definedIds(profilePatch).has(id)) return 'profile'
  return null
}

/**
 * The ids one patch text DEFINES — entries that introduce a loader row, not the
 * bare `{id, disabled}` overrides this module (and the plugin manager) writes.
 * Two shapes count:
 * - a top-level `- id: X` entry carrying fields beyond `disabled`
 *   (name/options/config — the hand-edited and gateway shapes), and
 * - ids nested in a top-level `- insert:` sequence at the children's own
 *   indentation (the shape `rea setup` writes into the home patch).
 * A bare `{id, disabled}` block is an override marker: counting it would let a
 * stale dead write (#88-era manager residue) claim the layer and poison the
 * routing forever.
 *
 * Line-based on purpose: patch files are user-editable YAML where comments must
 * survive, and this module never adds a runtime dependency. Flow-style
 * collections (`- {id: x}`) are not recognized — conservative, they just read
 * as "not defined here".
 * @param {string|null} text
 * @returns {Set<string>} defined ids, unquoted.
 */
export function definedIds(text) {
  const ids = new Set()
  if (typeof text !== 'string' || text.length === 0) return ids
  const lines = text.split(/\r?\n/)
  const starts = []
  for (let index = 0; index < lines.length; index += 1) {
    if (/^-(?:\s|$)/.test(lines[index])) starts.push(index)
  }
  for (let s = 0; s < starts.length; s += 1) {
    const from = starts[s]
    const to = s + 1 < starts.length ? starts[s + 1] : lines.length
    const head = ID_LINE.exec(lines[from])
    if (head !== null) {
      // A definition carries fields beyond `disabled`; id+disabled only is the
      // override shape `setPatchEnabled` writes.
      let defines = false
      for (let index = from + 1; index < to; index += 1) {
        const field = FIELD_LINE.exec(lines[index])
        if (field !== null && field[1] !== 'disabled') {
          defines = true
          break
        }
      }
      if (defines) ids.add(unquote(stripInlineComment(head[1])))
      continue
    }
    if (!/^-(?:\s*)insert:\s*(#.*)?$/.test(lines[from])) continue
    // Direct children of the insert sequence sit at the shallowest `- ` indent
    // inside the block; deeper `- id:` lines are data (config lists), not rows.
    let childIndent = null
    const children = []
    for (let index = from + 1; index < to; index += 1) {
      const item = /^(\s*)-(?:\s|$)/.exec(lines[index])
      if (item === null) continue
      const indent = item[1].length
      if (childIndent === null || indent < childIndent) {
        childIndent = indent
        children.length = 0
      }
      if (indent === childIndent) children.push(index)
    }
    for (const index of children) {
      const nested = ID_LINE.exec(lines[index].trim())
      if (nested !== null) ids.add(unquote(stripInlineComment(nested[1])))
    }
  }
  return ids
}
