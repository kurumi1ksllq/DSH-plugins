/**
 * Global skill enablement, on disk.
 *
 * A skill is "globally disabled" exactly when its frontmatter carries
 * `disable-model-invocation: true` — that is the flag `@deepseek-ai/dsh-skill-filesystem`
 * reads, and it is how this machine's office-* placeholder stubs stay out of the
 * model-facing catalog. There is no config-level deny list to write instead, so a
 * global switch has to edit the skill's own SKILL.md.
 *
 * The edit is deliberately surgical: only the one frontmatter line changes. The
 * BOM, the line endings (Windows editors write CRLF), every other frontmatter key,
 * the closing delimiter and the whole body stay byte-identical.
 */

import { existsSync, readFileSync } from 'node:fs'
import { atomicWrite } from './atomic-write.js'

const FLAG = 'disable-model-invocation'

function fail(code, message) {
  const error = new Error(message)
  error.code = code
  return error
}

/**
 * Split a SKILL.md into the parts an edit must preserve.
 * @param {string} source - raw file text.
 * @returns {{bom: string, eol: string, open: string, lines: string[], close: string}}
 */
function splitFrontmatter(source) {
  const bom = source.startsWith('\uFEFF') ? '\uFEFF' : ''
  const body = source.slice(bom.length)
  // #272 F1: a MIXED-endings file (a Windows editor rewrote a few lines) used to
  // pick one eol for the whole block and split on it — the other endings'
  // lines fused together, and the flag edit then duplicated or swallowed whole
  // lines. Lines are now split on \n with their own terminator kept, and the
  // terminator rides back onto the line it came from.
  const eol = body.includes('\r\n') ? '\r\n' : '\n'
  const open = /^---[ \t]*\r?\n/.exec(body)
  if (open === null) throw fail('no-frontmatter', 'SKILL.md 没有 YAML frontmatter')

  const contentStart = open[0].length
  // The closing delimiter is the first line that is exactly `---` (trailing
  // spaces allowed). A `---` inside a folded value would be indented, so a
  // column-0 match is the delimiter the skill loader itself uses.
  let cursor = contentStart
  while (cursor <= body.length) {
    const next = body.indexOf('\n', cursor)
    const lineEnd = next === -1 ? body.length : next
    const line = body.slice(cursor, lineEnd).replace(/\r$/, '')
    if (line.trimEnd() === '---') {
      const close = body.slice(cursor)
      const raw = body.slice(contentStart, cursor)
      // Each logical line carries the terminator it was found with ('' on the
      // last line when the block does not end with one).
      const lines = []
      if (raw.length > 0) {
        for (const part of raw.split('\n')) {
          const hasCr = part.endsWith('\r')
          lines.push({ text: hasCr ? part.slice(0, -1) : part, eol: hasCr ? '\r\n' : '\n' })
        }
        const last = lines[lines.length - 1]
        if (last.text === '' && last.eol === '\n') lines.pop()
      }
      return { bom, eol, open: body.slice(0, contentStart), lines, close }
    }
    if (next === -1) break
    cursor = next + 1
  }
  throw fail('no-frontmatter', 'SKILL.md 的 frontmatter 没有结束分隔符')
}

/**
 * Pure frontmatter edit: add, rewrite or drop the disable flag.
 * @param {string} source - raw SKILL.md text.
 * @param {boolean} enabled - desired state.
 * @returns {{text: string, changed: boolean}}
 */
export function applySkillEnabled(source, enabled) {
  const { bom, eol, open, lines, close } = splitFrontmatter(source)
  const flagRe = new RegExp(`^${FLAG}\\s*:`)
  const index = lines.findIndex((line) => flagRe.test(line.text))
  let changed = false

  if (enabled) {
    if (index !== -1) {
      lines.splice(index, 1)
      changed = true
    }
  } else if (index === -1) {
    lines.push({ text: `${FLAG}: true`, eol })
    changed = true
  } else {
    // #272 F2: a hand-written trailing comment on the flag line survives the
    // rewrite — it is information about why the flag was set.
    const line = lines[index].text
    const colon = line.indexOf(':')
    const tail = /^[^#]*?(#.*)$/.exec(line.slice(colon + 1))
    const already = /^\s*true\s*(#.*)?$/i.test(line.slice(colon + 1))
    if (already) return { text: source, changed: false }
    lines[index] = { text: `${FLAG}: true${tail ? ` ${tail[1]}` : ''}`, eol: lines[index].eol }
    changed = true
  }

  if (!changed) return { text: source, changed: false }
  const content = lines.map((line) => line.text + line.eol).join('')
  return { text: `${bom}${open}${content}${close}`, changed: true }
}

/** Whether the skill's frontmatter currently hides it from the model catalog. */
export function isSkillDisabled(source) {
  try {
    const { lines } = splitFrontmatter(source)
    const line = lines.find((row) => new RegExp(`^${FLAG}\\s*:`).test(row.text))
    return line !== undefined && /^\s*true\s*(#.*)?$/i.test(line.text.slice(line.text.indexOf(':') + 1))
  } catch {
    return false
  }
}

/**
 * Flip one skill file's global enablement.
 * @param {{path: string, enabled: boolean}} input
 * @returns {{ok: true, path: string, changed: boolean}}
 */
export function setSkillEnabled({ path, enabled }) {
  if (typeof path !== 'string' || path.length === 0) throw fail('missing-file', '技能没有磁盘路径')
  if (!existsSync(path)) throw fail('missing-file', `技能文件不存在：${path}`)
  const source = readFileSync(path, 'utf8')
  const { text, changed } = applySkillEnabled(source, enabled === true)
  // #270/#272: SKILL.md is the file that decides whether a skill loads at all;
  // a truncated write would disable or strand it invisibly.
  if (changed) atomicWrite(path, text)
  return { ok: true, path, changed }
}
