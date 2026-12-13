/**
 * Domain entry: snapshot — the one aggregate read of the installation.
 *
 * Re-exports only (see `./skills.js`). Everything else in this domain is
 * private on purpose: the collectors exist to build ONE payload, and the write
 * routes that used to import this aggregator only ever wanted the cache drop,
 * which now lives in `shared/snapshot-cache.js`.
 */
export { getSnapshot } from '../snapshot-service.js'
