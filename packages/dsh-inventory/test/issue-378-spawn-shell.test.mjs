// #378: on Windows `pnpm` is a shim, not an executable.
//
// `spawn('pnpm', { shell: false })` fails with ENOENT there (the name resolves to
// an extensionless sh script beside `pnpm.cmd`), so every update that needed
// `pnpm install` or a client rebuild was rolled back. `git` is a real .exe and
// must keep its direct spawn: changing its quoting is not part of this fix.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'

import { resolveSpawn } from '../lib/plugin-update.js'

test('a bare package manager runs through cmd.exe on Windows, arguments intact', () => {
  const plan = resolveSpawn('pnpm', ['install', '--prefer-offline'], 'win32')
  assert.match(plan.file, /cmd\.exe$/i)
  assert.deepEqual(plan.args, ['/d', '/s', '/c', 'pnpm', 'install', '--prefer-offline'])
  assert.equal(plan.shell, false, 'the argument array stays intact (no string concatenation)')
  assert.equal(plan.treeKill, true, 'a timeout must be able to kill the installer, not just cmd.exe')
})

test('an argument with cmd metacharacters is passed as a value, not re-parsed', () => {
  const plan = resolveSpawn('pnpm', ['add', 'a&b|c'], 'win32')
  // The dangerous word stays ONE argv element; nothing is joined into a shell line.
  assert.equal(plan.args.at(-1), 'a&b|c')
})

test('a real executable keeps its direct spawn on Windows', () => {
  const git = resolveSpawn('git', ['status', '--short'], 'win32')
  assert.deepEqual(git, { file: 'git', args: ['status', '--short'], shell: false })

  const cmdPath = resolveSpawn('C:/tools/pnpm.cmd', ['--version'], 'win32')
  assert.equal(cmdPath.shell, false, 'an explicit path is spawned directly')
})

test('other platforms are untouched', () => {
  assert.deepEqual(resolveSpawn('pnpm', ['install'], 'linux'), { file: 'pnpm', args: ['install'], shell: false })
})

test('pnpm actually starts on this Windows host', { skip: process.platform !== 'win32' ? 'Windows only' : false }, async () => {
  const plan = resolveSpawn('pnpm', ['--version'], 'win32')
  const output = await new Promise((resolve, reject) => {
    const child = spawn(plan.file, plan.args, { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] })
    let text = ''
    child.stdout.on('data', (chunk) => { text += String(chunk) })
    child.on('error', (error) => reject(error))
    child.on('close', (code) => (code === 0 ? resolve(text.trim()) : reject(new Error(`exit ${code}`))))
  })
  assert.match(output, /^\d+\.\d+/, `unexpected pnpm --version output: ${output}`)
})
