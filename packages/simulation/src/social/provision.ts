import { ACTION_IDS, LIFECYCLE_STATES } from '@simsand/shared';

import { Action } from '../components/action.js';
import { Condition } from '../components/condition.js';
import { Lifecycle } from '../components/lifecycle.js';
import { Needs } from '../components/needs.js';
import { Position } from '../components/position.js';
import { routeToTile } from '../core/map.js';
import type { SimulationWorld } from '../core/world.js';
import { MEAL_ITEM, heldQuantity } from '../economy/inventory.js';
import { relationshipsFor } from '../history/records.js';
import { HUNGER_RESUME_AT } from '../systems/needs.js';
import { isAway, isShunned } from '../effects/effects.js';
import { believedHunger } from './beliefs.js';
import type { CompanionRoute } from './companion.js';
import { pairKey } from './relationships.js';

const DEAD = LIFECYCLE_STATES.indexOf('dead');
const EAT = ACTION_IDS.indexOf('eat');

// Alive, holding no food, and hungry past the quiet line or already at the
// free meal. A held meal would end that hunger at once.
export function wantsFood(world: SimulationWorld, id: string): boolean {
  const eid = world.entityIds.get(id);

  if (eid === undefined || Lifecycle.state[eid] === DEAD) return false;
  if (isAway(world, id) || isShunned(world, id)) return false;
  if (heldQuantity(world, id, MEAL_ITEM) >= 1) return false;

  return Needs.hunger[eid] > HUNGER_RESUME_AT || (Action.kind[eid] === EAT && Condition.eating[eid] === 1);
}

// Live hunger, or a kept report that they are hungry. A held meal still
// means they do not want food.
export function wantsFoodFor(world: SimulationWorld, listenerId: string, id: string): boolean {
  if (wantsFood(world, id)) return true;

  const eid = world.entityIds.get(id);

  if (eid === undefined || Lifecycle.state[eid] === DEAD) return false;
  if (isAway(world, id) || isShunned(world, id)) return false;
  if (heldQuantity(world, id, MEAL_ITEM) >= 1) return false;

  return believedHunger(world, listenerId, id) > HUNGER_RESUME_AT;
}

// Lowest stable ID among neighbours this character has met who want food.
export function knownRecipientId(
  world: SimulationWorld,
  selfId: string,
  nearby: readonly { id: string }[],
): string | undefined {
  let best: string | undefined;

  for (const neighbor of nearby) {
    const record = world.relationships.get(pairKey(selfId, neighbor.id));

    if (!record || record.meetings < 1) continue;
    if (!wantsFoodFor(world, selfId, neighbor.id)) continue;
    if (best === undefined || neighbor.id < best) best = neighbor.id;
  }

  return best;
}

// Someone this character has met who wants food, on another tile, with the
// next step toward where they stand now. Most meetings first; a tie keeps
// the lowest stable ID.
export function recipientRoute(world: SimulationWorld, eid: number, selfId: string): CompanionRoute | undefined {
  if (isShunned(world, selfId)) return undefined;

  const known = relationshipsFor(world, selfId)
    .map((record) => ({ id: record.a === selfId ? record.b : record.a, meetings: record.meetings }))
    .filter((other) => other.meetings >= 1)
    .sort((left, right) => right.meetings - left.meetings || (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));

  for (const { id } of known) {
    if (!wantsFoodFor(world, selfId, id)) continue;

    const other = world.entityIds.get(id)!;
    const route = routeToTile(world.map, Position.x[eid], Position.y[eid], Position.x[other], Position.y[other]);

    if (route && route.distance > 0) return { id, route };
  }

  return undefined;
}
