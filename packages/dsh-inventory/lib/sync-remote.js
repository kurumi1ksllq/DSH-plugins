/**
 * Remote manifest transport.
 *
 * Reading a one-file manifest must not require cloning a repository. The old
 * path shelled out to `git clone --depth 1` for every check, which needs git on
 * PATH, writes a temporary checkout, and takes seconds for a 4 KB file.
 *
 * Order of preference:
 *   1. `raw.githubusercontent.com` over plain HTTPS — no git, no auth for a
 *      public repository, one request.
 *   2. GitHub contents API — needed for a private repository, and the only path
 *      that reports *why* a fetch failed (401 vs 404 vs empty).
 *   3. `git clone` — last resort, for hosts that are neither of the above.
 *
 * A manifest URL is parsed once into { owner, repo, ref, path }; everything
 * downstream works from that instead of string-pasting URLs.
 */

import { execFile } from 'node:child_process'
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)

/** A git-host repository reference: owner/repo plus optional ref and path. */
export const DEFAULT_MANIFEST_PATH = 'dsh-manifest.json'

/**
 * Per-host URL templates and auth conventions.
 *
 * gitee's v5 API takes the token as an `access_token` query parameter (a
 * Bearer header is accepted on some endpoints only), and its raw content lives
 * under the main domain, not a `raw.` subdomain — both differ from GitHub.
 */
export const HOSTS = {
  'github.com': {
    rawUrl: (o, r, ref, path) => `https://raw.githubusercontent.com/${o}/${r}/${ref}/${path}`,
    apiUrl: (o, r, ref, path) => `https://api.github.com/repos/${o}/${r}/contents/${path}?ref=${encodeURIComponent(ref)}`,
    repoApiUrl: (o, r) => `https://api.github.com/repos/${o}/${r}`,
    cloneUrl: (o, r) => `https://github.com/${o}/${r}.git`,
    apiHeaders: (token) => ({
      Accept: 'application/vnd.github+json',
      ...(typeof token === 'string' && token.length > 0 ? { Authorization: `Bearer ${token}` } : {}),
    }),
    tokenInQuery: false,
  },
  'gitee.com': {
    rawUrl: (o, r, ref, path) => `https://gitee.com/${o}/${r}/raw/${ref}/${path}`,
    apiUrl: (o, r, ref, path) => `https://gitee.com/api/v5/repos/${o}/${r}/contents/${path}?ref=${encodeURIComponent(ref)}`,
    repoApiUrl: (o, r) => `https://gitee.com/api/v5/repos/${o}/${r}`,
    cloneUrl: (o, r) => `https://gitee.com/${o}/${r}.git`,
    apiHeaders: () => ({ Accept: 'application/json' }),
    tokenInQuery: true,
  },
}

export function hostProfile(host) {
  return HOSTS[host] ?? HOSTS['github.com']
}

/**
 * Accept the shapes a user actually types into a text box:
 *   `owner/repo`
 *   `https://github.com/owner/repo`
 *   `https://github.com/owner/repo.git`
 *   `git@github.com:owner/repo.git`
 * plus optional `/tree/<ref>/<path>` or `/blob/<ref>/<path>` suffixes.
 *
 * `options.host` re-targets the same shapes at another git host (gitee.com);
 * the bare `owner/repo` form is host-independent. Returns
 * `{ owner, repo, ref, path, host }` or `{ error }`.
 */
export function parseRepoUrl(input, options = {}) {
  if (typeof input !== 'string' || input.trim().length === 0) {
    return { error: '仓库地址为空' }
  }
  const host = typeof options.host === 'string' && options.host.length > 0 ? options.host : 'github.com'
  let text = input.trim()

  // Bare `owner/repo` — the most common form.
  if (/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(text)) {
    const [owner, repo] = text.split('/')
    return { owner, repo, ref: null, path: null, host }
  }

  // scp-like `git@host:owner/repo.git`
  const scp = text.match(/^git@([A-Za-z0-9.-]+):([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?$/)
  if (scp !== null) {
    if (scp[1] !== host) return { error: `仓库地址属于 ${scp[1]}，当前模式需要 ${host}` }
    return { owner: scp[2], repo: scp[3], ref: null, path: null, host }
  }

  text = text.replace(/^git\+/, '')
  let url
  try {
    url = new URL(text)
  } catch {
    return { error: `无法解析仓库地址：${input}` }
  }
  if (!new RegExp(`(^|\\.)${host.replace(/\./g, '\\.')}$`).test(url.hostname)) {
    return { error: `只支持 ${host}，收到 ${url.hostname}` }
  }
  const parts = url.pathname.replace(/^\/+/, '').replace(/\.git$/, '').split('/')
  if (parts.length < 2 || parts[0].length === 0 || parts[1].length === 0) {
    return { error: `地址缺少 owner/repo：${input}` }
  }
  const owner = parts[0]
  const repo = parts[1]
  let ref = null
  let path = null
  // /tree/<ref>/<path...> or /blob/<ref>/<path...>
  if (parts.length >= 4 && (parts[2] === 'tree' || parts[2] === 'blob')) {
    ref = parts[3]
    const rest = parts.slice(4).join('/')
    if (rest.length > 0) path = rest
  }
  return { owner, repo, ref, path, host }
}

/** Canonical `owner/repo` for display and comparison. */
export function repoSlug(parsed) {
  if (parsed === null || typeof parsed !== 'object' || parsed.error) return ''
  return `${parsed.owner}/${parsed.repo}`
}

/** The raw-content URL for a manifest. */
export function rawUrl(parsed, { ref = 'main', path = DEFAULT_MANIFEST_PATH } = {}) {
  const branch = parsed?.ref ?? ref
  const file = parsed?.path ?? path
  return hostProfile(parsed?.host).rawUrl(parsed.owner, parsed.repo, branch, file)
}

/** The API URL for a manifest, used when raw fails or auth is available. */
export function apiUrl(parsed, { ref = 'main', path = DEFAULT_MANIFEST_PATH } = {}) {
  const branch = parsed?.ref ?? ref
  const file = parsed?.path ?? path
  return hostProfile(parsed?.host).apiUrl(parsed.owner, parsed.repo, branch, file)
}

/** The API URL with the token attached the way this host expects it. */
function apiUrlWithAuth(parsed, ref, path, token) {
  const profile = hostProfile(parsed?.host)
  const url = apiUrl(parsed, { ref, path })
  if (profile.tokenInQuery !== true || typeof token !== 'string' || token.length === 0) return url
  return `${url}${url.includes('?') ? '&' : '?'}access_token=${encodeURIComponent(token)}`
}

/** GitHub's JSON contents payload wraps the file in base64. */
function decodeContents(payload) {
  if (payload === null || typeof payload !== 'object') return null
  if (typeof payload.content !== 'string' || payload.encoding !== 'base64') return null
  try {
    return Buffer.from(payload.content.replace(/\n/g, ''), 'base64').toString('utf8')
  } catch {
    return null
  }
}

/**
 * Fetch manifest text.
 *
 * Never throws: returns `{ text }` or `{ error }` so a caller can render "the
 * repository has no manifest" as a state rather than a crash.
 *
 * All three transports share one ref, so a repository whose default branch is
 * `master` used to fail all three when that ref is the default `main`. The real
 * default branch is therefore learned at most once per call (one probe, one
 * retry, no loops) and reused by the raw, contents-API and git paths alike. The
 * probe is best-effort: when it fails the fetch behaves exactly as before.
 */
export async function fetchManifestText(parsed, options = {}) {
  // #368: the URL's `/tree/<ref>/<path>` is the transport's own reading spec,
  // and raw/contents-API both use it. The git fallback must use the SAME pair
  // (the config's `state.ref`/`state.path` default to main/root and would read
  // an unrelated file — silently, since a stale root manifest "succeeds").
  const ref = parsed?.ref ?? options.ref ?? 'main'
  const path = parsed?.path ?? options.path ?? DEFAULT_MANIFEST_PATH
  const token = options.token ?? null
  // clone 不带 token,所以它说「没凭据」时,只有本次读取也没带凭据才构成证据。
  const authenticated = typeof token === 'string' && token.length > 0
  const timeoutMs = options.timeoutMs ?? 15000
  const fetchImpl = options.fetchImpl ?? globalThis.fetch
  const attempts = []
  // #238:每个传输各记各的「文件不存在」。原来只有一个共享的 missingFile,
  // 后说话的传输会覆盖前一个 —— raw 报 500 之后,contents API 的 404 又把它翻成
  // true,「读不到」被说成「没发布」。只有每一次传输都 404,才算没发布。
  let notFoundRaw = false
  let notFoundApi = false

  // Lazily learned default branch, memoized for this call only. `undefined`
  // means "not probed yet"; `null` means "probed and learned nothing", which
  // must not be probed a second time by a later path.
  let defaultBranch
  // #251 review:这一跳用**同一个 token** 探仓库本身,所以它是「凭据到底能不能读
  // 这个仓库」的唯一直接证据。ok=读得到,denied=读不到(私有仓/过期 token/无权限),
  // unknown=根本没问到(离线、超时)。把它丢掉就等于把「鉴权失败」与「没发布」混为一谈。
  let repoAccess = 'unknown'
  const learnDefaultBranch = async () => {
    if (defaultBranch !== undefined) return defaultBranch
    defaultBranch = null
    if (typeof fetchImpl !== 'function') return defaultBranch
    try {
      const profile = hostProfile(parsed?.host)
      // #369: the probe must use the SAME token as the rest of the read. Gitee
      // takes `?access_token=` and its `apiHeaders` carries no Authorization, so
      // probing without it read the private repo as 404 → "denied" → the panel
      // called a valid token expired and a first publish was refused.
      const headers = profile.apiHeaders(token)
      const repoProbeUrl = profile.repoApiUrl(parsed.owner, parsed.repo)
        + (profile.tokenInQuery === true && typeof token === 'string' && token.length > 0
          ? `?access_token=${encodeURIComponent(token)}`
          : '')
      const { promise, signal } = withTimeoutAbort(timeoutMs)
      const response = await Promise.race([
        fetchImpl(repoProbeUrl, { headers, signal }),
        promise,
      ])
      repoAccess = response.ok ? 'ok' : (response.status === 401 || response.status === 403 || response.status === 404 ? 'denied' : 'unknown')
      if (response.ok) {
        const payload = await response.json()
        if (typeof payload?.default_branch === 'string' && payload.default_branch.length > 0) {
          defaultBranch = payload.default_branch
        }
      }
    } catch {
      // Offline or private repo without a token: stay silent and non-fatal, the
      // caller still has its configured ref and the remaining transports.
      defaultBranch = null
    }
    return defaultBranch
  }
  // The branch to retry with after `asRef` failed; `null` when probing cannot
  // help (nothing learned, or the learned branch is the one that just failed).
  const fallbackRef = async (asRef) => {
    const learned = await learnDefaultBranch()
    return learned !== null && learned !== asRef ? learned : null
  }

  if (typeof fetchImpl === 'function') {
    // 1. raw.githubusercontent.com
    try {
      const { promise, signal } = withTimeoutAbort(timeoutMs)
      const response = await Promise.race([fetchImpl(rawUrl(parsed, { ref, path }), { signal }), promise])
      if (response.ok) {
        const text = await response.text()
        if (text.length > 0) return { text, via: 'raw' }
        attempts.push('raw: 空文件')
      } else {
        attempts.push(`raw: HTTP ${response.status}`)
        notFoundRaw = response.status === 404
        // 404 on the configured ref usually means the default branch is not
        // `main`. Probe the repository's real default branch and retry once
        // before giving up — `parseRepoUrl`'s `/tree/<ref>/` escape hatch
        // exists, but nobody reads docs to fix a 404.
        if (response.status === 404) {
          const retryRef = await fallbackRef(ref)
          if (retryRef !== null) {
            const retried = await readRaw(retryRef, { parsed, path, timeoutMs, fetchImpl })
            if (retried.text !== undefined) return retried
            attempts.push(`raw(${retryRef}): ${retried.error}`)
            notFoundRaw = retried.notFound === true
          }
        }
      }
    } catch (error) {
      attempts.push(`raw: ${error?.message ?? error}`)
      notFoundRaw = false
    }

    // 2. Contents API (private repos, and better error reporting). A 404 here
    // is as likely to be a wrong ref as a missing file, so the same single
    // retry applies: a private repository has no usable raw path at all, and
    // this is the only transport that can work for it.
    try {
      const first = await readContents(ref, { parsed, path, token, timeoutMs, fetchImpl })
      if (first.text !== undefined) return first
      attempts.push(`api: ${first.error}`)
      notFoundApi = first.notFound === true
      if (first.notFound === true) {
        const retryRef = await fallbackRef(ref)
        if (retryRef !== null) {
          const retried = await readContents(retryRef, { parsed, path, token, timeoutMs, fetchImpl })
          if (retried.text !== undefined) return retried
          attempts.push(`api(${retryRef}): ${retried.error}`)
          notFoundApi = retried.notFound === true
        }
      }
    } catch (error) {
      attempts.push(`api: ${error?.message ?? error}`)
      // A transport crash is not evidence that the file is missing: only an
      // explicit 404 from every transport may claim "not published".
      notFoundApi = false
    }
  } else {
    attempts.push('无 fetch 实现')
  }

  // 3. git clone, last resort. When the default branch was learned and the
  // configured ref fails to clone *because that branch does not exist*, clone
  // the learned branch instead: a repo reachable only over git still has a
  // default branch we may know about.
  const cloned = await fetchViaClone(parsed, { ref, path, timeoutMs, gitBin: options.gitBin, clone: options.clone })
  if (cloned.text !== undefined) return { text: cloned.text, via: 'git' }
  attempts.push(`git: ${cloned.error}`)
  // #286:path 越界是配置错误 —— 既不重试别的 ref,也不许被后面的判定说成「没发布」。
  if (cloned.unsafePath === true) return { error: `无法读取清单：${cloned.error}` }
  // #251:git 是唯一说得出「凭据错」「ref 错」的传输,它的失败性质决定
  // 「没发布」这个结论还站不站得住。
  let cloneVeto = cloneVetoReason(cloned)
  if (
    cloned.branchMissing === true &&
    defaultBranch !== undefined &&
    defaultBranch !== null &&
    defaultBranch !== ref
  ) {
    const retried = await fetchViaClone(parsed, {
      ref: defaultBranch,
      path,
      timeoutMs,
      gitBin: options.gitBin,
      clone: options.clone,
    })
    if (retried.text !== undefined) return { text: retried.text, via: 'git' }
    attempts.push(`git(${defaultBranch}): ${retried.error}`)
    cloneVeto = cloneVetoReason(retried)
  }

  // clone 从不带 token,所以它的「没凭据」本身不是证据。判它是鉴权失败要有第二个
  // 信号:本次读取没带 token,或者用同一个 token 探仓库也被拒(repoAccess=denied)。
  // 后者正是「token 填了但过期/无权限」——GitHub 对这两种情况在 raw 与 contents API
  // 上都回 404,只有仓库探测说得出区别(#251 review)。
  const authUnproven = authenticated === false || repoAccess === 'denied'
  if (cloneVeto === 'auth' && authUnproven) {
    return {
      error: `无法读取清单：鉴权失败（凭据为空或已过期），先配置一个能读该仓库的 token 再重试（${attempts.join('；')}）`,
    }
  }

  // #238:每个传输都说 404 才算「没发布」;#251:即使如此也要带上每一次传输的
  // 状态码与真实报错,否则「凭据过期 / ref 写错 / path 写错」都被说成没发布。
  if (notFoundRaw === true && notFoundApi === true && cloneVeto !== 'ref') {
    return {
      notFound: true,
      error: `清单尚未发布（文件不存在）：${attempts.join('；')}`,
      missing: true,
      // 发布路径要用它做「空底座确认」:只有仓库本身读得到(repoAccess=ok)时,
      // 「双 404」才足以支持「可以按首次发布写入」。
      repoAccess,
    }
  }

  return {
    error: `无法读取清单（${attempts.join('；')}）。若仓库默认分支不是 main，请在同步配置里把 ref 改成实际分支，或用仓库地址加 /tree/<分支>/ 后缀。`,
  }
}

/** One raw-content attempt. Returns `{ text, via }` or `{ error, notFound }`. */
async function readRaw(ref, { parsed, path, timeoutMs, fetchImpl }) {
  try {
    const { promise, signal } = withTimeoutAbort(timeoutMs)
    const response = await Promise.race([fetchImpl(rawUrl(parsed, { ref, path }), { signal }), promise])
    if (!response.ok) return { error: `HTTP ${response.status}`, notFound: response.status === 404 }
    const text = await response.text()
    if (text.length === 0) return { error: '空文件' }
    return { text, via: 'raw' }
  } catch (error) {
    return { error: String(error?.message ?? error) }
  }
}

/**
 * One contents-API attempt. Returns `{ text, via }` or `{ error, notFound }`;
 * `notFound` lets the caller decide whether a ref retry is worthwhile.
 */
async function readContents(ref, { parsed, path, token, timeoutMs, fetchImpl }) {
  try {
    const headers = hostProfile(parsed?.host).apiHeaders(token)
    const { promise, signal } = withTimeoutAbort(timeoutMs)
    const response = await Promise.race([
      fetchImpl(apiUrlWithAuth(parsed, ref, path, token), { headers, signal }),
      promise,
    ])
    if (!response.ok) return { error: `HTTP ${response.status}`, notFound: response.status === 404 }
    const payload = await response.json()
    const text = decodeContents(payload)
    if (typeof text !== 'string' || text.length === 0) return { error: '内容为空' }
    return { text, via: 'api' }
  } catch (error) {
    return { error: String(error?.message ?? error) }
  }
}

/**
 * 把清单 path 解析成克隆根内的真实文件路径,越界即抛错。
 *
 * path 来自用户配置(同步设置 / 仓库地址后缀),所以 `../../etc/passwd` 或绝对路径
 * 会读到仓库外的文件;克隆内容里的符号链接同理。判定用 realpath:软链自己看起来
 * 是相对路径,只有解析后才看得出它指向根外。
 */
function clonePath(dir, rel) {
  const root = realpathSync(dir)
  const inside = (target) => target === root || target.startsWith(root.endsWith(sep) ? root : root + sep)
  const abs = resolve(root, rel)
  if (!inside(abs)) throw unsafePathError(rel, '越出克隆根')
  // 文件不存在仍交给 readFileSync 报 ENOENT:那是「清单没发布」,不是路径问题。
  const real = realpathSync(abs)
  if (!inside(real)) throw unsafePathError(rel, '经符号链接指向克隆根之外')
  return real
}

function unsafePathError(rel, reason) {
  const error = new Error(`清单路径不安全：${rel} ${reason}（只允许读克隆目录内的文件）`)
  error.unsafePath = true
  return error
}

/**
 * `git clone --depth 1` into a temp dir, read one file, always clean up.
 *
 * `clone` is an injectable seam: it receives the argument list plus options and
 * rejects like the real runner, so unit tests can exercise the branch logic
 * without a network clone.
 *
 * Returns `{ text }`, or `{ error, branchMissing }` where `branchMissing` is
 * true only when the failure clearly says the branch does not exist — a second
 * clone with another branch would otherwise just burn a network round-trip.
 */
async function fetchViaClone(parsed, { ref, path, timeoutMs, gitBin, clone }) {
  const git = typeof gitBin === 'string' && gitBin.length > 0 ? gitBin : 'git'
  const runner = typeof clone === 'function' ? clone : (args, opts) => run(git, args, opts)
  const url = hostProfile(parsed?.host).cloneUrl(parsed.owner, parsed.repo)
  let dir = null
  try {
    dir = mkdtempSync(join(tmpdir(), 'dsh-sync-'))
    await runner(['clone', '--depth', '1', '--branch', ref, '--single-branch', '--quiet', url, dir], {
      timeout: timeoutMs,
      windowsHide: true,
    })
    return { text: readFileSync(clonePath(dir, path), 'utf8') }
  } catch (error) {
    const message = String(error?.message ?? error).split('\n')[0]
    return {
      error: message,
      branchMissing: looksLikeMissingRef(`${message}\n${error?.stderr ?? ''}`),
      // #286:越界是配置错误,上层不能据此说「清单没发布」。
      unsafePath: error?.unsafePath === true,
    }
  } finally {
    if (dir !== null) {
      try {
        rmSync(dir, { recursive: true, force: true })
      } catch {
        // A leftover temp dir is not worth failing a read over.
      }
    }
  }
}

/**
 * Did `git clone --branch X` fail because X does not exist? Only then is a
 * second clone with the probed default branch worth the network round-trip.
 */
function looksLikeMissingRef(text) {
  return /remote branch .* not found|couldn't find remote ref|could not find remote branch|not found in upstream/i.test(
    text,
  )
}

/**
 * What a failed clone proves (#251).
 *
 * 'auth' — it could not authenticate: the repository may well hold the file,
 *          we simply were not allowed to look, so "the file does not exist" is
 *          a guess, not a finding.
 * 'ref'  — the branch does not exist: the configured ref is wrong, which is a
 *          configuration answer rather than "nothing published yet".
 * null   — anything else (no git, no network, or a file missing from a clone
 *          that did work) leaves the network transports' 404 verdict alone.
 */
function cloneVetoReason(result) {
  const message = String(result?.error ?? '')
  // 只认 git 自己说的凭据失败。本地文件系统错误(EACCES/EPERM/ENOENT,例如临时
  // 目录建不出来)长得也像 "permission denied",把它们判成「凭据过期」会让用户去
  // 翻 token,还会把 404 判定压掉(#251 review)。
  if (/\b(EACCES|EPERM|ENOENT)\b/.test(message)) return null
  if (
    /could not read Username|terminal prompts disabled|Authentication failed|invalid username or password|authentication required/i.test(
      message,
    )
  ) {
    return 'auth'
  }
  return result?.branchMissing === true ? 'ref' : null
}

/**
 * Read one manifest from a self-hosted HTTP endpoint.
 *
 * The endpoint is one URL under the operator's control (nginx `dav` location,
 * a tiny upload service, anything that answers GET/PUT). GET returns the
 * manifest JSON itself; 404 means "not published yet", which the caller treats
 * as an empty remote rather than a failure.
 *
 * Never throws: `{ text }` or `{ error }`, with `notFound` flagging the 404.
 */
export async function fetchHttpText(url, options = {}) {
  const token = options.token ?? null
  const timeoutMs = options.timeoutMs ?? 15000
  const fetchImpl = options.fetchImpl ?? globalThis.fetch
  if (typeof fetchImpl !== 'function') return { error: '无 fetch 实现' }
  if (typeof url !== 'string' || !/^https?:\/\//.test(url.trim())) {
    return { error: `HTTP 模式需要完整的 http(s) 直链：${url}` }
  }
  const headers = { Accept: 'application/json' }
  if (typeof token === 'string' && token.length > 0) headers.Authorization = `Bearer ${token}`
  try {
    const { promise, signal } = withTimeoutAbort(timeoutMs)
    const response = await Promise.race([fetchImpl(url.trim(), { headers, signal }), promise])
    if (response.status === 404) return { notFound: true }
    if (!response.ok) return { error: `HTTP ${response.status}` }
    const text = await response.text()
    if (text.length === 0) return { error: '响应为空' }
    // The entity tag is the writer's concurrency guard: a conditional PUT with
    // `If-Match: <etag>` fails with 412 when another machine wrote in between.
    // Absent on endpoints that do not emit one — publishing then simply cannot
    // take the optimistic path and falls back to last-write-wins.
    const etag = typeof response.headers?.get === 'function' ? response.headers.get('etag') : null
    return { text, ...(typeof etag === 'string' && etag.length > 0 ? { etag } : {}) }
  } catch (error) {
    return { error: String(error?.message ?? error) }
  }
}

/**
 * Race a request against its timeout — and ABORT the request when the timeout
 * fires (T4.inv). The old race left the socket running after the caller gave
 * up; a hung endpoint then piled up one live connection per panel render.
 *
 * Returns `{ promise, signal }`: the caller passes `signal` into `fetch`
 * so the abort actually reaches the socket. A fetch implementation that does
 * not understand `signal` still gets the plain race (tests inject fakes).
 */
function withTimeoutAbort(timeoutMs) {
  if (typeof timeoutMs !== 'number' || timeoutMs <= 0) {
    return { promise: new Promise(() => {}), signal: undefined }
  }
  const controller = typeof AbortController === 'function' ? new AbortController() : null
  const promise = new Promise((_, reject) => {
    // No unref here: this timer CARRIES the reject — if the event loop has
    // nothing else to do, dropping it lets the process exit with the request
    // still pending and the caller's await never settling. One timer per
    // request, self-removing on fire; the race settles either way.
    const timer = setTimeout(() => {
      controller?.abort()
      reject(new Error(`超时 ${timeoutMs}ms`))
    }, timeoutMs)
  })
  return { promise, signal: controller?.signal }
}
