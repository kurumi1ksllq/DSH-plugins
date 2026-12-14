/**
 * Domain entry: vault — where a skill is registered but inactive.
 *
 * Re-exports only (see `./skills.js`). `vault.js` still re-exports `dshHome`
 * for `test/dsh-home.test.mjs`, which pins that every module resolving a home
 * agrees on the same resolver; that forwarder is a published contract, not dead
 * code, so it stays (#531).
 */
export {
  VAULT_SOURCE,
  isSingleFileSkill,
  moveIntoVault,
  moveOutOfVault,
  scanVault,
  vaultDir,
  vaultRoots,
} from '../vault.js'
