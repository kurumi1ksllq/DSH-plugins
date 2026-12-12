// issue 527: engines.dsh 必须声明运行中的 DSH 版本。
//
// 运行版本是 0.3.0-rc.1；声明停在 ^0.2.0 时 DSH 会把整个 bundle 判为
// incompatible-version 并跳过（rows: []），Inventory 页与 gate / prompt-inject
// 行都不加载。这里只断言公开契约：声明的范围确实接受 0.3.0-rc.1，且不再把
// 0.2.x 当作可运行版本。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const packageRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
const manifest = JSON.parse(readFileSync(join(packageRoot, 'package.json'), 'utf8'))

const RUNNING_DSH = '0.3.0-rc.1'

/** Parse `x.y.z` / `x.y.z-pre.tag`; returns null when the text is not that shape. */
function parseSemver(text) {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(String(text))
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
    const aNum = /^\d+$/.test(a[i])
    const bNum = /^\d+$/.test(b[i])
    if (aNum && bNum) {
      const diff = Number(a[i]) - Number(b[i])
      if (diff !== 0) return diff < 0 ? -1 : 1
      continue
    }
    if (aNum) return -1
    if (bNum) return 1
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

/** Caret range for 0.x: >= the lower bound, < the next minor. */
function caretSatisfied(range, version) {
  const match = /^\^(.+)$/.exec(String(range))
  if (!match) return false
  const lower = parseSemver(match[1])
  const candidate = parseSemver(version)
  if (!lower || !candidate) return false
  if (compareVersions(candidate, lower) < 0) return false
  const upper = lower.major > 0
    ? { major: lower.major + 1, minor: 0, patch: 0, pre: ['0'] }
    : { major: 0, minor: lower.minor + 1, patch: 0, pre: ['0'] }
  return compareVersions(candidate, upper) < 0
}

test('engines.dsh is declared as a caret range', () => {
  const declared = manifest.engines?.dsh
  assert.equal(typeof declared, 'string', 'engines.dsh 缺失时 DSH 会退回 peerDependencies 判定')
  assert.match(declared, /^\^\d+\.\d+\.\d+/)
})

test('engines.dsh accepts the running DSH version', () => {
  assert.ok(
    caretSatisfied(manifest.engines.dsh, RUNNING_DSH),
    `engines.dsh=${manifest.engines.dsh} 不接受运行版本 ${RUNNING_DSH}，bundle 会被跳过`,
  )
})

test('engines.dsh no longer claims the 0.2 line is runnable', () => {
  assert.equal(caretSatisfied(manifest.engines.dsh, '0.2.0'), false)
  assert.equal(caretSatisfied(manifest.engines.dsh, '0.2.9'), false)
})

test('engines.dsh stays inside the 0.3 line', () => {
  assert.equal(caretSatisfied(manifest.engines.dsh, '0.3.0'), true)
  assert.equal(caretSatisfied(manifest.engines.dsh, '0.4.0'), false)
})

test('caret helper rejects a malformed range instead of guessing', () => {
  assert.equal(caretSatisfied('>=0.3.0', RUNNING_DSH), false)
  assert.equal(caretSatisfied(undefined, RUNNING_DSH), false)
})
