import { query } from 'bitecs';

import { ACTION_IDS, LIFECYCLE_STATES } from '@simsand/shared';
import type { CommandIssuer } from '@simsand/shared';

import { Action } from '../components/action.js';
import { Condition } from '../components/condition.js';
import { Identity } from '../components/identity.js';
import { Lifecycle } from '../components/lifecycle.js';
import { Needs } from '../components/needs.js';
import { Personality } from '../components/personality.js';
import { Position } from '../components/position.js';
import { getTile } from '../core/map.js';
import type { SimulationWorld } from '../core/world.js';
import { createRandom } from '../core/random.js';
import { generateCharacterProfile, spriteIdFor } from '../characters/profile.js';
import { createCharacter } from '../entities/create-character.js';
import { openPyre } from '../gatherings/gatherings.js';
import { recordLifecycleEvent } from '../log/events.js';
import { nextCharacterId } from '../population/population.js';

const DEAD = LIFECYCLE_STATES.indexOf('dead');
const PLACEMENT_TRIES = 64;

export interface SpawnCorpseResult {
  status: 'applied';
  characterId: string;
  x: number;
  y: number;
  logEventId: string;
}

export interface BeginRiteResult {
  status: 'applied';
  hostId: string;
  corpseId: string;
  x: number;
  y: number;
  logEventId: string;
}

export type DemoRejection = {
  status: 'rejected';
  reason: 'tile_unavailable' | 'character_not_found' | 'out_of_bounds';
  message: string;
};

function landTileAt(
  world: SimulationWorld,
  x: number,
  y: number,
): { x: number; y: number } | undefined {
  if (!Number.isInteger(x) || !Number.isInteger(y)) return undefined;
  if (x < 0 || y < 0 || x >= world.map.width || y >= world.map.height) return undefined;

  const terrain = getTile(world.map, x, y);

  if (!terrain || terrain === 'rock' || terrain === 'water') return undefined;

  return { x, y };
}

function randomLandTile(world: SimulationWorld): { x: number; y: number } | undefined {
  const random = createRandom((world.seed ^ world.tick ^ 0xc0ffe) >>> 0);

  for (let i = 0; i < PLACEMENT_TRIES; i++) {
    const x = Math.floor(random() * world.map.width);
    const y = Math.floor(random() * world.map.height);
    const tile = landTileAt(world, x, y);

    if (tile) return tile;
  }

  return undefined;
}

function spawnDeadBody(
  world: SimulationWorld,
  tile: { x: number; y: number },
  commandId: string,
  issuer: CommandIssuer,
): SpawnCorpseResult {
  const characterId = nextCharacterId(world);
  const x = tile.x + 0.5;
  const y = tile.y + 0.5;

  createCharacter(world, {
    id: characterId,
    x,
    y,
    velocityX: 0,
    velocityY: 0,
    color: 0x888888,
    sprite: spriteIdFor(world.seed, characterId),
    ...generateCharacterProfile(world.seed, characterId),
    lifecycle: 'dead',
    diedAt: world.elapsedSeconds,
    action: 'idle',
    actionSeconds: 0,
  });

  const logged = recordLifecycleEvent(
    world,
    'character.created',
    characterId,
    { x, y },
    () => ({ x, y, commandId, issuer }),
  );

  return {
    status: 'applied',
    characterId,
    x,
    y,
    logEventId: logged.eventId,
  };
}

// Place a dead body on land. Optional tile; otherwise a random walkable tile.
export function spawnCorpse(
  world: SimulationWorld,
  commandId: string,
  issuer: CommandIssuer,
  params: { x?: number; y?: number },
): SpawnCorpseResult | DemoRejection {
  const tile = params.x !== undefined && params.y !== undefined
    ? landTileAt(world, params.x, params.y)
    : randomLandTile(world);

  if (!tile) {
    if (params.x !== undefined && params.y !== undefined) {
      if (
        !Number.isInteger(params.x)
        || !Number.isInteger(params.y)
        || params.x < 0
        || params.y < 0
        || params.x >= world.map.width
        || params.y >= world.map.height
      ) {
        return {
          status: 'rejected',
          reason: 'out_of_bounds',
          message: `Position (${params.x}, ${params.y}) is outside the world or not a tile`,
        };
      }

      return {
        status: 'rejected',
        reason: 'tile_unavailable',
        message: `Tile (${params.x}, ${params.y}) is not land`,
      };
    }

    return {
      status: 'rejected',
      reason: 'tile_unavailable',
      message: 'No land tile available for a corpse',
    };
  }

  return spawnDeadBody(world, tile, commandId, issuer);
}

function pickHost(world: SimulationWorld): number | undefined {
  let best: { eid: number; empathy: number; quiet: boolean } | undefined;

  for (const eid of query(world.ecs, [Lifecycle, Needs, Personality, Identity])) {
    if (Lifecycle.state[eid] === DEAD) continue;

    const quiet = Needs.hunger[eid] <= 0.3
      && Needs.thirst[eid] <= 0.3
      && Needs.fatigue[eid] <= 0.3;
    const empathy = Personality.empathy[eid];

    if (
      !best
      || (quiet && !best.quiet)
      || (quiet === best.quiet && empathy > best.empathy)
      || (quiet === best.quiet && empathy === best.empathy && Identity.id[eid] < Identity.id[best.eid])
    ) {
      best = { eid, empathy, quiet };
    }
  }

  return best?.eid;
}

function forceBurn(world: SimulationWorld, hostEid: number, corpseId: string): void {
  Needs.hunger[hostEid] = Math.min(Needs.hunger[hostEid], 0.1);
  Needs.thirst[hostEid] = Math.min(Needs.thirst[hostEid], 0.1);
  Needs.fatigue[hostEid] = Math.min(Needs.fatigue[hostEid], 0.1);
  Condition.resting[hostEid] = 0;
  Condition.eating[hostEid] = 0;
  Condition.drinking[hostEid] = 0;
  Condition.working[hostEid] = 0;
  Action.kind[hostEid] = ACTION_IDS.indexOf('burn');
  Action.elapsed[hostEid] = 0.1;
  Action.target[hostEid] = corpseId;
  Action.cooldown.burn[hostEid] = 0;
  openPyre(world, Identity.id[hostEid], corpseId);
}

// Spawn a corpse on the host's tile and put them on burn so a pyre opens.
export function beginRite(
  world: SimulationWorld,
  commandId: string,
  issuer: CommandIssuer,
): BeginRiteResult | DemoRejection {
  const hostEid = pickHost(world);

  if (hostEid === undefined) {
    return {
      status: 'rejected',
      reason: 'character_not_found',
      message: 'No living character is available to host a rite',
    };
  }

  const tileX = Math.floor(Position.x[hostEid]);
  const tileY = Math.floor(Position.y[hostEid]);
  const tile = landTileAt(world, tileX, tileY) ?? randomLandTile(world);

  if (!tile) {
    return {
      status: 'rejected',
      reason: 'tile_unavailable',
      message: 'No land tile available for a corpse',
    };
  }

  const spawned = spawnDeadBody(world, tile, commandId, issuer);
  forceBurn(world, hostEid, spawned.characterId);

  return {
    status: 'applied',
    hostId: Identity.id[hostEid],
    corpseId: spawned.characterId,
    x: spawned.x,
    y: spawned.y,
    logEventId: spawned.logEventId,
  };
}
