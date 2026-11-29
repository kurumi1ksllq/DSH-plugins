import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { name: string }

/**
 * 宿主 client-modules 按 boot graph 的 entry id（= 包名）校验客户端 bundle 的
 * __ModuleLoader__.load 注册名，并按同一 id 管理样式标签与插件配置卡片；两侧必须一致。
 * fork 改包名后未同步注册名时，客户端半会整体加载失败（issue-2 的根因）。
 */
describe('客户端 bundle 注册名契约', () => {
  it('lib/client.js 以 package.json 的 name 注册', () => {
    const bundle = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
    const banner = bundle.match(/^window\.__ModuleLoader__\.load\(\{id:(`?)([^`,]+)\1/u)
    expect(banner, 'lib/client.js 缺少 __ModuleLoader__.load 注册头').not.toBeNull()
    const raw = banner![2]!
    const registeredId = raw.startsWith('"') ? JSON.parse(raw) : raw
    expect(registeredId).toBe(packageJson.name)
  })

  it('plugins.bundle.config 槽位 key 使用包名', async () => {
    const { BUNDLE_KEY } = await import('./client/bundle-config.js')
    expect(BUNDLE_KEY).toBe(packageJson.name)
  })
})
