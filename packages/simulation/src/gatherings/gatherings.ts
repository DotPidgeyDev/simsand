import { query } from 'bitecs';

import { LIFECYCLE_STATES } from '@simsand/shared';
import type { GatheringRecord } from '@simsand/shared';

import { Identity } from '../components/identity.js';
import { Lifecycle } from '../components/lifecycle.js';
import { Position } from '../components/position.js';
import { routeToTile } from '../core/map.js';
import type { TerrainRoute } from '../core/map.js';
import type { SimulationWorld } from '../core/world.js';
import { pairKey } from '../social/relationships.js';

const DEAD = LIFECYCLE_STATES.indexOf('dead');

function nextGatheringId(world: SimulationWorld): string {
  let max = 0;

  for (const gathering of world.gatherings.values()) {
    const match = /^gather-(\d+)$/.exec(gathering.gatheringId);

    if (match) max = Math.max(max, Number(match[1]));
  }

  return `gather-${max + 1}`;
}

// Open a pyre on this corpse when the host starts burning. One per body.
export function openPyre(
  world: SimulationWorld,
  hostId: string,
  corpseId: string,
): GatheringRecord | undefined {
  for (const gathering of world.gatherings.values()) {
    if (gathering.kind === 'pyre' && gathering.focusId === corpseId) return gathering;
  }

  const corpseEid = world.entityIds.get(corpseId);

  if (corpseEid === undefined) return undefined;
  if (Lifecycle.state[corpseEid] !== DEAD) return undefined;
  for (const carried of world.hauling.values()) {
    if (carried === corpseId) return undefined;
  }

  const gathering: GatheringRecord = {
    gatheringId: nextGatheringId(world),
    kind: 'pyre',
    focusId: corpseId,
    x: Math.floor(Position.x[corpseEid]),
    y: Math.floor(Position.y[corpseEid]),
    hostId,
    startedAt: world.elapsedSeconds,
  };

  world.gatherings.set(gathering.gatheringId, gathering);
  return gathering;
}

export function closeGatheringForCorpse(world: SimulationWorld, corpseId: string): void {
  for (const [id, gathering] of world.gatherings) {
    if (gathering.focusId === corpseId) world.gatherings.delete(id);
  }
}

// Nearest open gathering the walker can reach that is not already underfoot.
// A stranger does not flock: the walker seeks a pyre they host, or one whose
// host they have already met.
export function gatheringRoute(world: SimulationWorld, eid: number, selfId: string): TerrainRoute | undefined {
  if (world.gatherings.size === 0) return undefined;

  const originX = Position.x[eid];
  const originY = Position.y[eid];
  let best: TerrainRoute | undefined;

  for (const gathering of world.gatherings.values()) {
    const knowsHost = gathering.hostId === selfId
      || (world.relationships.get(pairKey(selfId, gathering.hostId))?.meetings ?? 0) >= 1;

    if (!knowsHost) continue;

    const route = routeToTile(world.map, originX, originY, gathering.x, gathering.y);

    if (!route || route.distance <= 0) continue;

    if (!best || route.distance < best.distance) best = route;
  }

  return best;
}

export function hasOpenGathering(world: SimulationWorld): boolean {
  return world.gatherings.size > 0;
}

// Living characters on the same or neighbouring tile as the corpse.
// Always includes the host.
export function adjacentAttendees(
  world: SimulationWorld,
  hostId: string,
  corpseId: string,
): string[] {
  const attendees = new Set<string>([hostId]);
  const corpseEid = world.entityIds.get(corpseId);

  if (corpseEid === undefined) return [hostId];

  const originX = Math.floor(Position.x[corpseEid]);
  const originY = Math.floor(Position.y[corpseEid]);

  for (const other of query(world.ecs, [Identity, Position, Lifecycle])) {
    if (Lifecycle.state[other] === DEAD) continue;

    const dx = Math.abs(Math.floor(Position.x[other]) - originX);
    const dy = Math.abs(Math.floor(Position.y[other]) - originY);

    if (Math.max(dx, dy) > 1) continue;

    attendees.add(Identity.id[other]);
  }

  return [...attendees].sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));
}
