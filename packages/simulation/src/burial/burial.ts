import { LIFECYCLE_STATES } from '@simsand/shared';

import { Lifecycle } from '../components/lifecycle.js';
import { Position } from '../components/position.js';
import { getTile, mapHasBurial, nearestTerrainTile, stampBurials } from '../core/map.js';
import { closeGatheringForCorpse } from '../gatherings/gatherings.js';
import type { TerrainRoute } from '../core/map.js';
import type { SimulationWorld } from '../core/world.js';

const DEAD = LIFECYCLE_STATES.indexOf('dead');

export function placeGeneratedBurials(world: SimulationWorld): void {
  stampBurials(world.map, world.seed);
}

export function standingOnBurial(world: SimulationWorld, x: number, y: number): boolean {
  const tileX = Math.min(world.map.width - 1, Math.max(0, Math.floor(x)));
  const tileY = Math.min(world.map.height - 1, Math.max(0, Math.floor(y)));

  return getTile(world.map, tileX, tileY) === 'burial';
}

export function burialRoute(world: SimulationWorld, eid: number): TerrainRoute | undefined {
  const route = nearestTerrainTile(world.map, Position.x[eid], Position.y[eid], 'burial');

  if (!route || route.distance <= 0) return undefined;

  return route;
}

export function hasBurialSite(world: SimulationWorld): boolean {
  return mapHasBurial(world.map);
}

export function carriedCorpseId(world: SimulationWorld, haulerId: string): string | undefined {
  return world.hauling.get(haulerId);
}

export function haulerOf(world: SimulationWorld, corpseId: string): string | undefined {
  for (const [haulerId, carried] of world.hauling) {
    if (carried === corpseId) return haulerId;
  }

  return undefined;
}

export function dropHaul(world: SimulationWorld, id: string): void {
  world.hauling.delete(id);

  for (const [haulerId, corpseId] of world.hauling) {
    if (corpseId === id) world.hauling.delete(haulerId);
  }
}

// Take the body. Stacks stay on it. The corpse stands with the hauler.
export function startHaul(world: SimulationWorld, haulerId: string, corpseId: string): boolean {
  if (world.hauling.has(haulerId) || haulerOf(world, corpseId)) return false;

  const hauler = world.entityIds.get(haulerId);
  const corpse = world.entityIds.get(corpseId);

  if (hauler === undefined || corpse === undefined) return false;
  if (Lifecycle.state[corpse] !== DEAD) return false;

  world.hauling.set(haulerId, corpseId);
  closeGatheringForCorpse(world, corpseId);
  followHauler(world, haulerId);
  return true;
}

export function followHauler(world: SimulationWorld, haulerId: string): void {
  const corpseId = world.hauling.get(haulerId);
  if (!corpseId) return;

  const hauler = world.entityIds.get(haulerId);
  const corpse = world.entityIds.get(corpseId);

  if (hauler === undefined || corpse === undefined || Lifecycle.state[corpse] !== DEAD) {
    dropHaul(world, haulerId);
    return;
  }

  Position.x[corpse] = Position.x[hauler];
  Position.y[corpse] = Position.y[hauler];
}

export function followAllHaulers(world: SimulationWorld): void {
  for (const haulerId of [...world.hauling.keys()]) {
    followHauler(world, haulerId);
  }
}
