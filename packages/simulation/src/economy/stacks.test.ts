import { describe, expect, it } from 'vitest';

import { ACTION_IDS } from '@simsand/shared';

import { Action } from '../components/action.js';
import { Needs } from '../components/needs.js';
import { Personality } from '../components/personality.js';
import { Position } from '../components/position.js';
import { Velocity } from '../components/velocity.js';
import { createWorldMap } from '../core/map.js';
import { createSimulationWorld } from '../core/world.js';
import { createCharacter } from '../entities/create-character.js';
import { rememberMeeting } from '../social/relationships.js';
import { updateActions } from '../systems/actions.js';
import { FOOD_PRICE, grantItem } from './inventory.js';
import { knownHolderId, stackRoute } from './stacks.js';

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

describe('stack routes', () => {
  it('walks a buyer to a known holder of food', () => {
    const world = createSimulationWorld(createWorldMap(16, 8, 'grass'));
    const buyer = createCharacter(world, {
      id: 'buyer',
      x: 1.5,
      y: 2.5,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'wanderer',
    });
    createCharacter(world, {
      id: 'seller',
      x: 8.5,
      y: 2.5,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'wanderer',
    });
    quiet(buyer);
    const seller = world.entityIds.get('seller')!;
    quiet(seller);
    Personality.greed[buyer] = 1;
    grantItem(world, 'buyer', 'goods', FOOD_PRICE);
    grantItem(world, 'seller', 'food', 1);
    rememberMeeting(world, 'buyer', 'seller', 'met', 0);

    expect(stackRoute(world, buyer, 'buyer', 'food', { knownOnly: true, livingOnly: true })?.id).toBe('seller');

    updateActions(world, 0.1);

    expect(ACTION_IDS[Action.kind[buyer]]).toBe('move');
    expect(Velocity.x[buyer]).toBeGreaterThan(0);
    expect(world.walkTargets.get('buyer')).toEqual({ x: 2, y: 2 });
  });

  it('does not walk to a stranger holding food', () => {
    const world = createSimulationWorld(createWorldMap(16, 8, 'grass'));
    const buyer = createCharacter(world, {
      id: 'buyer',
      x: 1.5,
      y: 2.5,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'wanderer',
    });
    createCharacter(world, {
      id: 'seller',
      x: 8.5,
      y: 2.5,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'wanderer',
    });
    quiet(buyer);
    quiet(world.entityIds.get('seller')!);
    Personality.greed[buyer] = 1;
    grantItem(world, 'buyer', 'goods', FOOD_PRICE);
    grantItem(world, 'seller', 'food', 1);

    expect(stackRoute(world, buyer, 'buyer', 'food', { knownOnly: true, livingOnly: true })).toBeUndefined();
  });

  it('buys from the known neighbour who holds food, not the lowest id', () => {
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
    const ada = createCharacter(world, {
      id: 'ada',
      x: 3.5,
      y: 2.5,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'wanderer',
    });
    const zed = createCharacter(world, {
      id: 'zed',
      x: 2.5,
      y: 3.5,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'wanderer',
    });
    quiet(buyer);
    quiet(ada);
    quiet(zed);
    Personality.greed[buyer] = 1;
    grantItem(world, 'buyer', 'goods', FOOD_PRICE);
    grantItem(world, 'zed', 'food', 1);
    rememberMeeting(world, 'buyer', 'ada', 'met-ada', 0);
    rememberMeeting(world, 'buyer', 'zed', 'met-zed', 0);

    expect(knownHolderId(world, 'buyer', [{ id: 'ada' }, { id: 'zed' }], 'food')).toBe('zed');

    updateActions(world, 0.1);

    expect(ACTION_IDS[Action.kind[buyer]]).toBe('buy');
    expect(Action.target[buyer]).toBe('zed');
  });

  it('skips a holder the walker already stands beside', () => {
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
    createCharacter(world, {
      id: 'seller',
      x: 2.6,
      y: 2.5,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'wanderer',
    });
    grantItem(world, 'seller', 'food', 1);
    rememberMeeting(world, 'buyer', 'seller', 'met', 0);

    expect(stackRoute(world, buyer, 'buyer', 'food', { knownOnly: true, livingOnly: true })).toBeUndefined();
    expect(Position.x[buyer]).toBe(2.5);
  });
});
