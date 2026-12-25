import { LIFECYCLE_STATES } from '@simsand/shared';

import { Lifecycle } from '../components/lifecycle.js';
import { Position } from '../components/position.js';
import { routeToTile } from '../core/map.js';
import type { TerrainRoute } from '../core/map.js';
import type { SimulationWorld } from '../core/world.js';
import { relationshipsFor } from '../history/records.js';
import { isAway, isShunned } from '../effects/effects.js';

const DEAD = LIFECYCLE_STATES.indexOf('dead');

export interface CompanionRoute {
  id: string;
  route: TerrainRoute;
}

export interface CompanyRoute {
  id: string;
  route: TerrainRoute;
}

// The nearest living person this character can walk to. Used by loneliness
// when nobody is beside them. Candidates are ranked by straight-line
// distance so a crowd does not pathfind to every person. A tie keeps the
// lowest stable ID. An unreachable nearest person is skipped.
export function companyRoute(world: SimulationWorld, eid: number, selfId: string): CompanyRoute | undefined {
  if (isShunned(world, selfId)) return undefined;

  const candidates: Array<{ id: string; distance: number }> = [];

  for (const [id, other] of world.entityIds) {
    if (id === selfId || Lifecycle.state[other] === DEAD) continue;
    if (isAway(world, id) || isShunned(world, id)) continue;

    const dx = Position.x[other] - Position.x[eid];
    const dy = Position.y[other] - Position.y[eid];
    candidates.push({ id, distance: dx * dx + dy * dy });
  }

  candidates.sort((left, right) => left.distance - right.distance || (left.id < right.id ? -1 : 1));

  for (const candidate of candidates) {
    const other = world.entityIds.get(candidate.id)!;
    const route = routeToTile(world.map, Position.x[eid], Position.y[eid], Position.x[other], Position.y[other]);

    if (route && route.distance > 0) return { id: candidate.id, route };
  }

  return undefined;
}

// Someone this character has met, alive and on another tile, with the next
// step toward where they stand now. Warmer valence first, then more
// meetings; a tie keeps the lowest stable ID. Missing when nobody they
// know can be reached.
export function companionRoute(world: SimulationWorld, eid: number, selfId: string): CompanionRoute | undefined {
  if (isShunned(world, selfId)) return undefined;

  const known = relationshipsFor(world, selfId)
    .map((record) => ({
      id: record.a === selfId ? record.b : record.a,
      meetings: record.meetings,
      valence: record.valence,
    }))
    .filter((other) => other.meetings >= 1)
    .sort((left, right) => right.valence - left.valence
      || right.meetings - left.meetings
      || (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));

  for (const { id } of known) {
    const other = world.entityIds.get(id);

    if (other === undefined || Lifecycle.state[other] === DEAD) continue;
    if (isAway(world, id) || isShunned(world, id)) continue;

    const route = routeToTile(world.map, Position.x[eid], Position.y[eid], Position.x[other], Position.y[other]);

    if (route && route.distance > 0) return { id, route };
  }

  return undefined;
}
