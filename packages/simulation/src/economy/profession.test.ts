import { describe, expect, it } from 'vitest';

import { ACTION_IDS, PERSISTED_WORLD_VERSION, TERRAIN_TYPES } from '@simsand/shared';
import type { ActionId } from '@simsand/shared';

import { Action } from '../components/action.js';
import { Profession } from '../components/profession.js';
import { createSimulationClock } from '../core/clock.js';
import { createWorldMap } from '../core/map.js';
import { capturePersistedWorld, restorePersistedWorld, upgradePersistedWorld } from '../core/persistence.js';
import { createSimulationWorld } from '../core/world.js';
import { createCharacter } from '../entities/create-character.js';
import { removeCharacter } from '../entities/remove-character.js';
import { inspectCharacter } from '../inspection/inspect-character.js';
import { recordActionEnding } from '../log/events.js';
import { MIN_ACTION_SECONDS, updateActions } from '../systems/actions.js';
import { economyViolations } from './invariants.js';
import { heldQuantity } from './inventory.js';
import { CHANGE_PROFESSION_AT, labourYield } from './skill.js';

function setup() {
  const map = createWorldMap(8, 8, 'grass');
  map.tiles[2 * 8 + 3] = TERRAIN_TYPES.indexOf('camp');
  const world = createSimulationWorld(map, 1);
  const eid = createCharacter(world, {
    id: 'ada',
    x: 3.5,
    y: 2.5,
    velocityX: 1,
    velocityY: 0,
    color: 0xffffff,
    sprite: 'wanderer',
    profession: 'gatherer',
    practice: 10,
  });
  const finish = (action: ActionId, result: 'completed' | 'interrupted' | 'failed' = 'completed') =>
    recordActionEnding(world, eid, 'ada', action, result);

  return { world, eid, finish };
}

describe('changing profession', () => {
  it('switches after repeated completed work at another job and resets practice', () => {
    const { world, eid, finish } = setup();

    for (let i = 0; i < CHANGE_PROFESSION_AT - 1; i++) finish('work');
    finish('work', 'interrupted');
    finish('work', 'failed');
    finish('craft');

    expect(Profession.id[eid]).toBe('gatherer');
    expect(inspectCharacter(world, 'ada')?.otherPractice).toEqual([
      { profession: 'worker', count: CHANGE_PROFESSION_AT - 1 },
    ]);

    const restored = restorePersistedWorld(
      structuredClone(capturePersistedWorld(world, createSimulationClock(), 1)),
    ).world;
    expect(restored.otherPractice.get('ada')).toEqual({ worker: CHANGE_PROFESSION_AT - 1 });

    finish('work');

    expect(Profession.id[eid]).toBe('worker');
    expect(Profession.practice[eid]).toBe(0);
    expect(labourYield(eid, 'work')).toBe(1);
    expect(world.otherPractice.has('ada')).toBe(false);
    expect(heldQuantity(world, 'ada', 'goods')).toBe(CHANGE_PROFESSION_AT);
    expect(world.log.filter((event) => event.type === 'character.professionChanged')).toMatchObject([
      { participants: ['ada'], payload: { from: 'gatherer', to: 'worker' } },
    ]);

    finish('work');
    expect(Profession.practice[eid]).toBe(1);
    expect(economyViolations(world)).toEqual([]);
  });

  it('changes profession when the simulation completes the labour action', () => {
    const { world, eid } = setup();
    world.otherPractice.set('ada', { worker: CHANGE_PROFESSION_AT - 1 });
    Action.kind[eid] = ACTION_IDS.indexOf('work');
    Action.elapsed[eid] = MIN_ACTION_SECONDS;

    updateActions(world, 0.1);

    expect(Profession.id[eid]).toBe('worker');
  });

  it('upgrades a version 41 save with no other practice', () => {
    const { world, finish } = setup();
    finish('work');
    const older = structuredClone(capturePersistedWorld(world, createSimulationClock(), 1)) as unknown as Record<string, unknown>;
    older.version = 41;
    delete older.otherPractice;

    const upgraded = upgradePersistedWorld(older as unknown as Parameters<typeof upgradePersistedWorld>[0]);
    expect(upgraded.version).toBe(PERSISTED_WORLD_VERSION);
    expect(upgraded.otherPractice).toEqual([]);
    expect(upgraded.entities[0]?.profession).toBe('gatherer');
    expect(upgraded.entities[0]?.practice).toBe(10);
  });

  it('forgets other practice when the character is removed', () => {
    const { world, finish } = setup();
    finish('work');
    removeCharacter(world, 'ada');
    expect(world.otherPractice.size).toBe(0);
  });
});
