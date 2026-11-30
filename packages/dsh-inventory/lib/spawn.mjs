// Platform-aware spawn planning for package managers (#378).
//
// Windows package managers are shims, not executables: `pnpm` is an
// extensionless shell script beside `pnpm.cmd`, so `spawn('pnpm', {shell:false})`
// fails with ENOENT. Routing the bare name through `cmd.exe` keeps the argument
// array (no string concatenation, no metacharacter injection) while giving the
// OS something it can actually execute.

const WIN_SHIMS = new Set(['pnpm', 'npm', 'npx', 'yarn', 'corepack'])

/**
 * @param {string} file
 * @param {string[]} args
 * @param {NodeJS.Platform} [platform]
 * @returns {{file: string, args: string[], shell: false, treeKill?: true}}
 */
export function resolveSpawn(file, args, platform = process.platform) {
  const argv = Array.isArray(args) ? args.map(String) : []
  const looksLikePath = /[\/]/.test(file) || /\.(?:exe|cmd|bat)$/i.test(file)
  if (platform !== 'win32' || looksLikePath || !WIN_SHIMS.has(file.toLowerCase())) {
    return { file, args: argv, shell: false }
  }
  // `/d` skips AutoRun, `/s` keeps quoting predictable, `/c` runs the rest.
  return {
    file: process.env.ComSpec || 'cmd.exe',
    args: ['/d', '/s', '/c', file, ...argv],
    shell: false,
    // The child is cmd.exe; the real work runs as its grandchild. A timeout must
    // kill the TREE or the install keeps writing while rollback deletes files.
    treeKill: true,
  }
}
