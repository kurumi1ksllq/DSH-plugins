// Minimal npm-compatible SemVer range matching for the DSH runtime gate.
//
// Why this exists: rule 1 of check-bundle-versions.mjs must answer exactly one
// question — "would the running DSH accept this declaration?" A substring or
// minor-line regex answers a different question ("does the text mention 0.3"),
// which let `^0.3.1` and `^0.3.0-rc.2` pass while the host skips the bundle.
// The gate cannot depend on npm's `semver` package (this repository ships no
// runtime dependencies for scripts), so the needed subset lives here.
//
// Supported: `*` / `x`, bare versions, `=`, `>`, `>=`, `<`, `<=`, `^`, `~`,
// space-separated AND, `||` OR. Build metadata is ignored. Prerelease ordering
// follows SemVer §11, and a prerelease candidate only matches when some
// comparator shares its `major.minor.patch` tuple and itself carries a
// prerelease — the npm rule that makes `0.3.1-rc.1` fail `^0.3.0-rc.1`.

/** Parse `x.y.z` / `x.y.z-pre.tag`; null when the text is not that shape. */
function parseVersion(text) {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(String(text).trim())
  if (!match) return null
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    pre: match[4] ? match[4].split('.') : [],
  }
}

/** SemVer §11: a release sorts above any of its prereleases. */
function comparePre(a, b) {
  if (a.length === 0 && b.length === 0) return 0
  if (a.length === 0) return 1
  if (b.length === 0) return -1
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    if (a[i] === undefined) return -1
    if (b[i] === undefined) return 1
    const aNumeric = /^\d+$/.test(a[i])
    const bNumeric = /^\d+$/.test(b[i])
    if (aNumeric && bNumeric) {
      const diff = Number(a[i]) - Number(b[i])
      if (diff !== 0) return diff < 0 ? -1 : 1
      continue
    }
    if (aNumeric) return -1
    if (bNumeric) return 1
    if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1
  }
  return 0
}

function compareVersions(a, b) {
  for (const key of ['major', 'minor', 'patch']) {
    if (a[key] !== b[key]) return a[key] < b[key] ? -1 : 1
  }
  return comparePre(a.pre, b.pre)
}

/** `-0` is the exclusive upper bound npm uses for caret and tilde ranges. */
function exclusiveUpper(major, minor, patch) {
  return { major, minor, patch, pre: ['0'] }
}

/** One range token → comparators, or null when the token is not a range. */
function expandToken(token) {
  if (token === '*' || token === 'x' || token === 'X') return []

  const caret = /^\^(.*)$/.exec(token)
  if (caret) {
    const lower = parseVersion(caret[1])
    if (!lower) return null
    const upper = lower.major > 0
      ? exclusiveUpper(lower.major + 1, 0, 0)
      : lower.minor > 0
        ? exclusiveUpper(0, lower.minor + 1, 0)
        : exclusiveUpper(0, 0, lower.patch + 1)
    return [{ op: '>=', version: lower }, { op: '<', version: upper }]
  }

  const tilde = /^~(.*)$/.exec(token)
  if (tilde) {
    const lower = parseVersion(tilde[1])
    if (!lower) return null
    return [{ op: '>=', version: lower }, { op: '<', version: exclusiveUpper(lower.major, lower.minor + 1, 0) }]
  }

  const comparator = /^(>=|<=|>|<|=)?(.*)$/.exec(token)
  if (!comparator) return null
  const bound = parseVersion(comparator[2])
  if (!bound) return null
  return [{ op: comparator[1] || '=', version: bound }]
}

/** `a || b` → array of comparator sets; null when any part is unparseable. */
function parseRange(range) {
  const alternatives = String(range).split('||').map((part) => part.trim()).filter(Boolean)
  if (alternatives.length === 0) return null
  const sets = []
  for (const alternative of alternatives) {
    const comparators = []
    for (const token of alternative.split(/\s+/).filter(Boolean)) {
      const expanded = expandToken(token)
      if (expanded === null) return null
      comparators.push(...expanded)
    }
    sets.push(comparators)
  }
  return sets
}

function comparatorMatches(version, comparator) {
  const order = compareVersions(version, comparator.version)
  switch (comparator.op) {
    case '>=': return order >= 0
    case '<=': return order <= 0
    case '>': return order > 0
    case '<': return order < 0
    default: return order === 0
  }
}

function setMatches(version, comparators) {
  if (!comparators.every((comparator) => comparatorMatches(version, comparator))) return false
  if (version.pre.length === 0) return true
  return comparators.some((comparator) => comparator.version.pre.length > 0
    && comparator.version.major === version.major
    && comparator.version.minor === version.minor
    && comparator.version.patch === version.patch)
}

/** Does `version` satisfy `range` under npm SemVer semantics? */
export function satisfies(version, range) {
  const candidate = parseVersion(version)
  const sets = parseRange(range)
  if (!candidate || !sets) return false
  return sets.some((comparators) => setMatches(candidate, comparators))
}

/** Is `range` a syntactically usable SemVer range? */
export function isValidRange(range) {
  return parseRange(range) !== null
}
