/**
 * Domain entry: update — move this plugin's own checkout and report progress.
 *
 * Re-exports only (see `./skills.js`). `plugin-update` itself is private: its
 * nineteen exports are the update protocol's internals (git probes, install and
 * build steps) and the routes are the only consumer.
 */
export { handlePluginUpdate, handlePluginUpdateApply } from '../plugin-update-routes.js'
