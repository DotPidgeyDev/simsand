import { query } from 'bitecs';

import { LIFECYCLE_STATES } from '@simsand/shared';
import type { EntitySnapshot, ResourceNode, WorldMapData, WorldSnapshot } from '@simsand/shared';

import { toWorldMapData } from '../core/map.js';
import type { WorldMap } from '../core/map.js';
import type { SimulationWorld } from '../core/world.js';
import { inventoryFor } from '../economy/inventory.js';

import { Condition } from '../components/condition.js';
import { Identity } from '../components/identity.js';
import { Lifecycle } from '../components/lifecycle.js';
import { Position } from '../components/position.js';
import { Appearance } from '../components/appearance.js';

// Terrain is fixed once a map is generated or restored, so every snapshot
// of a world shares one frozen copy of its tiles.
const mapData = new WeakMap<WorldMap, Readonly<WorldMapData>>();

function snapshotMap(map: WorldMap): WorldMapData {
  let data = mapData.get(map);

  if (!data) {
    const copy = toWorldMapData(map);
    Object.freeze(copy.tiles);
    data = Object.freeze(copy);
    mapData.set(map, data);
  }

  return data;
}

function snapshotNodes(world: SimulationWorld): ResourceNode[] {
  return [...world.nodes.values()]
    .map((node) => ({ ...node }))
    .sort((left, right) => left.y - right.y || left.x - right.x);
}

export function createWorldSnapshot(
  world: SimulationWorld,
  tick: number,
  elapsedSeconds: number,
): WorldSnapshot {
  const entities = query(world.ecs, [
    Identity,
    Position,
    Appearance,
  ]);

  const entitySnapshots: EntitySnapshot[] = [];

  for (const eid of entities) {
    const id = Identity.id[eid];

    entitySnapshots.push({
      id,
      x: Position.x[eid],
      y: Position.y[eid],
      color: Appearance.color[eid],
      sprite: Appearance.sprite[eid],
      resting: Condition.resting[eid] === 1,
      eating: Condition.eating[eid] === 1,
      drinking: Condition.drinking[eid] === 1,
      working: Condition.working[eid] === 1,
      lifecycle: LIFECYCLE_STATES[Lifecycle.state[eid]],
      inventory: inventoryFor(world, id),
    });
  }

  return {
    tick,
    elapsedSeconds,
    map: snapshotMap(world.map),
    entities: entitySnapshots,
    nodes: snapshotNodes(world),
  };
}
