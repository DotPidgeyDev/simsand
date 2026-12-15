import { query } from 'bitecs';

import { LIFECYCLE_STATES } from '@simsand/shared';
import type { ArrivalReason, JoinQueueEntry } from '@simsand/shared';

import { spriteIdFor } from '../characters/profile.js';
import { Lifecycle } from '../components/lifecycle.js';
import { getTile } from '../core/map.js';
import { createRandom } from '../core/random.js';
import type { SimulationWorld } from '../core/world.js';
import { createCharacter } from '../entities/create-character.js';
import { recordLifecycleEvent } from '../log/events.js';
import { readTuningNumber } from '../tuning.js';

import { sequentialDisplayName, takeNextQueued } from './join-queue.js';

const DEAD = LIFECYCLE_STATES.indexOf('dead');
const ARRIVAL_SEED_SALT = 0x27d4eb2d;
// Tries for a land tile before the newcomer waits for the next check.
const PLACEMENT_TRIES = 64;

export interface PopulationSettings {
  // Permanent living cap. Refill toward this when someone dies.
  floor: number;
  // At most one arrival in this long, so a world that empties refills
  // over time instead of in one tick.
  arrivalSeconds: number;
}

export const populationDefaults: Readonly<PopulationSettings> = Object.freeze({
  floor: 20,
  arrivalSeconds: 60,
});

// Repopulation runs unless SIMSAND_POPULATION_FLOOR is 0.
export function readPopulationSettings(
  env: Record<string, string | undefined> = process.env,
): PopulationSettings | null {
  const floor = readTuningNumber('SIMSAND_POPULATION_FLOOR', env.SIMSAND_POPULATION_FLOOR, populationDefaults.floor, true);

  if (!Number.isInteger(floor)) throw new Error('SIMSAND_POPULATION_FLOOR must be a whole number');
  if (floor === 0) return null;

  const arrivalSeconds = readTuningNumber(
    'SIMSAND_ARRIVAL_SECONDS',
    env.SIMSAND_ARRIVAL_SECONDS,
    populationDefaults.arrivalSeconds,
    true,
  );

  return { floor, arrivalSeconds };
}

export function livingCount(world: SimulationWorld): number {
  let living = 0;

  for (const eid of query(world.ecs, [Lifecycle])) {
    if (Lifecycle.state[eid] !== DEAD) living += 1;
  }

  return living;
}

// Runs after lifecycle, so a death this tick counts. Prefer a queued viewer;
// otherwise a seeded NPC. A newcomer starts at age zero on a land tile.
export function updatePopulation(world: SimulationWorld, settings: Readonly<PopulationSettings>): void {
  const { lastArrivalAt } = world.population;

  if (lastArrivalAt !== null && world.elapsedSeconds - lastArrivalAt < settings.arrivalSeconds) return;

  const living = livingCount(world);

  if (living >= settings.floor) return;

  const queued = takeNextQueued(world);
  const introduced = queued
    ? introduceQueued(world, queued, living, settings.floor)
    : introduceNpc(world, living, settings.floor);

  if (!introduced) {
    // Put a failed queue head back so they are not lost when placement fails.
    if (queued) world.joinQueue.unshift(queued);
    return;
  }

  world.population.lastArrivalAt = world.elapsedSeconds;
}

function introduceQueued(
  world: SimulationWorld,
  entry: JoinQueueEntry,
  living: number,
  floor: number,
): boolean {
  return introduce(world, {
    viewerId: entry.viewerId,
    name: sequentialDisplayName(entry.displayName, entry.lifeIndex),
    living,
    floor,
    reason: 'join_queue',
    onCreated: () => {
      world.viewerLifeCounts.set(entry.viewerId, entry.lifeIndex);
    },
  });
}

function introduceNpc(
  world: SimulationWorld,
  living: number,
  floor: number,
): boolean {
  return introduce(world, {
    viewerId: null,
    living,
    floor,
    reason: 'population_floor',
  });
}

function introduce(
  world: SimulationWorld,
  options: {
    viewerId: string | null;
    name?: string;
    living: number;
    floor: number;
    reason: ArrivalReason;
    onCreated?: () => void;
  },
): boolean {
  const id = nextCharacterId(world);
  const random = createRandom(arrivalSeed(world.seed, id));
  const tile = landTile(world, random);

  if (!tile) return false;

  createCharacter(world, {
    id,
    x: tile.x + 0.5,
    y: tile.y + 0.5,
    velocityX: (random() - 0.5) * 2,
    velocityY: (random() - 0.5) * 2,
    color: Math.floor(random() * 0xFFFFFF),
    sprite: spriteIdFor(world.seed, id),
    ageSeconds: 0,
    viewerId: options.viewerId,
    ...(options.name !== undefined ? { name: options.name } : {}),
  });

  options.onCreated?.();
  recordLifecycleEvent(world, 'character.arrived', id, { x: tile.x + 0.5, y: tile.y + 0.5 }, () => ({
    reason: options.reason,
    living: options.living,
    floor: options.floor,
  }));

  return true;
}

// The next `character-NNNN` after the highest in use, living or dead, so an
// ID is never reused.
export function nextCharacterId(world: SimulationWorld): string {
  let highest = 0;

  for (const id of world.entityIds.keys()) {
    const match = /^character-(\d+)$/.exec(id);
    if (match) highest = Math.max(highest, Number(match[1]));
  }

  return `character-${String(highest + 1).padStart(4, '0')}`;
}

function arrivalSeed(worldSeed: number, id: string): number {
  let hash = (worldSeed ^ ARRIVAL_SEED_SALT) | 0;

  for (let i = 0; i < id.length; i++) {
    hash = Math.imul(hash ^ id.charCodeAt(i), 0x5bd1e995);
  }

  return hash >>> 0;
}

function landTile(world: SimulationWorld, random: () => number): { x: number; y: number } | undefined {
  for (let i = 0; i < PLACEMENT_TRIES; i++) {
    const x = Math.floor(random() * world.map.width);
    const y = Math.floor(random() * world.map.height);
    const terrain = getTile(world.map, x, y);

    if (terrain && terrain !== 'rock' && terrain !== 'water') return { x, y };
  }

  return undefined;
}
