import { ITEM_IDS, LIFECYCLE_STATES } from '@simsand/shared';
import type { ItemId } from '@simsand/shared';

import { Lifecycle } from '../components/lifecycle.js';
import { Position } from '../components/position.js';
import { routeToTile } from '../core/map.js';
import type { TerrainRoute } from '../core/map.js';
import type { SimulationWorld } from '../core/world.js';
import { isAway, isShunned } from '../effects/effects.js';
import { pairKey } from '../social/relationships.js';
import { haulerOf } from '../burial/burial.js';
import { heldQuantity } from './inventory.js';

const DEAD = LIFECYCLE_STATES.indexOf('dead');

export interface StackRoute {
  id: string;
  item: ItemId;
  route: TerrainRoute;
}

export interface StackRouteOptions {
  // Buy only walks to someone already met. Loot does not require a meeting.
  knownOnly?: boolean;
  // Living holders only. False routes to a corpse that still holds the item.
  livingOnly?: boolean;
}

// The first catalog item this holder still has. Missing when the stacks are gone.
export function firstHeldItem(world: SimulationWorld, holderId: string): ItemId | undefined {
  for (const item of ITEM_IDS) {
    if (heldQuantity(world, holderId, item) >= 1) return item;
  }

  return undefined;
}

// Lowest stable ID among adjacent corpses that still hold a stack.
export function lootableCorpseId(
  world: SimulationWorld,
  nearbyDead: readonly { id: string }[],
): string | undefined {
  let best: string | undefined;

  for (const corpse of nearbyDead) {
    if (firstHeldItem(world, corpse.id) === undefined) continue;
    if (haulerOf(world, corpse.id)) continue;
    if (best === undefined || corpse.id < best) best = corpse.id;
  }

  return best;
}

// Nearest reachable corpse that still holds a stack.
export function lootRoute(
  world: SimulationWorld,
  eid: number,
  selfId: string,
): StackRoute | undefined {
  let best: StackRoute | undefined;

  for (const item of ITEM_IDS) {
    const route = stackRoute(world, eid, selfId, item, { livingOnly: false });
    if (!route) continue;

    if (
      !best
      || route.route.distance < best.route.distance
      || (route.route.distance === best.route.distance && route.id < best.id)
    ) {
      best = route;
    }
  }

  return best;
}

// Lowest stable ID among adjacent known holders of this item.
export function knownHolderId(
  world: SimulationWorld,
  selfId: string,
  nearby: readonly { id: string }[],
  item: ItemId,
): string | undefined {
  let best: string | undefined;

  for (const neighbor of nearby) {
    const record = world.relationships.get(pairKey(selfId, neighbor.id));

    if (!record || record.meetings < 1) continue;
    if (heldQuantity(world, neighbor.id, item) < 1) continue;
    if (best === undefined || neighbor.id < best) best = neighbor.id;
  }

  return best;
}

// Nearest reachable holder of this item, on another tile. A tie keeps the
// lowest stable ID. Missing when nobody holding it can be reached.
export function stackRoute(
  world: SimulationWorld,
  eid: number,
  selfId: string,
  item: ItemId,
  options: StackRouteOptions = {},
): StackRoute | undefined {
  if (isShunned(world, selfId)) return undefined;

  const knownOnly = options.knownOnly ?? false;
  const livingOnly = options.livingOnly ?? true;
  let best: StackRoute | undefined;

  for (const [holderId, record] of world.inventories) {
    if (holderId === selfId) continue;
    if (!record.stacks.some((stack) => stack.item === item && stack.quantity >= 1)) continue;

    const other = world.entityIds.get(holderId);
    if (other === undefined) continue;
    if (isAway(world, holderId) || isShunned(world, holderId)) continue;

    const dead = Lifecycle.state[other] === DEAD;
    if (livingOnly && dead) continue;
    if (!livingOnly && !dead) continue;
    if (dead && haulerOf(world, holderId)) continue;

    if (knownOnly) {
      const pair = world.relationships.get(pairKey(selfId, holderId));
      if (!pair || pair.meetings < 1) continue;
    }

    const route = routeToTile(world.map, Position.x[eid], Position.y[eid], Position.x[other], Position.y[other]);
    if (!route || route.distance <= 0) continue;

    if (
      !best
      || route.distance < best.route.distance
      || (route.distance === best.route.distance && holderId < best.id)
    ) {
      best = { id: holderId, item, route };
    }
  }

  return best;
}
