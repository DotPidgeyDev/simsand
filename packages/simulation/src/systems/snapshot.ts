import { query } from 'bitecs';

import { ACTION_IDS, LIFECYCLE_STATES, PERSONALITY_TRAITS, ageBandFor } from '@simsand/shared';
import type {
  CharacterPersonality,
  EntitySnapshot,
  ResourceNode,
  WorldMapData,
  WorldSnapshot,
} from '@simsand/shared';

import { toWorldMapData } from '../core/map.js';
import type { WorldMap } from '../core/map.js';
import type { SimulationWorld } from '../core/world.js';
import { inventoryFor } from '../economy/inventory.js';
import { isAway } from '../effects/effects.js';
import { snapshotShelters } from '../shelter/shelter.js';

import { Action } from '../components/action.js';
import { Attributes } from '../components/attributes.js';
import { Condition } from '../components/condition.js';
import { Identity } from '../components/identity.js';
import { Lifecycle } from '../components/lifecycle.js';
import { Personality } from '../components/personality.js';
import { Position } from '../components/position.js';
import { Appearance } from '../components/appearance.js';
import { Profession } from '../components/profession.js';
import { lifespanSeconds } from './lifecycle.js';

function snapshotPersonality(eid: number): CharacterPersonality {
  const personality = {} as CharacterPersonality;

  for (const trait of PERSONALITY_TRAITS) {
    personality[trait] = Personality[trait][eid];
  }

  return personality;
}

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

function snapshotReturning(world: SimulationWorld): Array<{ x: number; y: number }> {
  return [...world.returning.keys()]
    .map((key) => ({
      x: key % world.map.width,
      y: Math.floor(key / world.map.width),
    }))
    .sort((left, right) => left.y - right.y || left.x - right.x);
}

function walkTarget(
  world: SimulationWorld,
  id: string,
): { x: number; y: number } | null {
  const target = world.walkTargets.get(id);

  return target ? { ...target } : null;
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

    // Away on an expedition: not in the village, so not on the map.
    if (isAway(world, id)) continue;

    entitySnapshots.push({
      id,
      x: Position.x[eid],
      y: Position.y[eid],
      color: Appearance.color[eid],
      sprite: Appearance.sprite[eid],
      name: Identity.name[eid],
      profession: Profession.id[eid],
      action: ACTION_IDS[Action.kind[eid]] ?? 'idle',
      resting: Condition.resting[eid] === 1,
      eating: Condition.eating[eid] === 1,
      drinking: Condition.drinking[eid] === 1,
      working: Condition.working[eid] === 1,
      lifecycle: LIFECYCLE_STATES[Lifecycle.state[eid]],
      inventory: inventoryFor(world, id),
      destination: walkTarget(world, id),
      viewerId: world.viewerByCharacter.get(id) ?? null,
      personality: snapshotPersonality(eid),
      ageBand: ageBandFor(Lifecycle.ageSeconds[eid], lifespanSeconds(Attributes.constitution[eid])),
    });
  }

  return {
    tick,
    elapsedSeconds,
    map: snapshotMap(world.map),
    entities: entitySnapshots,
    nodes: snapshotNodes(world),
    returning: snapshotReturning(world),
    shelters: snapshotShelters(world),
  };
}
