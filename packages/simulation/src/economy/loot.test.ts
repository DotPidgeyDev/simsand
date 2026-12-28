import { describe, expect, it } from 'vitest';

import { ACTION_IDS, LIFECYCLE_STATES } from '@simsand/shared';

import { Action } from '../components/action.js';
import { Lifecycle } from '../components/lifecycle.js';
import { Needs } from '../components/needs.js';
import { Personality } from '../components/personality.js';
import { Velocity } from '../components/velocity.js';
import { createSimulationClock } from '../core/clock.js';
import { createWorldMap } from '../core/map.js';
import { capturePersistedWorld, restorePersistedWorld } from '../core/persistence.js';
import { createSimulationWorld } from '../core/world.js';
import { createCharacter } from '../entities/create-character.js';
import { inspectCharacter } from '../inspection/inspect-character.js';
import { rememberMeeting } from '../social/relationships.js';
import { chronicleEntryFromEvent } from '../storytelling/chronicle.js';
import { MIN_ACTION_SECONDS, updateActions } from '../systems/actions.js';
import { updateLifecycle } from '../systems/lifecycle.js';
import { updateMovement } from '../systems/movement.js';
import { tuning, tuningDefaults } from '../tuning.js';
import { FOOD_PRICE, grantItem, heldQuantity } from './inventory.js';
import { economyViolations } from './invariants.js';
import { lootRoute, stackRoute } from './stacks.js';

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

describe('loot', () => {
  it('walks a greedy character to a corpse that still holds a stack', () => {
    const world = createSimulationWorld(createWorldMap(16, 8, 'grass'));
    const taker = createCharacter(world, {
      id: 'taker',
      x: 1.5,
      y: 2.5,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'wanderer',
    });
    body(world, 'bod', 8.5, 2.5);
    quiet(taker);
    Personality.greed[taker] = 1;
    grantItem(world, 'bod', 'material', 2);

    expect(lootRoute(world, taker, 'taker')?.id).toBe('bod');
    expect(stackRoute(world, taker, 'taker', 'material', { livingOnly: false })?.id).toBe('bod');

    updateActions(world, 0.1);

    expect(ACTION_IDS[Action.kind[taker]]).toBe('move');
    expect(Velocity.x[taker]).toBeGreaterThan(0);
    expect(world.walkTargets.get('taker')).toEqual({ x: 2, y: 2 });
  });

  it('takes one catalog item from an adjacent body and leaves the rest', () => {
    const world = createSimulationWorld(createWorldMap(8, 8, 'grass'));
    const taker = createCharacter(world, {
      id: 'taker',
      x: 2.5,
      y: 2.5,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'wanderer',
    });
    body(world, 'bod', 3.5, 2.5);
    quiet(taker);
    Personality.greed[taker] = 1;
    grantItem(world, 'bod', 'goods', 2);
    grantItem(world, 'bod', 'food', 1);

    updateActions(world, 0.1);
    expect(ACTION_IDS[Action.kind[taker]]).toBe('loot');
    expect(Action.target[taker]).toBe('bod');

    for (let t = 0; t < MIN_ACTION_SECONDS; t += 0.1) {
      updateActions(world, 0.1);
    }

    expect(heldQuantity(world, 'taker', 'goods')).toBe(1);
    expect(heldQuantity(world, 'bod', 'goods')).toBe(1);
    expect(heldQuantity(world, 'bod', 'food')).toBe(1);
    expect(world.relationships.size).toBe(0);
    expect(economyViolations(world)).toEqual([]);
    expect(world.log.filter((event) => event.type === 'item.transferred')).toMatchObject([
      {
        payload: {
          action: 'loot',
          result: 'completed',
          initiator: 'taker',
          item: 'goods',
          quantity: 1,
        },
      },
    ]);
    expect(chronicleEntryFromEvent(world.log.find((event) => event.type === 'item.transferred')!)).toMatchObject({
      summary: 'taker took 1 goods from bod',
    });

    const saved = capturePersistedWorld(world, createSimulationClock(), 0);
    const restored = restorePersistedWorld(structuredClone(saved)).world;
    expect(heldQuantity(restored, 'taker', 'goods')).toBe(1);
    expect(heldQuantity(restored, 'bod', 'goods')).toBe(1);
  });

  it('lets burn take what loot left, and decay take the rest', () => {
    const world = createSimulationWorld(createWorldMap(8, 8, 'grass'));
    const host = createCharacter(world, {
      id: 'ada',
      x: 2.5,
      y: 2.5,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'wanderer',
    });
    body(world, 'bod', 3.5, 2.5);
    quiet(host);
    Personality.empathy[host] = 0.9;
    grantItem(world, 'bod', 'goods', 1);

    updateActions(world, 0.1);
    expect(ACTION_IDS[Action.kind[host]]).toBe('burn');

    for (let t = 0; t < MIN_ACTION_SECONDS; t += 0.1) {
      updateActions(world, 0.1);
    }

    expect(world.entityIds.has('bod')).toBe(false);
    expect(world.inventories.has('bod')).toBe(false);

    const decaying = createSimulationWorld(createWorldMap(8, 8, 'grass'));
    body(decaying, 'bod', 3.5, 2.5);
    grantItem(decaying, 'bod', 'material', 1);
    Object.assign(tuning, { ...tuningDefaults, corpseSeconds: 1 });
    decaying.elapsedSeconds = 1;
    updateLifecycle(decaying, 0.1);
    Object.assign(tuning, tuningDefaults);

    expect(decaying.entityIds.has('bod')).toBe(false);
    expect(decaying.inventories.has('bod')).toBe(false);
  });

  it('does not loot a living holder, and does not buy from a body', () => {
    const world = createSimulationWorld(createWorldMap(8, 8, 'grass'));
    const buyer = createCharacter(world, {
      id: 'buyer',
      x: 2.5,
      y: 2.5,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'wanderer',
    });
    const living = createCharacter(world, {
      id: 'seller',
      x: 3.5,
      y: 2.5,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'scout',
    });
    quiet(buyer);
    quiet(living);
    Personality.greed[buyer] = 1;
    grantItem(world, 'buyer', 'goods', FOOD_PRICE);
    grantItem(world, 'seller', 'food', 1);
    rememberMeeting(world, 'buyer', 'seller', 'met', 0);

    expect(lootRoute(world, buyer, 'buyer')).toBeUndefined();
    updateActions(world, 0.1);
    expect(ACTION_IDS[Action.kind[buyer]]).toBe('buy');

    Lifecycle.state[living] = LIFECYCLE_STATES.indexOf('dead');
    Lifecycle.diedAt[living] = 0;
    Action.elapsed[buyer] = 0;
    Action.kind[buyer] = ACTION_IDS.indexOf('idle');
    updateActions(world, 0.1);

    expect(ACTION_IDS[Action.kind[buyer]]).toBe('loot');
    expect(inspectCharacter(world, 'buyer')?.available.loot).toBe(true);
    expect(inspectCharacter(world, 'buyer')?.available.buy).toBe(false);
  });

  it('does not walk to an empty body', () => {
    const world = createSimulationWorld(createWorldMap(16, 8, 'grass'));
    const taker = createCharacter(world, {
      id: 'taker',
      x: 1.5,
      y: 2.5,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'wanderer',
    });
    body(world, 'bod', 8.5, 2.5);
    quiet(taker);
    Personality.greed[taker] = 1;

    expect(lootRoute(world, taker, 'taker')).toBeUndefined();
    updateActions(world, 0.1);
    updateMovement(world, 0.1);
    expect(ACTION_IDS[Action.kind[taker]]).not.toBe('loot');
  });
});
