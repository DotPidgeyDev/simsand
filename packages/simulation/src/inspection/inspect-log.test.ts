import { describe, expect, it } from 'vitest';

import { createWorldMap } from '../core/map.js';
import { createSimulationWorld } from '../core/world.js';
import { createCharacter } from '../entities/create-character.js';
import { recordActionEnding, recordGreeting } from '../log/events.js';
import { inspectLog } from './inspect-log.js';

function worldWithPair() {
  const world = createSimulationWorld(createWorldMap(8, 8, 'grass'));
  const left = createCharacter(world, {
    id: 'left',
    x: 1.5,
    y: 1.5,
    velocityX: 0,
    velocityY: 0,
    color: 0xffffff,
    sprite: 'wanderer',
  });
  const right = createCharacter(world, {
    id: 'right',
    x: 2.5,
    y: 1.5,
    velocityX: 0,
    velocityY: 0,
    color: 0xffffff,
    sprite: 'wanderer',
  });

  return { world, left, right };
}

describe('inspectLog', () => {
  it('pages the live log newest first, by sequence, type and participant', () => {
    const { world, left, right } = worldWithPair();

    recordActionEnding(world, left, 'left', 'eat', 'completed');
    recordGreeting(world, left, 'left', 'right');
    world.tick += 1;
    recordActionEnding(world, right, 'right', 'rest', 'completed');
    world.tick += 1;
    recordActionEnding(world, left, 'left', 'work', 'completed');

    const ids = (page: { eventId: string }[]) => page.map((event) => event.eventId);

    expect(ids(inspectLog(world, { limit: 2 }))).toEqual(['log-4', 'log-3']);
    expect(ids(inspectLog(world, { limit: 2, before: 3 }))).toEqual(['log-2', 'log-1']);
    expect(ids(inspectLog(world, { limit: 10, participant: 'right' }))).toEqual(['log-3', 'log-2']);
    expect(ids(inspectLog(world, { limit: 10, types: ['character.greeted'] }))).toEqual(['log-2']);
    expect(ids(inspectLog(world, {
      limit: 10,
      types: ['action.ended'],
      participant: 'left',
      before: 4,
    }))).toEqual(['log-1']);
  });
});
