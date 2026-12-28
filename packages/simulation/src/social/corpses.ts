import { query } from 'bitecs';

import { LIFECYCLE_STATES } from '@simsand/shared';

import { Identity } from '../components/identity.js';
import { Lifecycle } from '../components/lifecycle.js';
import { Position } from '../components/position.js';
import { routeToTile } from '../core/map.js';
import type { TerrainRoute } from '../core/map.js';
import type { SimulationWorld } from '../core/world.js';
import { haulerOf } from '../burial/burial.js';

const DEAD = LIFECYCLE_STATES.indexOf('dead');

export interface CorpseRoute {
  id: string;
  route: TerrainRoute;
}

// Nearest reachable body on another tile. Equal distance keeps the lowest
// stable ID. Missing when no corpse can be reached.
export function corpseRoute(world: SimulationWorld, eid: number): CorpseRoute | undefined {
  const originX = Position.x[eid];
  const originY = Position.y[eid];
  let best: CorpseRoute | undefined;

  for (const other of query(world.ecs, [Identity, Position, Lifecycle])) {
    if (other === eid) continue;
    if (Lifecycle.state[other] !== DEAD) continue;
    if (haulerOf(world, Identity.id[other]) !== undefined) continue;

    const route = routeToTile(world.map, originX, originY, Position.x[other], Position.y[other]);

    if (!route || route.distance <= 0) continue;

    const id = Identity.id[other];

    if (
      !best
      || route.distance < best.route.distance
      || (route.distance === best.route.distance && id < best.id)
    ) {
      best = { id, route };
    }
  }

  return best;
}
