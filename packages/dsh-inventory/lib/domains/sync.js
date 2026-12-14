/**
 * Domain entry: sync — publish or apply the plugin manifest.
 *
 * Re-exports only (see `./skills.js`). `manifest` / `fleet` / `sync-diff` /
 * `sync-remote` / `sync-state` / `sync-apply` stay private: they are one
 * protocol, consumed by `sync-service` and by tests, not by other domains.
 */
export { handleSync, handleSyncApply, handleSyncConfig, handleSyncPreview, SYNC_STATUS_TTL_MS } from '../sync-routes.js'
export {
  PUBLISH_ATTEMPTS,
  invalidateRemoteCache,
  resolveTransport,
  syncApply,
  syncConfigure,
  syncPreview,
  syncPublish,
  syncStatus,
} from '../sync-service.js'
