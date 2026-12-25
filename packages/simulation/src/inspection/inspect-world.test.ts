import { describe, expect, it } from 'vitest';

import { LIFECYCLE_STATES, PERSISTED_WORLD_VERSION } from '@simsand/shared';

import { Needs } from '../components/needs.js';
import { Lifecycle } from '../components/lifecycle.js';
import { createSimulationWorld } from '../core/world.js';
import { createCharacter } from '../entities/create-character.js';
import { grantItem } from '../economy/inventory.js';
import { inspectLogAfter, inspectWorld } from './inspect-world.js';

describe('inspectWorld', () => {
  it('aggregates living health, labour, and stores without counting the dead as distressed', () => {
    const world = createSimulationWorld();
    world.seed = 7;
    world.tick = 40;
    world.elapsedSeconds = 4;

    const ada = createCharacter(world, {
      id: 'ada',
      x: 1,
      y: 1,
      velocityX: 0,
      velocityY: 0,
      color: 1,
      sprite: 'wanderer',
      name: 'Ada',
    });
    const bea = createCharacter(world, {
      id: 'bea',
      x: 2,
      y: 2,
      velocityX: 0,
      velocityY: 0,
      color: 2,
      sprite: 'scout',
      name: 'Bea',
    });

    Needs.hunger[ada] = 0.9;
    Needs.thirst[ada] = 0.1;
    Needs.fatigue[ada] = 0.2;
    Needs.hunger[bea] = 0.95;
    Lifecycle.state[bea] = LIFECYCLE_STATES.indexOf('dead');
    grantItem(world, 'ada', 'food', 2);
    world.relationships.set('ada\tbea', {
      a: 'ada',
      b: 'bea',
      meetings: 1,
      lastEventId: 'log-1',
      lastTick: 3,
      valence: 0.2,
      trust: 0.6,
    });

    const overview = inspectWorld(world);

    expect(overview.saveVersion).toBe(PERSISTED_WORLD_VERSION);
    expect(overview.seed).toBe(7);
    expect(overview.living).toBe(1);
    expect(overview.dead).toBe(1);
    expect(overview.distressed).toBe(1);
    expect(overview.needs.hunger.mean).toBeCloseTo(0.9);
    expect(overview.needs.hunger.critical).toBe(1);
    expect(overview.economy.held.food).toBe(2);
    expect(overview.relationships).toEqual({ pairs: 1, meanValence: 0.2, meanTrust: 0.6 });
    expect(overview.watch[0]).toMatchObject({ id: 'ada', name: 'Ada', worstNeed: 'hunger' });
    expect(overview.roster.map((row) => row.id).sort()).toEqual(['ada', 'bea']);
    expect(overview.roster.find((row) => row.id === 'bea')?.lifecycle).toBe('dead');
  });
});

describe('inspectLogAfter', () => {
  it('returns live events newer than the confirmed sequence', () => {
    const world = createSimulationWorld();
    world.log.push(
      {
        eventId: 'log-1',
        type: 'character.died',
        tick: 1,
        elapsedSeconds: 0.1,
        participants: ['ada'],
        location: { x: 0, y: 0 },
        payload: { cause: 'old_age', ageSeconds: 10 },
      },
      {
        eventId: 'log-2',
        type: 'character.arrived',
        tick: 2,
        elapsedSeconds: 0.2,
        participants: ['bea'],
        location: { x: 1, y: 1 },
        payload: { reason: 'population_floor', living: 1, floor: 20 },
      },
    );

    expect(inspectLogAfter(world, 1).map((event) => event.eventId)).toEqual(['log-2']);
  });
});
