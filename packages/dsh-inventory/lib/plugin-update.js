/**
 * The decision half of "update the plugins from the Plugins page" (issue #45).
 *
 * Everything here is about deciding whether an update may start, and what it
 * would change. Nothing here moves a file: the route that calls this does that,
 * and only after `checkUpdatable` says yes.
 *
 * Why the gate is strict: a recomposition is not a transaction. When the
 * replacement code fails to import, dsh-hmr stops the old version and reports
 * `failed` — it never restores it ("旧版本不会被恢复", dsh-hmr README.zh.md). So
 * every refusal that can be detected on disk must happen before the checkout
 * moves, and the refusal has to name the thing that is in the way.
 */

import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'

/** Async child process: spawn with timeout + stdout cap, failure is a value. */
/**
 * How to spawn one command on this platform.
 *
 * Windows package managers are shims, not executables: `pnpm` is an extensionless
 * shell script beside `pnpm.cmd`, so `spawn('pnpm', { shell: false })` fails with
 * ENOENT and every update that needs install/build was rolled back (#378).
 * A bare name is therefore run through the shell; real paths and `*.exe` keep the
 * direct spawn (git works today and quoting must not change).
 * @param {string} file
 * @param {string[]} args
 * @param {NodeJS.Platform} [platform]
 * @returns {{file?: string, args?: string[], command?: string, shell: boolean}}
 */
const WIN_SHIMS = new Set(['pnpm', 'npm', 'npx', 'yarn', 'corepack'])

export function resolveSpawn(file, args, platform = process.platform) {
  const argv = Array.isArray(args) ? args.map(String) : []
  const looksLikePath = /[\/]/.test(file) || /\.(?:exe|cmd|bat)$/i.test(file)
  if (platform !== 'win32' || looksLikePath || !WIN_SHIMS.has(file.toLowerCase())) {
    return { file, args: argv, shell: false }
  }
  const quote = (value) => (/[\s"]/.test(value) ? `"${value.replace(/"/g, '\\"')}"` : value)
  return { command: [file, ...argv.map(quote)].join(' '), shell: true }
}

function runCapture(file, args, { cwd, timeoutMs = 30_000, maxBuffer = 8 * 1024 * 1024 } = {}) {
  return new Promise((resolve) => {
    let child
    try {
      const plan = resolveSpawn(file, args)
      child = plan.command !== undefined
        ? spawn(plan.command, { cwd, shell: true, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
        : spawn(plan.file, plan.args, { cwd, shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    } catch (error) {
      resolve({ ok: false, error: String(error?.message ?? error) })
      return
    }
    let stdout = ''
    let stderr = ''
    let stdoutBytes = 0
    let stderrBytes = 0
    let killed = null
    let settled = false
    const finish = (value) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(value)
    }
    const kill = (why) => {
      if (killed !== null) return
      killed = why
      try { child.kill('SIGKILL') } catch { /* already gone */ }
    }
    const timer = setTimeout(() => kill(`timeout after ${timeoutMs}ms`), timeoutMs)
    child.stdout?.on('data', (chunk) => {
      // #277 R8 F1: track the running byte total — re-measuring the whole
      // accumulated string per chunk was O(n²) on chatty installs.
      stdoutBytes += chunk.length
      stdout += chunk
      if (stdoutBytes > maxBuffer) kill('output exceeded maxBuffer')
    })
    child.stderr?.on('data', (chunk) => {
      stderrBytes += chunk.length
      stderr += chunk
      if (stderrBytes > maxBuffer) kill('output exceeded maxBuffer')
    })
    child.on('error', (error) => finish({ ok: false, error: String(error?.message ?? error) }))
    child.on('close', (code) => {
      if (killed !== null) finish({ ok: false, error: killed, stdout, stderr, exitCode: code ?? -1 })
      else finish({ ok: true, stdout, stderr, exitCode: code ?? -1 })
    })
  })
}

/** Run git and capture stdout; a failure is a value, not an exception. Async so
 * long git operations (fetch, pnpm install in performUpdate) never block the
 * host event loop (issue-230 ticket B). */
export async function gitIn(dir, args, options = {}) {
  const result = await runCapture('git', ['-C', dir, ...args], {
    timeoutMs: options.timeoutMs ?? 30_000,
    maxBuffer: 4 * 1024 * 1024,
  })
  if (result.ok !== true) return { ok: false, error: result.error }
  if (result.exitCode !== 0) {
    const stderr = result.stderr.trim()
    return { ok: false, error: stderr.length > 0 ? stderr : `git exited ${result.exitCode}` }
  }
  return { ok: true, stdout: result.stdout }
}

/**
 * What the local checkout looks like right now.
 *
 * `branch: null` means detached HEAD — an update would move a checkout nobody
 * is on, so the caller refuses rather than guessing which branch to advance.
 *
 * @param {string} dir
 * @returns {{ok: boolean, branch?: string|null, head?: string, clean?: boolean, dirty?: string[], error?: string}}
 */
export async function readCheckoutState(dir) {
  const top = await gitIn(dir, ['rev-parse', '--is-inside-work-tree'])
  if (top.ok !== true || top.stdout.trim() !== 'true') {
    return { ok: false, error: `not a git repository: ${dir}` }
  }

  const head = await gitIn(dir, ['rev-parse', 'HEAD'])
  if (head.ok !== true) return { ok: false, error: `cannot read HEAD: ${head.error}` }

  const branch = await gitIn(dir, ['symbolic-ref', '--quiet', '--short', 'HEAD'])
  const status = await gitIn(dir, ['status', '--porcelain'])
  if (status.ok !== true) return { ok: false, error: `cannot read status: ${status.error}` }

  const dirty = status.stdout
    .split('\n')
    .filter((line) => line.length > 0)
    // Porcelain v1 is `XY <path>`: the status letters are fixed columns, and a
    // modified-but-tracked file starts with a SPACE (` M path`). Trimming first
    // would eat two characters of the path.
    .map((line) => line.slice(3).replace(/\s+$/, ''))

  return {
    ok: true,
    branch: branch.ok === true ? branch.stdout.trim() : null,
    head: head.stdout.trim(),
    clean: dirty.length === 0,
    dirty,
  }
}

/**
 * name → version, read from the `packages/**\/package.json` files of a ref.
 *
 * Only files some way under `packages/` count: the workspace root has a name and
 * a version too, and it is not a bundle. A file that is not JSON is skipped —
 * a broken package.json in a future commit is a reason to show fewer rows, not
 * to fail the whole read.
 *
 * @param {{path: string, text: string}[]} files
 * @returns {Record<string, string>}
 */
export function parsePackagesVersions(files) {
  const versions = {}
  for (const file of files) {
    if (typeof file?.path !== 'string' || !file.path.startsWith('packages/')) continue
    let manifest
    try {
      manifest = JSON.parse(file.text)
    } catch {
      continue
    }
    if (typeof manifest?.name !== 'string' || typeof manifest?.version !== 'string') continue
    versions[manifest.name] = manifest.version
  }
  return versions
}

/**
 * How the local HEAD relates to the target: `same`, `behind`, `ahead`, `diverged`.
 *
 * Read with `rev-list --count` on both sides rather than `merge-base --is-ancestor`
 * alone, because "behind by 3" is what the button's tooltip should say.
 *
 * @param {string} dir
 * @param {string} target
 * @returns {{relation: 'same'|'behind'|'ahead'|'diverged'|'unknown', ahead: number, behind: number}}
 */
export async function relationTo(dir, target) {
  const counts = await gitIn(dir, ['rev-list', '--left-right', '--count', `HEAD...${target}`])
  if (counts.ok !== true) return { relation: 'unknown', ahead: 0, behind: 0 }
  const [aheadText = '0', behindText = '0'] = counts.stdout.trim().split(/\s+/)
  const ahead = Number(aheadText)
  const behind = Number(behindText)
  if (ahead === 0 && behind === 0) return { relation: 'same', ahead, behind }
  if (ahead === 0) return { relation: 'behind', ahead, behind }
  if (behind === 0) return { relation: 'ahead', ahead, behind }
  return { relation: 'diverged', ahead, behind }
}

/**
 * The gate. Pure: takes facts, returns a verdict, touches nothing.
 *
 * Order matters — the first thing that blocks is the one reported, and it is
 * reported before any caller could have moved a file.
 *
 * @param {{state: object, local: {name: string, version?: string}[], remote: Record<string, string>,
 *          targetHead: string, relation: string}} facts
 * @returns {{ok: boolean, reason?: string, detail?: string, changed?: {name: string, from: string, to: string}[]}}
 */
export function checkUpdatable(facts) {
  const { state, local = [], remote = {}, targetHead, relation } = facts

  if (state?.ok !== true) {
    return { ok: false, reason: 'no-checkout', detail: state?.error ?? 'the plugin checkout is unreadable' }
  }
  if (state.branch === null || state.branch === undefined) {
    return {
      ok: false,
      reason: 'detached',
      detail: 'HEAD is not on a branch, so there is no branch to advance',
    }
  }
  if (state.clean !== true) {
    const dirty = Array.isArray(state.dirty) ? state.dirty : []
    return {
      ok: false,
      reason: 'dirty-tree',
      detail: `uncommitted changes: ${dirty.slice(0, 5).join(', ')}${dirty.length > 5 ? ', …' : ''}`,
    }
  }
  if (relation === 'diverged') {
    return {
      ok: false,
      reason: 'not-fast-forwardable',
      detail: 'the checkout and the target have both moved; a merge would need a human',
    }
  }
  if (relation === 'same' || state.head === targetHead) {
    return { ok: false, reason: 'up-to-date', detail: 'the checkout already is at the target' }
  }
  if (relation === 'ahead') {
    // Local commits the target does not have: `merge --ff-only` would be a no-op
    // and the recomposition it triggered would be pure cost.
    return {
      ok: false,
      reason: 'ahead-of-target',
      detail: 'the checkout has commits the target does not have; nothing to fast-forward',
    }
  }
  if (relation !== 'behind') {
    // Includes 'unknown': a relation we could not read is not permission to move.
    return { ok: false, reason: 'unknown-relation', detail: 'cannot tell how the checkout relates to the target' }
  }

  const changed = []
  for (const item of local) {
    const to = remote[item.name]
    if (typeof to !== 'string') continue
    if (typeof item.version === 'string' && item.version === to) continue
    changed.push({ name: item.name, from: item.version ?? '?', to })
  }

  return { ok: true, changed }
}

/**
 * Run one update, in the only order that is safe.
 *
 * 1. the gate decides (nothing moves on a refusal),
 * 2. the checkout moves,
 * 3. the caller is answered,
 * 4. a recomposition is requested.
 *
 * Steps 3 and 4 are in that order because the bundle being updated is often the
 * one answering: `reconcileProfile` stops the affected rows (waiting on their
 * fibers) before it recomposes, so a response written after step 4 may never be
 * written at all.
 *
 * A failure in step 4 is reported as a failure of *that* stage and nothing else.
 * dsh-hmr does not restore the replaced version ("旧版本不会被恢复"), so the
 * honest instruction is "fix the files and update again", never "rolled back".
 *
 * @param {{gate: object, respond: () => void, moveCheckout: () => Promise<object>,
 *          reconcile?: () => Promise<object>}} steps
 * @returns {Promise<object>}
 */
export async function runUpdate({ gate, respond, moveCheckout, reconcile }) {
  if (gate?.ok !== true) {
    return {
      ok: false,
      stage: 'gate',
      reason: gate?.reason ?? 'refused',
      detail: gate?.detail ?? 'the update was refused before anything moved',
    }
  }

  const moved = await moveCheckout()
  // The responder is given the mover's outcome, not the gate's prediction: a
  // failed fetch or a refused fast-forward has to reach the browser as a failure,
  // or the panel reports "updated" for a checkout that never moved.
  respond(moved ?? {})
  if (moved?.ok !== true) {
    return { ok: false, stage: 'checkout', error: moved?.error ?? 'the checkout did not move' }
  }

  const summary = { ok: true, changed: moved.changed ?? gate.changed ?? [], from: moved.from, to: moved.to }

  if (typeof reconcile !== 'function') {
    // No hmr service (headless / SDK profiles): the files are new but the running
    // process still has the old code. Say so instead of pretending.
    return { ...summary, restart: { application: 'restart-required', restartReason: 'no-hmr' } }
  }

  try {
    const result = (await reconcile()) ?? {}
    const pending = Array.isArray(result.pending) ? result.pending : []
    if (typeof result.restartReason === 'string' || pending.length > 0) {
      return {
        ...summary,
        restart: {
          application: 'restart-required',
          ...(typeof result.restartReason === 'string' ? { restartReason: result.restartReason } : {}),
        },
        ...(pending.length > 0 ? { pending } : {}),
      }
    }
    return { ...summary, restart: { application: 'applied' }, warnings: result.warnings ?? [] }
  } catch (error) {
    return {
      ok: false,
      stage: 'reconcile',
      changed: summary.changed,
      error: String(error?.message ?? error),
      detail: `the new code failed to load (${String(error?.message ?? error)}), so the old version is stopped — dsh-hmr does not restore it. Fix the files and update again(修好文件后再点一次)。`,
    }
  }
}

/** The bundles checked out on disk: name + version from `packages/**\/package.json`. */
export async function localBundles(repoDir) {
  const listed = await gitIn(repoDir, ['ls-files', 'packages/*/package.json', 'packages/*/*/package.json'])
  if (listed.ok !== true) return []
  const files = []
  for (const path of listed.stdout.split('\n').map((line) => line.trim()).filter(Boolean)) {
    const shown = await gitIn(repoDir, ['show', `HEAD:${path}`])
    const onDisk = await gitIn(repoDir, ['show', `:${path}`])
    // The checkout's own copy wins: an uncommitted local edit is what the loader
    // is running, but the gate refuses dirty trees anyway.
    files.push({ path, text: onDisk.ok === true ? onDisk.stdout : shown.ok === true ? shown.stdout : '' })
  }
  const versions = parsePackagesVersions(files)
  return Object.entries(versions).map(([name, version]) => ({ name, version }))
}

/** name → version at one ref of this repository. */
export async function remoteVersionsAt(repoDir, ref) {
  const listed = await gitIn(repoDir, ['ls-tree', '-r', '--name-only', ref, 'packages'])
  if (listed.ok !== true) return {}
  const files = []
  for (const path of listed.stdout.split('\n').map((line) => line.trim()).filter(Boolean)) {
    if (!path.endsWith('/package.json')) continue
    const shown = await gitIn(repoDir, ['show', `${ref}:${path}`])
    if (shown.ok === true) files.push({ path, text: shown.stdout })
  }
  return parsePackagesVersions(files)
}

/**
 * Fetch and fast-forward this checkout to the target ref.
 *
 * Never merges, never rebases and never touches a dirty tree: the gate already
 * refused those cases, and a checkout that has to be forced is a human's
 * decision, not a button's.
 *
 * @param {string} repoDir
 * @param {{remote?: string, ref?: string, run?: (file: string, args: string[]) => Promise<object>}} options
 * @returns {Promise<{ok: boolean, changed?: object[], from?: string, to?: string, error?: string}>}
 */
export async function moveCheckout(repoDir, options = {}) {
  const remote = options.remote ?? 'origin'
  const ref = options.ref ?? 'main'
  // #277 R8 F2: same argument-injection surface as performUpdate — these run as
  // `git fetch <remote> <ref>` and a leading `-` is parsed as a flag.
  if (remote.startsWith('-') || ref.startsWith('-')) {
    return { ok: false, error: `invalid ref arguments: ${JSON.stringify({ remote, ref })}` }
  }
  const run =
    typeof options.run === 'function'
      ? options.run
      : async (file, args) => {
          const result = await gitIn(repoDir, args)
          return result.ok === true ? { ok: true, stdout: result.stdout } : result
        }

  const from = (await readCheckoutState(repoDir)).head
  const before = await localBundles(repoDir)

  const fetched = await run('git', ['fetch', '--quiet', remote, ref])
  if (fetched?.ok !== true) {
    return { ok: false, error: `fetch failed: ${fetched?.error ?? 'unknown error'}` }
  }

  const target = `${remote}/${ref}`
  const merged = await run('git', ['merge', '--ff-only', '--quiet', target])
  if (merged?.ok !== true) {
    return { ok: false, error: `fast-forward refused: ${merged?.error ?? 'unknown error'}` }
  }

  const after = await localBundles(repoDir)
  const afterVersions = Object.fromEntries(after.map((item) => [item.name, item.version]))
  const changed = before
    .filter((item) => afterVersions[item.name] !== item.version)
    .map((item) => ({ name: item.name, from: item.version, to: afterVersions[item.name] }))

  const to = (await readCheckoutState(repoDir)).head
  return { ok: true, changed, from, to }
}

/** Paths that differ between two commits of this repository. */
export async function changedFiles(repoDir, from, to) {
  const listed = await gitIn(repoDir, ['diff', '--name-only', `${from}..${to}`])
  if (listed.ok !== true) return []
  return listed.stdout.split('\n').map((line) => line.trim()).filter(Boolean)
}

/**
 * Whether the dependency graph moved.
 *
 * Deliberately NOT "any package.json changed": bumping a `version` field must
 * not trigger a `pnpm install` (mine did, and the install then failed on a
 * checkout that had no dependencies to install). `pnpm-lock.yaml` is the honest
 * signal; a package.json only counts when its dependency fields differ.
 */
export async function needsInstall(repoDir, from, to, files) {
  if (files.includes('pnpm-lock.yaml')) return true
  const manifests = files.filter((file) => /(^|\/)package\.json$/.test(file))
  const FIELDS = [
    'dependencies',
    'devDependencies',
    'peerDependencies',
    'optionalDependencies',
    'workspaces',
    'pnpm',
  ]
  for (const file of manifests) {
    const read = async (ref) => {
      const shown = await gitIn(repoDir, ['show', `${ref}:${file}`])
      if (shown.ok !== true) return null
      try {
        return JSON.parse(shown.stdout)
      } catch {
        return null
      }
    }
    const before = await read(from)
    const after = await read(to)
    if (before === null || after === null) return true
    for (const field of FIELDS) {
      if (JSON.stringify(before[field] ?? {}) !== JSON.stringify(after[field] ?? {})) return true
    }
  }
  return false
}

/**
 * Whether a checkout needs a rebuild before it can run.
 *
 * issue-232: this used to answer "yes" for any change under
 * `packages/dsh-websearch-failover/lib/` and the caller then ran
 * `pnpm build:websearch` — a script that does not exist in this repository, so
 * every failover update took the undo path. That directory is TRACKED SOURCE
 * (it is in the package's `files` list and committed), not a build product.
 *
 * The one real generated-and-committed artifact here is dsh-inventory's
 * `client.js`, assembled from the ordered parts in `client/`. A change to a part
 * therefore needs `scripts/build-inventory-client.mjs` to run; a change to the
 * assembled file itself does not.
 * @param {string[]} files changed paths, repo-relative
 */
export function needsBuild(files) {
  return files.some((file) => file.startsWith('packages/dsh-inventory/client/'))
}

/** The command that rebuilds the generated artifacts, or null when none is needed. */
export const BUILD_COMMAND = ['build:inventory-client']

/**
 * Syntax-check the bundles that would be replaced, reading the TARGET, not the
 * working tree.
 *
 * This is a probe, not a proof: `node --check` proves the new files parse, not
 * that they load inside a Cordis host (a bundle that needs `ctx` cannot be
 * imported standalone — the repo's own update gate reports that case as
 * `needs-review` rather than green). It is here because the alternative failure
 * is unrecoverable: dsh-hmr stops the old version and does not restore it.
 *
 * @param {string} repoDir
 * @param {string} ref
 * @param {string[]} bundleDirs e.g. ['packages/dsh-inventory']
 * @param {{runNode?: (files: string[]) => object}} [options] injectable for tests
 * @returns {{ok: boolean, failures?: {path: string, error: string}[]}}
 */
export async function probeTargetEntries(repoDir, ref, bundleDirs, options = {}) {
  const files = []
  for (const dir of bundleDirs) {
    const manifest = await gitIn(repoDir, ['show', `${ref}:${dir}/package.json`])
    if (manifest.ok !== true) continue
    let pkg
    try {
      pkg = JSON.parse(manifest.stdout)
    } catch {
      continue
    }
    const entry = typeof pkg.main === 'string' && pkg.main.length > 0 ? pkg.main : 'index.js'
    const path = `${dir}/${entry.replace(/^\.\//, '')}`
    const blob = await gitIn(repoDir, ['show', `${ref}:${path}`])
    if (blob.ok !== true) continue
    files.push({ path, text: blob.stdout })
  }

  const runNode = typeof options.runNode === 'function' ? options.runNode : checkSyntax
  const result = await runNode(files)
  return result ?? { ok: true }
}

/** Write each file to a temp dir and ask Node to parse it. */
async function checkSyntax(files) {
  const failures = []
  let dir
  try {
    dir = mkdtempSync(join(tmpdir(), 'dsh-probe-'))
  } catch (error) {
    return { ok: false, failures: [{ path: '(temp)', error: String(error?.message ?? error) }] }
  }
  try {
    for (const file of files) {
      // Always `.mjs`: `node --check` on a `.js` file runs the CJS parser and
      // exits 0 for files it merely refused to parse as a module — a probe that
      // cannot fail is worse than no probe.
      const named = join(dir, `${file.path.replace(/[^A-Za-z0-9._-]+/g, '_')}.mjs`)
      try {
        writeFileSync(named, file.text)
        const checked = await runCapture(process.execPath, ['--check', named], { timeoutMs: 20_000 })
        if (checked.ok !== true) {
          failures.push({ path: file.path, error: checked.error })
        } else if (checked.exitCode !== 0) {
          const stderr = (checked.stderr ?? '').split('\n').slice(0, 3).join(' ')
          failures.push({ path: file.path, error: stderr.length > 0 ? stderr : 'exit ' + checked.exitCode })
        }
      } catch (error) {
        failures.push({ path: file.path, error: String(error?.message ?? error) })
      }
    }
  } finally {
    try {
      rmSync(dir, { recursive: true, force: true })
    } catch {
      /* a leftover temp dir is not worth failing the update over */
    }
  }
  return failures.length === 0 ? { ok: true } : { ok: false, failures }
}

/** Where an outcome is kept, under a caller-chosen directory (never a global one). */
export function readLastOutcome(stateDir) {
  try {
    return JSON.parse(readFileSync(join(stateDir, 'last.json'), 'utf8'))
  } catch {
    return null
  }
}

/** Write the outcome. A failed write must not fail an update that already moved. */
export function writeLastOutcome(stateDir, value) {
  try {
    mkdirSync(stateDir, { recursive: true })
    writeFileSync(join(stateDir, 'last.json'), `${JSON.stringify(value, null, 2)}\n`)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: String(error?.message ?? error) }
  }
}

/**
 * One update, start to finish, with every side effect scoped to its arguments.
 *
 * `repo` and `stateDir` are parameters rather than globals on purpose: the route
 * handler passes the checkout the running plugin was loaded from, while tests
 * pass throwaway ones. A shared global here once let a route test run `git fetch`
 * against the real repository and overwrite the user's real last.json.
 *
 * @param {{repo: string, stateDir: string, target?: string, respond: (payload: object) => void,
 *          reconcile?: () => Promise<object>}} options
 * @returns {Promise<object>}
 */
export async function performUpdate(options) {
  const { repo, stateDir, respond, reconcile } = options
  // #277 R8 F3: injectable so a test can fail `pnpm install` / the build without
  // a real package manager. Defaults to the real runner.
  const runInCommand = typeof options.runInCommand === 'function' ? options.runInCommand : runIn
  const target = options.target ?? 'origin/main'
  // Parse once: the gate, the probe and the fast-forward must all describe the
  // same ref, or the gate approves a move the merge cannot perform.
  const [remoteName = 'origin', ...refParts] = target.split('/')
  const ref = refParts.length > 0 ? refParts.join('/') : 'main'
  // #277 R8 F2: target arrives from the panel route; a leading `-` would reach
  // git as an option (`git fetch --upload-pack=...`), not a ref name.
  if (remoteName.startsWith('-') || ref.startsWith('-')) {
    return { ok: false, stage: 'target', detail: `invalid target: ${JSON.stringify(target)}`, at: Date.now() }
  }
  const remember = (value) => {
    const written = writeLastOutcome(stateDir, value)
    if (written.ok !== true) return { ...value, lastWriteError: written.error }
    return value
  }

  const fetched = await gitIn(repo, ['fetch', '--quiet', remoteName, ref], { timeoutMs: 60_000 })
  if (fetched.ok !== true) {
    const refused = { ok: false, stage: 'fetch', detail: fetched.error, at: Date.now() }
    remember(refused)
    return refused
  }

  const resolved = await gitIn(repo, ['rev-parse', target])
  if (resolved.ok !== true) {
    const refused = { ok: false, stage: 'target', detail: resolved.error, at: Date.now() }
    remember(refused)
    return refused
  }

  const local = await localBundles(repo)
  const remote = await remoteVersionsAt(repo, target)
  const gate = checkUpdatable({
    state: await readCheckoutState(repo),
    local,
    remote,
    targetHead: resolved.stdout.trim(),
    relation: (await relationTo(repo, target)).relation,
  })

  if (gate.ok !== true) {
    const refused = { ok: false, stage: 'gate', reason: gate.reason, detail: gate.detail, at: Date.now() }
    remember(refused)
    return refused
  }

  // Probe the TARGET's entry files before anything moves: a replacement that
  // fails to load is not recoverable, the old version is not restored.
  const moving = new Set((gate.changed ?? []).map((item) => item.name))
  const listed = await gitIn(repo, ['ls-tree', '-r', '--name-only', target, 'packages'])
  const dirs = []
  if (listed.ok === true) {
    for (const dir of new Set(
      listed.stdout
        .split('\n')
        .filter((path) => /^packages\/[^/]+\/package\.json$/.test(path))
        .map((path) => path.replace(/\/package\.json$/, '')),
    )) {
      const manifest = await gitIn(repo, ['show', `${target}:${dir}/package.json`])
      if (manifest.ok !== true) continue
      let name
      try {
        name = JSON.parse(manifest.stdout).name
      } catch {
        continue
      }
      if (moving.size === 0 || moving.has(name)) dirs.push(dir)
    }
  }
  const probe = await probeTargetEntries(repo, target, dirs)
  if (probe.ok !== true) {
    const refused = {
      ok: false,
      stage: 'probe',
      detail: `the new code does not parse: ${JSON.stringify(probe.failures)}`,
      at: Date.now(),
    }
    remember(refused)
    return refused
  }

  const result = await runUpdate({
    gate,
    moveCheckout: async () => {
      const moved = await moveCheckout(repo, { remote: remoteName, ref })
      if (moved.ok !== true) return moved
      const files = await changedFiles(repo, moved.from, moved.to)
      // #277 R8 F3: `git reset --hard` restores the COMMIT, not the state the
      // install and the build wrote outside it (`node_modules/`, the regenerated
      // `client.js`). Saying only "checkout restored" reads as "nothing to do",
      // and the next start loads a tree that mixes the old commit with the new
      // install. Name what stayed behind.
      const undo = async (why, leftover) => {
        const restored = await gitIn(repo, ['reset', '--hard', '--quiet', moved.from])
        const head = restored.ok === true ? '(checkout restored)' : '(restore FAILED)'
        const note = leftover.length > 0
          ? `; ${leftover.join(' + ')} 未回滚,请重新运行 pnpm install 后再启动(not rolled back by git)`
          : ''
        return { ok: false, error: `${why}${head}${note}`, leftover }
      }
      if (await needsInstall(repo, moved.from, moved.to, files)) {
        const installed = await runInCommand(repo, 'pnpm', ['install', '--prefer-offline'], 300_000)
        if (installed.ok !== true) return await undo(`pnpm install failed: ${installed.error}`, ['node_modules'])
      }
      if (needsBuild(files)) {
        const built = await runInCommand(repo, 'pnpm', BUILD_COMMAND, 180_000)
        if (built.ok !== true) {
          return await undo(`${BUILD_COMMAND.join(' ')} failed: ${built.error}`, ['node_modules', 'client.js (generated)'])
        }
      }
      return moved
    },
    respond: (moved) => {
      const payload =
        moved?.ok === true
          ? { ok: true, accepted: true, from: moved.from, to: moved.to, changed: moved.changed ?? [] }
          : {
              ok: false,
              accepted: false,
              reason: moved?.error === undefined ? gate.reason : 'move-failed',
              detail: moved?.error ?? gate.detail,
            }
      respond(payload)
      remember({ at: Date.now(), stage: 'accepted', ...payload })
    },
    reconcile,
  })

  return remember({ at: Date.now(), ...result })
}

/** Run a command in `cwd`; a failure is a value. Async so the pnpm install
 * inside an update never blocks the host event loop (issue-230 ticket B). */
async function runIn(cwd, file, args, timeoutMs) {
  const result = await runCapture(file, args, { cwd, timeoutMs, maxBuffer: 8 * 1024 * 1024 })
  if (result.ok !== true) return { ok: false, error: result.error }
  if (result.exitCode !== 0) {
    const stderr = result.stderr.trim().split('\n').slice(-3).join(' ')
    return { ok: false, error: stderr.length > 0 ? stderr : 'exited ' + (result.exitCode ?? '?') }
  }
  return { ok: true, stdout: result.stdout }
}

/**
 * The checkout named by `DSH_INVENTORY_UPDATE_REPO`, or undefined.
 *
 * Absolute only: a relative value would resolve against the service's working
 * directory, which may be an unrelated repository — and the caller runs
 * `git fetch`, `git merge` and `pnpm install` in whatever this returns. The name
 * check in `pluginCheckoutRoot()` still applies on top.
 *
 * @param {Record<string, string|undefined>} [env]
 * @returns {string|undefined}
 */
export function checkoutOverride(env = process.env) {
  const raw = env.DSH_INVENTORY_UPDATE_REPO
  if (typeof raw !== 'string' || raw.length === 0) return undefined
  return isAbsolute(raw) ? raw : undefined
}
