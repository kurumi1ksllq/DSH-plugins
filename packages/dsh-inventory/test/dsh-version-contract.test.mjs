// issue 527: engines.dsh 必须声明运行中的 DSH 版本。
//
// 运行版本是 0.3.0-rc.1；声明停在 ^0.2.0 时 DSH 会把整个 bundle 判为
// incompatible-version 并跳过（rows: []），Inventory 页与 gate / prompt-inject
// 行都不加载。
//
// 这里只断言声明本身（公开契约），不重实现 SemVer 匹配：权威判定在 DSH 侧，
// 仓库级门禁在 scripts/check-bundle-versions.mjs（规则 1，用 scripts/lib/semver-range.mjs）。
// 早先版本在测试里手写了一份 caret 匹配，那既不是产品行为、又和 npm 的
// prerelease 规则分叉，故删除。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const packageRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
const manifest = JSON.parse(readFileSync(join(packageRoot, 'package.json'), 'utf8'))

// 本工作区当前构建目标的 DSH 版本。权威来源是仓库根
// scripts/check-bundle-versions.mjs 的 DSH_TARGET_VERSION；工作区重定目标时
// 两处一起改。写死是有意的：包测试不能依赖宿主运行时，也不该猜。
const WORKSPACE_DSH_TARGET = '0.3.0-rc.1'

test('engines.dsh pins the DSH runtime this workspace targets', () => {
  const declared = manifest.engines?.dsh
  assert.equal(typeof declared, 'string', 'engines.dsh 缺失时 DSH 会退回 peerDependencies 判定')
  // references/dsh-version.md: 下界写成运行版本原文，prerelease 后缀不能省——
  // `^0.3.0` 不接受运行中的 `0.3.0-rc.1`。
  assert.equal(
    declared,
    '^' + WORKSPACE_DSH_TARGET,
    '声明必须是 ^<target>；写成 ^0.3.0 或更低的线都会被 host 判 incompatible-version',
  )
})

test('the declared floor is no longer the legacy 0.2 line', () => {
  assert.doesNotMatch(
    manifest.engines.dsh,
    /0\.2\./,
    'engines.dsh 停在 0.2 线时 DSH 会跳过整个 bundle，Inventory 页不会出现',
  )
})
