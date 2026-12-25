import type { WorldDelta, WorldSnapshot } from '@simsand/shared';

export function applyDeltaToSnapshot(
  snapshot: WorldSnapshot,
  delta: WorldDelta,
): WorldSnapshot {
  const updates = new Map(
    delta.entities.map((entity) => [entity.id, entity]),
  );
  const removed = new Set(delta.removed);

  const entities = snapshot.entities
    .filter((entity) => !removed.has(entity.id))
    .map((entity) => updates.get(entity.id) ?? entity);

  for (const entity of delta.entities) {
    if (!snapshot.entities.some((existing) => existing.id === entity.id)) {
      entities.push(entity);
    }
  }

  return {
    ...snapshot,
    tick: delta.tick,
    elapsedSeconds: delta.elapsedSeconds,
    entities,
    nodes: delta.nodes ?? snapshot.nodes,
    returning: delta.returning ?? snapshot.returning,
  };
}
