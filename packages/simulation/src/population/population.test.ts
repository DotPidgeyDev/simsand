import { describe, expect, it } from 'vitest';

import { LIFECYCLE_STATES, PERSISTED_WORLD_VERSION } from '@simsand/shared';

import { Lifecycle } from '../components/lifecycle.js';
import { Position } from '../components/position.js';
import { createSimulationClock } from '../core/clock.js';
import { getTile, createWorldMap } from '../core/map.js';
import { capturePersistedWorld, restorePersistedWorld, upgradePersistedWorld } from '../core/persistence.js';
import type { PersistedWorldV27, PersistedWorldV29 } from '../core/persistence.js';
import { createSimulationRunner, tickSimulation } from '../core/runner.js';
import { createSimulationWorld } from '../core/world.js';
import type { SimulationWorld } from '../core/world.js';
import { createPopulation } from '../entities/create-population.js';
import { Identity } from '../components/identity.js';
import { enqueueViewer } from './join-queue.js';
import { livingCount, readPopulationSettings, updatePopulation } from './population.js';

const DEAD = LIFECYCLE_STATES.indexOf('dead');
const settings = { floor: 3, arrivalSeconds: 60 };

function worldOf(count: number, seed = 7): SimulationWorld {
  const map = createWorldMap(12, 12, 'grass');

  for (let x = 0; x < 12; x++) map.tiles[x] = 2;

  const world = createSimulationWorld(map, seed);
  createPopulation(world, count, seed);
  return world;
}

function kill(world: SimulationWorld, id: string): void {
  Lifecycle.state[world.entityIds.get(id)!] = DEAD;
}

describe('repopulation', () => {
  it('adds no one while the living are at the floor', () => {
    const world = worldOf(3);

    updatePopulation(world, settings);

    expect(world.entityIds.size).toBe(3);
    expect(world.population.lastArrivalAt).toBeNull();
  });

  it('brings one newcomer below the floor, at age zero on land, and records the arrival', () => {
    const world = worldOf(3);
    world.elapsedSeconds = 10;
    kill(world, 'character-0002');

    updatePopulation(world, settings);

    const eid = world.entityIds.get('character-0004');
    expect(eid).toBeDefined();
    expect(Lifecycle.ageSeconds[eid!]).toBe(0);
    expect(Lifecycle.state[eid!]).not.toBe(DEAD);
    expect(getTile(world.map, Math.floor(Position.x[eid!]), Math.floor(Position.y[eid!]))).toBe('grass');
    expect(livingCount(world)).toBe(3);
    expect(world.population.lastArrivalAt).toBe(10);
    expect(world.log.at(-1)).toMatchObject({
      type: 'character.arrived',
      participants: ['character-0004'],
      payload: { reason: 'population_floor', living: 2, floor: 3 },
    });
  });

  it('waits between arrivals, so an emptied world refills over time', () => {
    const world = worldOf(3);
    for (const id of world.entityIds.keys()) kill(world, id);

    updatePopulation(world, settings);
    world.elapsedSeconds = 59;
    updatePopulation(world, settings);
    expect(livingCount(world)).toBe(1);

    world.elapsedSeconds = 60;
    updatePopulation(world, settings);
    expect(livingCount(world)).toBe(2);
    expect([...world.entityIds.keys()].slice(-2)).toEqual(['character-0004', 'character-0005']);
  });

  it('places the same newcomer in the same place for the same world', () => {
    const place = () => {
      const world = worldOf(2, 99);
      updatePopulation(world, settings);
      const eid = world.entityIds.get('character-0003')!;
      return [Position.x[eid], Position.y[eid]];
    };

    expect(place()).toEqual(place());
  });

  it('is off unless the runner is given a floor', () => {
    const world = worldOf(1);
    kill(world, 'character-0001');
    const runner = createSimulationRunner(world, createSimulationClock());

    for (let i = 0; i < 20; i++) tickSimulation(runner);
    expect(world.entityIds.size).toBe(1);

    const on = createSimulationRunner(world, runner.clock, { population: settings });
    tickSimulation(on);
    expect(livingCount(world)).toBe(1);
  });

  it('keeps the last arrival through a save, and gives a version 27 save none', () => {
    const world = worldOf(3);
    world.elapsedSeconds = 42;
    kill(world, 'character-0001');
    updatePopulation(world, settings);

    const clock = createSimulationClock();
    clock.elapsedSeconds = 42;
    const saved = capturePersistedWorld(world, clock, 7);
    const restored = restorePersistedWorld(JSON.parse(JSON.stringify(saved))).world;

    expect(restored.population.lastArrivalAt).toBe(42);
    expect(restored.entityIds.has('character-0004')).toBe(true);

    const { population: _population, ...rest } = saved;
    const upgraded = upgradePersistedWorld({ ...rest, version: 27 } as PersistedWorldV27);
    expect(upgraded.population).toEqual({ lastArrivalAt: null });
  });

  it('reads the floor from the environment, with 0 turning it off', () => {
    expect(readPopulationSettings({})).toEqual({ floor: 20, arrivalSeconds: 60 });
    expect(readPopulationSettings({ SIMSAND_POPULATION_FLOOR: '0' })).toBeNull();
    expect(readPopulationSettings({ SIMSAND_POPULATION_FLOOR: '5', SIMSAND_ARRIVAL_SECONDS: '10' })).toEqual({ floor: 5, arrivalSeconds: 10 });
    expect(() => readPopulationSettings({ SIMSAND_POPULATION_FLOOR: '2.5' })).toThrow('whole number');
  });

  it('introduces a queued viewer before a random NPC, with a sequential name', () => {
    const world = worldOf(3);
    world.elapsedSeconds = 10;
    kill(world, 'character-0002');
    enqueueViewer(world, 'viewer-1', 'Ada');

    updatePopulation(world, settings);

    const ownedId = world.characterByViewer.get('viewer-1')!;
    expect(ownedId).toBeTruthy();
    expect(Identity.name[world.entityIds.get(ownedId)!]).toBe('Ada');
    expect(world.joinQueue).toEqual([]);
    expect(world.viewerLifeCounts.get('viewer-1')).toBe(1);
    expect(world.log.at(-1)).toMatchObject({
      type: 'character.arrived',
      participants: [ownedId],
      payload: { reason: 'join_queue', living: 2, floor: 3 },
    });
  });

  it('keeps the join queue and life counts through a save', () => {
    const world = worldOf(2);
    enqueueViewer(world, 'viewer-1', 'Ada');
    enqueueViewer(world, 'viewer-2', 'Bea');
    world.viewerLifeCounts.set('viewer-old', 3);

    const clock = createSimulationClock();
    const saved = capturePersistedWorld(world, clock, 7);
    expect(saved.version).toBe(PERSISTED_WORLD_VERSION);
    expect(saved.joinQueue).toEqual([
      { viewerId: 'viewer-1', displayName: 'Ada', lifeIndex: 1, enqueuedAt: 0 },
      { viewerId: 'viewer-2', displayName: 'Bea', lifeIndex: 1, enqueuedAt: 0 },
    ]);
    expect(saved.viewerLifeCounts).toEqual([{ viewerId: 'viewer-old', lifeIndex: 3 }]);

    const restored = restorePersistedWorld(JSON.parse(JSON.stringify(saved))).world;
    expect(restored.joinQueue).toEqual(saved.joinQueue);
    expect(restored.viewerLifeCounts.get('viewer-old')).toBe(3);

    const { joinQueue: _q, viewerLifeCounts: _c, ...rest } = saved;
    const upgraded = upgradePersistedWorld({ ...rest, version: 29 } as PersistedWorldV29);
    expect(upgraded.joinQueue).toEqual([]);
    expect(upgraded.viewerLifeCounts).toEqual([]);
  });
});
