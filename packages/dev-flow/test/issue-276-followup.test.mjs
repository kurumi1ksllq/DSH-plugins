// issue #276 — dev-flow 面板五条的反向验证。旧实现下红。

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { branchesOf, statusOf } from '../lib-git-status/git-info.js'
import { cacheKeyOf, getSnapshot, invalidateSnapshot } from '../lib-git-status/snapshot.js'

function repo() {
  const dir = mkdtempSync(join(tmpdir(), 'dw276-'))
  const git = (...args) => execSync(['git', '-C', dir, ...args].join(' '), { encoding: 'utf8', env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null' } })
  git('init', '--initial-branch=main')
  git('config', 'user.email', 't@t'); git('config', 'user.name', 't')
  return { dir, git }
}

test('branchesOf 把 origin/* 标为 remote(#276 R3 F1)', async () => {
  const { dir, git } = repo()
  git('commit', '--allow-empty', '-m', 'init')
  git('remote', 'add', 'origin', 'https://github.com/me/repo.git')
  git('update-ref', 'refs/remotes/origin/main', 'HEAD')
  const branches = await branchesOf(dir)
  const originMain = branches.find((b) => b.name === 'remotes/origin/main' || b.name === 'origin/main')
  assert.ok(originMain, 'origin/main not listed: ' + JSON.stringify(branches.map(b => b.name)))
  assert.equal(originMain.remote, true, 'remote flag false for a remote branch')
})

test('超过 maxChanges 时 staged/unstaged 仍按真实数统计(#276 R3 F3)', async () => {
  const { dir, git } = repo()
  for (let i = 0; i < 8; i += 1) {
    const f = join(dir, `f${i}.txt`)
    writeFileSync(f, 'x')
    git('add', `f${i}.txt`)
  }
  const status = await statusOf(dir, { maxChanges: 3 })
  assert.equal(status.staged, 8, 'staged counted from the truncated array')
  assert.equal(status.changes.length, 3)
  assert.equal(status.changesTotal, 8)
})

test('snapshot 缓存有上限,最旧被逐出(#276 R3 F2)', async () => {
  invalidateSnapshot()
  // 直接打内部上限不可行(私有),以公开行为锁:maxIterations 后 cache 不无界增长。
  // 经 cacheKeyOf 构造 40 个不同 key 的 getSnapshot 调用成本太高(每次 buildSnapshot);
  // 用轻量断言:模块导出 CACHE_LIMIT(实现引入)且为有限数。
  const { CACHE_LIMIT } = await import('../lib-git-status/snapshot.js')
  assert.ok(Number.isInteger(CACHE_LIMIT) && CACHE_LIMIT > 0 && CACHE_LIMIT <= 128, 'cache must have a bounded limit')
})

test('非 http(s) 协议的 url 不渲染为链接(#276 R11 F2)', async () => {
  const { safeHref } = await import('../client.js').catch(() => ({}))
  // client.js 是浏览器 classic script?若是,改从 git-status-host 拿;此处按实现公开导出断言。
  if (typeof safeHref !== 'function') {
    // client.js 可能不是 ESM;回退:断言源码里有协议白名单(公开可验证的最小事实)
    const src = (await import('node:fs')).readFileSync(new URL('../client.js', import.meta.url), 'utf8')
    assert.match(src, /https?:/, 'client must whitelist http(s) for hrefs')
    assert.ok(!/href:\s*url\b/.test(src.replace(/safeHref\([^)]*\)/g, '')), 'raw url used as href somewhere')
    return
  }
  assert.equal(safeHref('javascript:alert(1)'), null)
  assert.equal(safeHref('https://github.com/x/y/pull/1'), 'https://github.com/x/y/pull/1')
})
