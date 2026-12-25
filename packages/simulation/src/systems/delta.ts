import type {
  EntitySnapshot,
  InventoryStack,
  ResourceNode,
  WorldDelta,
  WorldSnapshot,
} from '@simsand/shared';

function sameInventory(
  previous: readonly InventoryStack[],
  current: readonly InventoryStack[],
): boolean {
  if (previous.length !== current.length) return false;

  for (let i = 0; i < previous.length; i++) {
    if (
      previous[i]!.item !== current[i]!.item
      || previous[i]!.quantity !== current[i]!.quantity
    ) {
      return false;
    }
  }

  return true;
}

function sameNodes(
  previous: readonly ResourceNode[],
  current: readonly ResourceNode[],
): boolean {
  if (previous.length !== current.length) return false;

  for (let i = 0; i < previous.length; i++) {
    const left = previous[i]!;
    const right = current[i]!;

    if (
      left.x !== right.x
      || left.y !== right.y
      || left.item !== right.item
      || left.quantity !== right.quantity
    ) {
      return false;
    }
  }

  return true;
}

function sameReturning(
  previous: WorldSnapshot['returning'],
  current: WorldSnapshot['returning'],
): boolean {
  if (previous.length !== current.length) return false;

  for (let i = 0; i < previous.length; i++) {
    if (previous[i]!.x !== current[i]!.x || previous[i]!.y !== current[i]!.y) {
      return false;
    }
  }

  return true;
}

function sameDestination(
  previous: EntitySnapshot['destination'],
  current: EntitySnapshot['destination'],
): boolean {
  if (previous === null || current === null) return previous === current;

  return previous.x === current.x && previous.y === current.y;
}

function hasChanged(
  previous: EntitySnapshot,
  current: EntitySnapshot,
): boolean {
  return (
    previous.x !== current.x ||
    previous.y !== current.y ||
    previous.color !== current.color ||
    previous.sprite !== current.sprite ||
    previous.resting !== current.resting ||
    previous.eating !== current.eating ||
    previous.drinking !== current.drinking ||
    previous.working !== current.working ||
    previous.lifecycle !== current.lifecycle ||
    previous.ageBand !== current.ageBand ||
    !sameInventory(previous.inventory, current.inventory) ||
    !sameDestination(previous.destination, current.destination)
  );
}

export function createWorldDelta(
  previous: WorldSnapshot,
  current: WorldSnapshot,
): WorldDelta {
  const previousEntities = new Map(
    previous.entities.map((entity) => [entity.id, entity]),
  );

  const changedEntities = current.entities.filter((entity) => {
    const previousEntity = previousEntities.get(entity.id);

    return (
      previousEntity === undefined ||
      hasChanged(previousEntity, entity)
    );
  });

  const currentIds = new Set(current.entities.map((entity) => entity.id));

  const removed = previous.entities
    .filter((entity) => !currentIds.has(entity.id))
    .map((entity) => entity.id);

  const delta: WorldDelta = {
    tick: current.tick,
    elapsedSeconds: current.elapsedSeconds,
    entities: changedEntities,
    removed,
  };

  if (!sameNodes(previous.nodes, current.nodes)) {
    delta.nodes = current.nodes;
  }

  if (!sameReturning(previous.returning, current.returning)) {
    delta.returning = current.returning;
  }

  return delta;
}
