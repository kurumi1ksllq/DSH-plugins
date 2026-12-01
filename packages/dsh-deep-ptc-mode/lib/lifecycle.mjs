// Serialize definition replacement. The registry retains revisions used by old sessions.
export function presetLifecycle(register, getDefinition, onError) {
  let disposed = false;
  let unregister;
  let registered; // the definition that is currently registered (#363)
  let queue = Promise.resolve();
  const refresh = () => {
    queue = queue.then(async () => {
      if (disposed) return;
      const definition = await getDefinition(); // Validate before removing the last good definition.
      const previous = registered;
      await unregister?.();
      unregister = undefined;
      if (disposed) return;
      try {
        const release = await register(definition);
        if (disposed) await release();
        else { unregister = release; registered = definition; }
      } catch (error) {
        // #363: `register` can refuse (duplicate id, empty id) — and we have
        // already dropped the old definition, so the preset would silently
        // vanish from the roster. Put the last good one back before rethrowing.
        if (previous !== undefined) {
          try {
            const release = await register(previous);
            if (disposed) await release();
            else { unregister = release; registered = previous; }
          } catch (restoreError) {
            onError(restoreError);
          }
        }
        throw error;
      }
    });
    const operation = queue;
    queue = operation.catch(error => onError(error));
    return operation;
  };
  return {
    refresh,
    async dispose() {
      disposed = true;
      await queue;
      await unregister?.();
      unregister = undefined;
    },
  };
}
