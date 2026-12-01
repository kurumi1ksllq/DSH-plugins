// Read audit log for dsh-credential-vault: one JSON line per credential read,
// appended under the vault directory. Best-effort — a failing append never fails
// the tool call itself.
//
// A record answers "who read what, how did they find it, and did they use the
// safe path": `sessionId` attributes the read to one agent session, `resolvedBy`
// names the matching rule that produced the credential, and `action` separates
// the zero-plaintext `use` path from the audited `reveal` escape hatch.
// No record ever contains a value.

import { chmodSync, closeSync, existsSync, fchmodSync, openSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Test-only hooks for `trimAudit` (#325 review). A mutable object rather than a
 * parameter so the production signature stays `trimAudit(dir)`.
 */
export const auditTestHooks = { failRename: false }

export const AUDIT_FILE = 'audit.log'
export const AUDIT_MAX_LINES = 2000

/** Warn once per process when the audit file mode cannot be tightened (#103 D11). */
let modeWarned = false

/** How many appends between self-trim checks (issue-232). */
export const TRIM_CHECK_EVERY = 25

/** Appends since the last self-trim check, shared across vault directories in
 * this process. Per-directory counting would be more precise; the cost of being
 * off by a few writes is a trim that runs a little later, so the simpler counter
 * stays. */
let writesSinceTrim = 0

/** Append one audit record. Fields never include secret material. */
export function appendAudit(dir, record) {
  const line = JSON.stringify({
    at: new Date().toISOString(),
    name: record.name ?? null,
    outcome: record.outcome ?? 'ok',
    source: record.source ?? 'tool',
    ...(typeof record.action === 'string' && record.action.length > 0 ? { action: record.action } : {}),
    ...(typeof record.sessionId === 'string' && record.sessionId.length > 0 ? { sessionId: record.sessionId } : {}),
    ...(typeof record.resolvedBy === 'string' && record.resolvedBy.length > 0
      ? { resolvedBy: record.resolvedBy }
      : {}),
    ...('reason' in record ? { reason: String(record.reason).slice(0, 200) } : {}),
    ...(Number.isFinite(record.bytes) ? { bytes: record.bytes } : {}),
    ...(typeof record.filename === 'string' && record.filename.length > 0 ? { filename: record.filename } : {}),
  }) + '\n'
  try {
    // The log names which credentials were read and when: keep it 0600 like the
    // vault itself, even when an older file was created with a wider mode.
    const file = join(dir, AUDIT_FILE)
    const fd = openSync(file, 'a', 0o600)
    try {
      try {
        fchmodSync(fd, 0o600)
      } catch {
        // fchmod on an append fd is refused on some platforms; fall back to a
        // path chmod and warn once instead of silently keeping 0644 forever
        // (observed in the field, #103 D11).
        try {
          chmodSync(file, 0o600)
        } catch (chmodError) {
          if (!modeWarned) {
            modeWarned = true
            console.warn('credential: audit log mode cannot be tightened to 0600 (' + chmodError.message + ')')
          }
        }
      }
      writeFileSync(fd, line, 'utf8')
    } finally {
      closeSync(fd)
    }
  } catch {
    /* diagnostics only */
  }
  // issue-232: the tool path (model use/reveal) only ever calls appendAudit, and
  // the HTTP route's trimAudit never runs in a session that keeps the panel shut.
  // Checking every Nth write keeps the cost off the hot path while bounding the
  // file; trimAudit itself keeps every reveal record.
  writesSinceTrim += 1
  if (writesSinceTrim >= TRIM_CHECK_EVERY) {
    writesSinceTrim = 0
    trimAudit(dir)
  }
}

/** Read the last `limit` audit records, newest first. */
export function readAudit(dir, limit = 100) {
  const file = join(dir, AUDIT_FILE)
  if (!existsSync(file)) return []
  const lines = readFileSync(file, 'utf8').split('\n').filter((line) => line.length > 0)
  const capped = typeof limit === 'number' && limit > 0 ? limit : 100
  return lines
    .slice(-capped)
    .reverse()
    .map((line) => {
      try {
        return JSON.parse(line)
      } catch {
        return { at: null, name: null, outcome: 'corrupt', source: null }
      }
    })
}

/**
 * Trim the audit file to the most recent AUDIT_MAX_LINES lines, keeping every
 * reveal record. Called after an append; failure is reported on the console.
 */
export function trimAudit(dir) {
  // Declared outside the try: the catch must be able to clear it even when the
  // failure happened before it was assigned (#325).
  let tmp = null
  try {
    const file = join(dir, AUDIT_FILE)
    if (!existsSync(file)) return
    const lines = readFileSync(file, 'utf8').split('\n').filter((line) => line.length > 0)
    if (lines.length <= AUDIT_MAX_LINES) return
    // T4.vault M6: reveal records are the audited plaintext escape hatch — the
    // whole point of writing them is that the user can later answer "who saw
    // the value". Dropping them when the log rolls over would defeat that, so
    // a trim keeps EVERY reveal line and fills the remaining budget with the
    // most recent ordinary lines (chronological order preserved).
    // Decorate-sort-undecorate: parse each line ONCE (a comparator that re-parses
    // costs ~2·n·log n JSON.parse calls on every trim, and the API trims after
    // every request once the log is past the cap).
    const decorated = lines.map((line) => {
      let keep = false
      let time = Infinity
      try {
        const record = JSON.parse(line)
        keep = record?.action === 'reveal'
        time = Date.parse(record?.at ?? null)
        if (Number.isNaN(time)) time = Infinity
      } catch {
        // A corrupt line has no audit value worth protecting either way.
      }
      return { line, keep, time }
    })
    const protectedLines = decorated.filter((d) => d.keep)
    const ordinary = decorated.filter((d) => !d.keep)
    const budget = Math.max(0, AUDIT_MAX_LINES - protectedLines.length)
    // `ordinary.slice(-budget)` is WRONG when the budget is 0: `slice(-0)` is
    // `slice(0)` — the whole array. The budget reaches 0 as soon as the log holds
    // AUDIT_MAX_LINES reveal records, and then every trim wrote every ordinary
    // line back: the file never shrank, the over-cap check stayed true for good,
    // and every later self-trim re-read and re-sorted a growing log (#323).
    const keptOrdinary = budget === 0 ? [] : ordinary.slice(-budget)
    const kept = [...protectedLines, ...keptOrdinary]
      .sort((a, b) => a.time === b.time ? 0 : a.time < b.time ? -1 : 1)
      .map((d) => d.line)
    // Rewrite through a 0600 temp file + rename: an in-place writeFileSync used
    // to leave a truncated audit log behind on a crash, and silently kept the
    // legacy 0644 mode of an older file (#103 D2/D11).
    tmp = `${file}.tmp-${process.pid}-${Date.now()}`
    if (auditTestHooks.failRename === true) {
      // Test-only: fail after the temp file exists, so the cleanup path runs.
      writeFileSync(tmp, kept.join(String.fromCharCode(10)) + String.fromCharCode(10), 'utf8')
      throw new Error('audit trim aborted before the rename')
    }
    const fd = openSync(tmp, 'wx', 0o600)
    try {
      writeFileSync(fd, kept.join('\n') + '\n', 'utf8')
      fchmodSync(fd, 0o600)
    } finally {
      closeSync(fd)
    }
    renameSync(tmp, file)
  } catch (error) {
    // #325: a failure here left the temp file behind (the exclusive write means
    // the next trim also failed), and nothing in the code cleaned it up. Remove
    // our own temp and leave a diagnostic so the failure is not silent.
    if (tmp !== null) rmSync(tmp, { force: true })
    console.warn(`[vault] audit trim failed for ${join(dir, AUDIT_FILE)}: ${error?.message ?? error}`)
  }
}

/**
 * Remove audit temp files left behind by an interrupted trim.
 *
 * The name is `${AUDIT_FILE}.tmp-<pid>-<ts>`, so the pattern is predictable; a
 * process that died between writing the temp and renaming it can otherwise leave
 * a full copy of the audit log in the vault forever (#325).
 * @param {string} dir
 */
export function sweepAuditTmp(dir) {
  let names
  try {
    names = readdirSync(dir)
  } catch {
    return
  }
  const prefix = `${AUDIT_FILE}.tmp-`
  for (const name of names) {
    if (!name.startsWith(prefix)) continue
    // Two DSH processes may share one vault. A temp file whose pid is still
    // alive and that is recent belongs to another process mid-trim: deleting it
    // would make that trim fail (#325 review).
    const [pidText, tsText] = name.slice(prefix.length).split('-')
    const pid = Number(pidText)
    const startedAt = Number(tsText)
    const alive = Number.isInteger(pid) && pid > 0 && isProcessAlive(pid)
    const age = Date.now() - (Number.isFinite(startedAt) ? startedAt : 0)
    if (alive && age < STALE_AUDIT_TMP_MS) continue
    try {
      rmSync(join(dir, name), { force: true })
    } catch { /* best effort */ }
  }
}

/** How long another process's audit temp file is left alone. */
const STALE_AUDIT_TMP_MS = 10 * 60 * 1000

/** `kill(pid, 0)` is the portable liveness probe; EPERM means "alive, not ours". */
function isProcessAlive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error?.code === 'EPERM'
  }
}
