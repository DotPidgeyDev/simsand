import { describe, expect, it } from 'vitest';

import { ACTION_IDS, LIFECYCLE_STATES, TERRAIN_TYPES } from '@simsand/shared';

import { Action } from '../components/action.js';
import { Lifecycle } from '../components/lifecycle.js';
import { Needs } from '../components/needs.js';
import { Personality } from '../components/personality.js';
import { Position } from '../components/position.js';
import { createSimulationClock } from '../core/clock.js';
import { createWorldMap } from '../core/map.js';
import { capturePersistedWorld, restorePersistedWorld } from '../core/persistence.js';
import { createSimulationWorld } from '../core/world.js';
import { createCharacter } from '../entities/create-character.js';
import { grantItem, heldQuantity } from '../economy/inventory.js';
import { economyViolations } from '../economy/invariants.js';
import { MIN_ACTION_SECONDS, updateActions } from '../systems/actions.js';
import { updateMovement } from '../systems/movement.js';
import { inspectCharacter } from '../inspection/inspect-character.js';
import { recordBurning } from '../log/events.js';
import { carriedCorpseId, dropHaul, startHaul } from './burial.js';

function quiet(eid: number) {
  Needs.hunger[eid] = 0.2;
  Needs.thirst[eid] = 0.2;
  Needs.fatigue[eid] = 0.2;
  Personality.curiosity[eid] = 0;
  Personality.industriousness[eid] = 0;
  Personality.sociability[eid] = 0;
  Personality.empathy[eid] = 0;
  Personality.loyalty[eid] = 0;
  Personality.honesty[eid] = 0.5;
  Personality.greed[eid] = 0;
}

function body(world: ReturnType<typeof createSimulationWorld>, id: string, x: number, y: number) {
  const eid = createCharacter(world, {
    id,
    x,
    y,
    velocityX: 0,
    velocityY: 0,
    color: 0xffffff,
    sprite: 'keeper',
  });
  Lifecycle.state[eid] = LIFECYCLE_STATES.indexOf('dead');
  Lifecycle.diedAt[eid] = 0;
  return eid;
}

describe('haul and burial', () => {
  it('hauls a body to burial and removes leftover stacks', () => {
    const map = createWorldMap(12, 4, 'grass');
    map.tiles[1 * 12 + 10] = TERRAIN_TYPES.indexOf('burial');
    const world = createSimulationWorld(map);
    const hauler = createCharacter(world, {
      id: 'ada',
      x: 1.5,
      y: 1.5,
      velocityX: 1,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'wanderer',
    });
    body(world, 'bod', 2.5, 1.5);
    quiet(hauler);
    Personality.industriousness[hauler] = 1;
    grantItem(world, 'bod', 'goods', 2);

    updateActions(world, 0.1);
    expect(ACTION_IDS[Action.kind[hauler]]).toBe('haul');

    for (let t = 0; t < MIN_ACTION_SECONDS; t += 0.1) {
      updateActions(world, 0.1);
    }

    expect(carriedCorpseId(world, 'ada')).toBe('bod');
    expect(heldQuantity(world, 'bod', 'goods')).toBe(2);
    expect(world.log.some((event) => event.type === 'character.hauled')).toBe(true);

    for (let i = 0; i < 200 && world.entityIds.has('bod'); i++) {
      updateActions(world, 0.1);
      updateMovement(world, 0.1);
    }

    expect(world.entityIds.has('bod')).toBe(false);
    expect(world.inventories.has('bod')).toBe(false);
    expect(heldQuantity(world, 'ada', 'goods')).toBe(0);
    expect(world.hauling.size).toBe(0);
    expect(world.log.some((event) => event.type === 'character.buried')).toBe(true);
    expect(economyViolations(world)).toEqual([]);
  });

  it('burns in place when empathy beats the haul', () => {
    const map = createWorldMap(8, 4, 'grass');
    map.tiles[1 * 8 + 6] = TERRAIN_TYPES.indexOf('burial');
    const world = createSimulationWorld(map);
    const host = createCharacter(world, {
      id: 'ada',
      x: 2.5,
      y: 1.5,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'wanderer',
    });
    body(world, 'bod', 3.5, 1.5);
    quiet(host);
    Personality.empathy[host] = 0.9;
    Personality.industriousness[host] = 0.2;

    updateActions(world, 0.1);
    expect(ACTION_IDS[Action.kind[host]]).toBe('burn');
  });

  it('does not haul when the map has no burial ground', () => {
    const world = createSimulationWorld(createWorldMap(8, 4, 'grass'));
    const hauler = createCharacter(world, {
      id: 'ada',
      x: 2.5,
      y: 1.5,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'wanderer',
    });
    body(world, 'bod', 3.5, 1.5);
    quiet(hauler);
    Personality.industriousness[hauler] = 1;

    updateActions(world, 0.1);
    expect(ACTION_IDS[Action.kind[hauler]]).not.toBe('haul');
  });

  it('restores a body mid-haul', () => {
    const map = createWorldMap(8, 4, 'grass');
    map.tiles[1 * 8 + 6] = TERRAIN_TYPES.indexOf('burial');
    const world = createSimulationWorld(map);
    const hauler = createCharacter(world, {
      id: 'ada',
      x: 2.5,
      y: 1.5,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'wanderer',
    });
    body(world, 'bod', 3.5, 1.5);
    quiet(hauler);
    Personality.industriousness[hauler] = 1;

    updateActions(world, 0.1);
    for (let t = 0; t < MIN_ACTION_SECONDS; t += 0.1) {
      updateActions(world, 0.1);
    }

    const saved = capturePersistedWorld(world, createSimulationClock(), 0);
    const restored = restorePersistedWorld(structuredClone(saved)).world;
    expect(carriedCorpseId(restored, 'ada')).toBe('bod');
    expect(Position.x[restored.entityIds.get('bod')!]).toBe(Position.x[restored.entityIds.get('ada')!]);
  });

  it('reserves a carried body for burial until the hauler drops it', () => {
    const map = createWorldMap(8, 4, 'grass');
    map.tiles[1 * 8 + 6] = TERRAIN_TYPES.indexOf('burial');
    const world = createSimulationWorld(map);
    const make = (id: string, x: number) => createCharacter(world, {
      id, x, y: 1.5, velocityX: 1, velocityY: 0, color: 0xffffff, sprite: 'wanderer',
    });
    const hauler = make('ada', 2.5);
    const mourner = make('cora', 3.5);
    body(world, 'bod', 2.5, 1.5);
    quiet(hauler);
    quiet(mourner);
    Personality.industriousness[hauler] = 1;
    Personality.empathy[mourner] = 1;

    updateActions(world, 0.1);
    expect(ACTION_IDS[Action.kind[hauler]]).toBe('haul');
    expect(ACTION_IDS[Action.kind[mourner]]).toBe('burn');

    startHaul(world, 'ada', 'bod');
    expect([...world.gatherings.values()]).toEqual([]);

    for (let i = 0; i < 20; i++) {
      updateActions(world, 0.1);
      expect(ACTION_IDS[Action.kind[mourner]]).not.toBe('burn');
    }
    expect(inspectCharacter(world, 'cora')?.available.burn).toBe(false);
    expect(recordBurning(world, mourner, 'cora', 'bod')).toBeUndefined();
    expect(carriedCorpseId(world, 'ada')).toBe('bod');

    dropHaul(world, 'ada');
    Action.elapsed[mourner] = 0;
    updateActions(world, 0.1);
    expect(ACTION_IDS[Action.kind[mourner]]).toBe('burn');
  });

  it('walks toward burial as soon as the haul finishes', () => {
    const map = createWorldMap(8, 4, 'grass');
    map.tiles[1 * 8 + 6] = TERRAIN_TYPES.indexOf('burial');
    const world = createSimulationWorld(map);
    const hauler = createCharacter(world, {
      id: 'ada', x: 2.5, y: 1.5, velocityX: 1, velocityY: 0, color: 0xffffff, sprite: 'wanderer',
    });
    body(world, 'bod', 3.5, 1.5);
    quiet(hauler);
    Personality.industriousness[hauler] = 1;

    for (let i = 0; i < 100 && !world.hauling.has('ada'); i++) updateActions(world, 0.1);

    expect(carriedCorpseId(world, 'ada')).toBe('bod');
    expect(ACTION_IDS[Action.kind[hauler]]).toBe('move');
    updateActions(world, 0.1);
    expect(world.log.some((event) => event.type === 'action.ended'
      && event.payload.action === 'haul' && event.payload.result === 'failed')).toBe(false);
  });

  it('carries a body past work and company, stopping only for needs', () => {
    const map = createWorldMap(16, 4, 'grass');
    map.tiles[1 * 16 + 2] = TERRAIN_TYPES.indexOf('camp');
    map.tiles[1 * 16 + 14] = TERRAIN_TYPES.indexOf('burial');
    const world = createSimulationWorld(map);
    const make = (id: string, x: number, y: number) => createCharacter(world, {
      id, x, y, velocityX: 1, velocityY: 0, color: 0xffffff, sprite: 'wanderer', profession: 'worker',
    });
    const hauler = make('ada', 2.5, 1.5);
    const neighbor = make('cora', 2.5, 2.5);
    body(world, 'bod', 2.5, 1.5);
    quiet(hauler);
    quiet(neighbor);
    Personality.industriousness[hauler] = 1;
    Personality.sociability[hauler] = 1;
    Personality.loyalty[hauler] = 1;
    startHaul(world, 'ada', 'bod');

    Needs.hunger[hauler] = 0.6;
    updateActions(world, 0.1);
    expect(ACTION_IDS[Action.kind[hauler]]).toBe('eat');
    expect(carriedCorpseId(world, 'ada')).toBe('bod');

    Needs.hunger[hauler] = 0.1;
    Action.elapsed[hauler] = 0;
    updateActions(world, 0.1);
    expect(ACTION_IDS[Action.kind[hauler]]).toBe('move');

    for (let i = 0; i < 300 && world.entityIds.has('bod'); i++) {
      Position.x[neighbor] = Position.x[hauler];
      updateMovement(world, 0.1);
      updateActions(world, 0.1);
    }

    expect(world.log.some((event) => event.type === 'character.buried')).toBe(true);
    expect(heldQuantity(world, 'ada', 'goods')).toBe(0);
    expect(economyViolations(world)).toEqual([]);
  });
});
