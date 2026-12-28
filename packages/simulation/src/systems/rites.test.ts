import { describe, expect, it } from 'vitest';

import { ACTION_IDS, LIFECYCLE_STATES } from '@simsand/shared';

import { createCharacter } from '../entities/create-character.js';
import { grantItem } from '../economy/inventory.js';
import { createWorldMap } from '../core/map.js';
import { createSimulationWorld } from '../core/world.js';
import { Action } from '../components/action.js';
import { Lifecycle } from '../components/lifecycle.js';
import { Needs } from '../components/needs.js';
import { Personality } from '../components/personality.js';
import { Position } from '../components/position.js';
import { closeGatheringForCorpse } from '../gatherings/gatherings.js';
import { pairKey, rememberMeeting } from '../social/relationships.js';
import { chronicleEntryFromEvent } from '../storytelling/chronicle.js';
import { tuning, tuningDefaults } from '../tuning.js';
import { MIN_ACTION_SECONDS, RITE_COOLDOWN_SECONDS, updateActions } from './actions.js';
import { updateLifecycle } from './lifecycle.js';
import { updateMovement } from './movement.js';

function quiet(eid: number): void {
  Needs.hunger[eid] = 0.1;
  Needs.thirst[eid] = 0.1;
  Needs.fatigue[eid] = 0.1;
}

function urgentEat(eid: number): void {
  Needs.hunger[eid] = 0.9;
  Needs.thirst[eid] = 0.1;
  Needs.fatigue[eid] = 0.1;
}

describe('corpse rites', () => {
  it('burns an adjacent body alone, records dramatic character.burned, and removes stacks', () => {
    const world = createSimulationWorld(createWorldMap(8, 8, 'dirt'));
    const living = createCharacter(world, {
      id: 'ada',
      x: 2,
      y: 2,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'wanderer',
    });
    const corpse = createCharacter(world, {
      id: 'bod',
      x: 3,
      y: 2,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'scout',
    });

    Lifecycle.state[corpse] = LIFECYCLE_STATES.indexOf('dead');
    Lifecycle.diedAt[corpse] = 0;
    grantItem(world, 'bod', 'goods', 2);
    quiet(living);
    Personality.empathy[living] = 0.9;
    Personality.greed[living] = 0;
    Personality.industriousness[living] = 0;
    Personality.curiosity[living] = 0.5;
    Personality.sociability[living] = 0;
    Action.elapsed[living] = 0;

    updateActions(world, 0.1);
    expect(ACTION_IDS[Action.kind[living]]).toBe('burn');
    expect(Action.target[living]).toBe('bod');
    expect([...world.gatherings.values()]).toMatchObject([
      { kind: 'pyre', focusId: 'bod', hostId: 'ada' },
    ]);

    for (let t = 0; t < MIN_ACTION_SECONDS; t += 0.1) {
      updateActions(world, 0.1);
    }

    expect(world.entityIds.has('bod')).toBe(false);
    expect(world.inventories.has('bod')).toBe(false);
    expect(world.gatherings.size).toBe(0);
    expect(world.log.filter((event) => event.type === 'character.burned')).toMatchObject([
      {
        type: 'character.burned',
        payload: {
          action: 'burn',
          result: 'completed',
          initiator: 'ada',
          attendees: ['ada'],
        },
      },
    ]);
    expect(Action.cooldown.burn[living]).toBe(RITE_COOLDOWN_SECONDS);

    const entry = chronicleEntryFromEvent(world.log[0]!);
    expect(entry).toMatchObject({
      type: 'character.burned',
      tier: 'dramatic',
      summary: 'ada burned bod',
      speakerId: 'ada',
    });
  });

  it('lets a quiet neighbour seek an open pyre and bumps meetings among attendees', () => {
    const world = createSimulationWorld(createWorldMap(16, 8, 'dirt'));
    const host = createCharacter(world, {
      id: 'ada',
      x: 2,
      y: 2,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'wanderer',
    });
    const guest = createCharacter(world, {
      id: 'bea',
      x: 5.5,
      y: 2.5,
      velocityX: 1,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'scout',
    });
    const corpse = createCharacter(world, {
      id: 'bod',
      x: 3.5,
      y: 2.5,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'keeper',
    });

    Lifecycle.state[corpse] = LIFECYCLE_STATES.indexOf('dead');
    quiet(host);
    quiet(guest);
    Personality.empathy[host] = 0.9;
    Personality.greed[host] = 0;
    Personality.industriousness[host] = 0;
    Personality.curiosity[host] = 0.5;
    Personality.sociability[host] = 0;
    Personality.empathy[guest] = 0.1;
    Personality.industriousness[guest] = 0;
    Personality.curiosity[guest] = 0.2;
    Personality.loyalty[guest] = 0;
    Personality.sociability[guest] = 0;
    Action.elapsed[host] = 0;
    Action.elapsed[guest] = 0;
    rememberMeeting(world, 'ada', 'bea', 'met', 0);

    updateActions(world, 0.1);
    expect(ACTION_IDS[Action.kind[host]]).toBe('burn');
    expect(world.gatherings.size).toBe(1);

    // Guest is a short walk away and should arrive before the 5s burn ends.
    for (let i = 0; i < 50 && Math.max(
      Math.abs(Math.floor(Position.x[guest]) - 3),
      Math.abs(Math.floor(Position.y[guest]) - 2),
    ) > 1; i++) {
      updateActions(world, 0.1);
      updateMovement(world, 0.1);
    }

    expect(Math.max(
      Math.abs(Math.floor(Position.x[guest]) - 3),
      Math.abs(Math.floor(Position.y[guest]) - 2),
    )).toBeLessThanOrEqual(1);

    while (Action.elapsed[host] > 0 && ACTION_IDS[Action.kind[host]] === 'burn') {
      updateActions(world, 0.1);
    }

    const burned = world.log.find((event) => event.type === 'character.burned');
    expect(burned?.payload).toMatchObject({
      initiator: 'ada',
      attendees: expect.arrayContaining(['ada', 'bea']),
    });
    expect(world.relationships.get(pairKey('ada', 'bea'))?.meetings).toBeGreaterThanOrEqual(1);

    const entry = chronicleEntryFromEvent(burned!);
    expect(entry?.tier).toBe('dramatic');
    expect(entry?.summary).toContain('attending');
  });

  it('does not send a stranger to an open pyre', () => {
    const world = createSimulationWorld(createWorldMap(16, 8, 'dirt'));
    const host = createCharacter(world, {
      id: 'ada',
      x: 2,
      y: 2,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'wanderer',
    });
    const stranger = createCharacter(world, {
      id: 'bea',
      x: 5.5,
      y: 2.5,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'scout',
    });
    const corpse = createCharacter(world, {
      id: 'bod',
      x: 3.5,
      y: 2.5,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'keeper',
    });

    Lifecycle.state[corpse] = LIFECYCLE_STATES.indexOf('dead');
    quiet(host);
    quiet(stranger);
    Personality.empathy[host] = 0.9;
    Personality.greed[host] = 0;
    Personality.industriousness[host] = 0;
    Personality.curiosity[host] = 0;
    Personality.sociability[host] = 0;
    Personality.empathy[stranger] = 0.1;
    Personality.industriousness[stranger] = 0;
    Personality.curiosity[stranger] = 0;
    Personality.loyalty[stranger] = 0;
    Personality.sociability[stranger] = 0;
    Action.elapsed[host] = 0;
    Action.elapsed[stranger] = 0;

    updateActions(world, 0.1);
    expect(ACTION_IDS[Action.kind[host]]).toBe('burn');
    expect(world.gatherings.size).toBe(1);
    expect(ACTION_IDS[Action.kind[stranger]]).toBe('idle');
  });

  it('does not pull a hungry neighbour to the pyre, and still burns solo', () => {
    const world = createSimulationWorld(createWorldMap(16, 8, 'dirt'));
    const host = createCharacter(world, {
      id: 'ada',
      x: 2,
      y: 2,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'wanderer',
    });
    const busy = createCharacter(world, {
      id: 'bea',
      x: 8,
      y: 2,
      velocityX: 1,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'scout',
    });
    const corpse = createCharacter(world, {
      id: 'bod',
      x: 3,
      y: 2,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'keeper',
    });

    Lifecycle.state[corpse] = LIFECYCLE_STATES.indexOf('dead');
    quiet(host);
    urgentEat(busy);
    Personality.empathy[host] = 0.9;
    Personality.greed[host] = 0;
    Personality.industriousness[host] = 0;
    Personality.curiosity[host] = 0.5;
    Action.elapsed[host] = 0;
    Action.elapsed[busy] = 0;
    const startX = Position.x[busy];

    updateActions(world, 0.1);
    expect(ACTION_IDS[Action.kind[host]]).toBe('burn');

    for (let i = 0; i < 30; i++) {
      updateActions(world, 0.1);
      updateMovement(world, 0.1);
    }

    expect(ACTION_IDS[Action.kind[busy]]).toBe('eat');
    expect(Position.x[busy]).toBeCloseTo(startX, 5);

    for (let t = 0; t < MIN_ACTION_SECONDS; t += 0.1) {
      updateActions(world, 0.1);
    }

    expect(world.log.some((event) => event.type === 'character.burned')).toBe(true);
    expect(world.entityIds.has('bod')).toBe(false);
  });

  it('closes a pyre without a burn fact when the body decays', () => {
    Object.assign(tuning, { ...tuningDefaults, corpseSeconds: 1 });
    const world = createSimulationWorld(createWorldMap(8, 8, 'dirt'));
    const host = createCharacter(world, {
      id: 'ada',
      x: 2,
      y: 2,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'wanderer',
    });
    const corpse = createCharacter(world, {
      id: 'bod',
      x: 3,
      y: 2,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'scout',
    });

    Lifecycle.state[corpse] = LIFECYCLE_STATES.indexOf('dead');
    Lifecycle.diedAt[corpse] = 0;
    world.elapsedSeconds = 0;
    quiet(host);
    Personality.empathy[host] = 0.9;
    Personality.greed[host] = 0;
    Personality.industriousness[host] = 0;
    Action.elapsed[host] = 0;

    updateActions(world, 0.1);
    expect(world.gatherings.size).toBe(1);

    world.elapsedSeconds = 2;
    updateLifecycle(world, 0.1);

    expect(world.entityIds.has('bod')).toBe(false);
    expect(world.gatherings.size).toBe(0);
    expect(world.log.some((event) => event.type === 'character.decayed')).toBe(true);
    expect(world.log.some((event) => event.type === 'character.burned')).toBe(false);

    Object.assign(tuning, tuningDefaults);
    closeGatheringForCorpse(world, 'bod');
  });
});
