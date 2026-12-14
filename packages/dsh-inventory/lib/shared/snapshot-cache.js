/**
 * The snapshot cache, and the only way to drop it.
 *
 * The warm snapshot is the one piece of mutable state FIVE domains write: every
 * route that changes installation state has to make the cached copy a lie.
 * Keeping the container here — below the snapshot aggregator, beside the other
 * shared infrastructure — means those routes depend on a 40-line holder instead
 * of importing `snapshot-service` and dragging its seventeen collectors (and,
 * transitively, every domain they touch) into the write path (#531).
 *
 * The behaviour is unchanged, and deliberately so:
 *   - a built snapshot stays warm for `CACHE_MS`;
 *   - `invalidateSnapshot()` drops it, and only it — the session-event cache in
 *     the snapshot domain keeps its own lifetime;
 *   - `builds` is a monotone counter that `invalidateSnapshot()` does NOT
 *     reset, because a reader uses it to tell a rebuilt snapshot from a reused
 *     one (`buildCount` on the payload).
 */

/** How long a built snapshot stays warm. */
export const CACHE_MS = 15_000

/** @type {{at: number, payload: object|null, builds: number}} */
const cache = { at: 0, payload: null, builds: 0 }

/** The cached snapshot while it is still fresh, otherwise null. */
export function readWarmSnapshot(now = Date.now()) {
  if (cache.payload === null) return null
  return now - cache.at < CACHE_MS ? cache.payload : null
}

/**
 * Publish a freshly built snapshot and count the build.
 * @returns {number} the build number, to stamp onto the payload as `buildCount`
 */
export function writeSnapshot(payload, now = Date.now()) {
  cache.at = now
  cache.payload = payload
  cache.builds += 1
  return cache.builds
}

/** A write makes the cached snapshot a lie; drop it instead of serving stale state. */
export function invalidateSnapshot() {
  cache.at = 0
  cache.payload = null
}
