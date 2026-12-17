import { describe, expect, it } from 'vitest';

import { ACTION_IDS, LIFECYCLE_STATES } from '@simsand/shared';

import { Action } from '../components/action.js';
import { Lifecycle } from '../components/lifecycle.js';
import { Needs } from '../components/needs.js';
import { Personality } from '../components/personality.js';
import { Position } from '../components/position.js';
import { createSimulationClock } from '../core/clock.js';
import { createWorldMap } from '../core/map.js';
import { createSimulationWorld } from '../core/world.js';
import { createCharacter } from '../entities/create-character.js';
import { executeCommand } from '../commands/execute-command.js';
import type { SimulationCommand } from '@simsand/shared';

const issuer = { source: 'streamer' as const, id: 'local-streamer' };

type DemoRequest = Extract<SimulationCommand, { type: 'character.spawnCorpse' | 'rite.begin' }>;

function command(request: Pick<DemoRequest, 'type' | 'params'>, id = 'cmd-1'): SimulationCommand {
  return { commandId: id, issuer, submittedAt: 0, ...request } as SimulationCommand;
}

describe('demo corpse and rite commands', () => {
  it('spawns a dead body on a random land tile', () => {
    const world = createSimulationWorld(createWorldMap(8, 8, 'dirt'));
    const clock = createSimulationClock();
    const result = executeCommand(
      world,
      clock,
      command({ type: 'character.spawnCorpse', params: {} }),
    );

    expect(result.status).toBe('applied');
    if (result.status !== 'applied') return;
    const corpseId = [...world.entityIds.keys()][0]!;
    const eid = world.entityIds.get(corpseId)!;
    expect(Lifecycle.state[eid]).toBe(LIFECYCLE_STATES.indexOf('dead'));
    expect(Lifecycle.diedAt[eid]).toBe(0);
    expect(world.log.map((event) => event.type)).toEqual(['character.created']);
    expect(result.focus).toEqual({
      x: Position.x[eid],
      y: Position.y[eid],
    });
  });

  it('spawns on a requested tile and rejects rock', () => {
    const world = createSimulationWorld(createWorldMap(8, 8, 'rock'));
    const clock = createSimulationClock();

    expect(executeCommand(
      world,
      clock,
      command({ type: 'character.spawnCorpse', params: { x: 2, y: 2 } }),
    )).toMatchObject({ status: 'rejected', reason: 'tile_unavailable' });
  });

  it('begins a rite by placing a corpse on the host and forcing burn', () => {
    const world = createSimulationWorld(createWorldMap(8, 8, 'dirt'));
    const host = createCharacter(world, {
      id: 'ada',
      x: 2.5,
      y: 2.5,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'wanderer',
    });
    Needs.hunger[host] = 0.5;
    Needs.thirst[host] = 0.5;
    Needs.fatigue[host] = 0.5;
    Personality.empathy[host] = 0.2;
    Action.cooldown.burn[host] = 99;

    const clock = createSimulationClock();
    const result = executeCommand(world, clock, command({ type: 'rite.begin', params: {} }));

    expect(result.status).toBe('applied');
    expect(ACTION_IDS[Action.kind[host]]).toBe('burn');
    expect(Action.cooldown.burn[host]).toBe(0);
    expect(Needs.hunger[host]).toBeLessThanOrEqual(0.1);
    expect(world.gatherings.size).toBe(1);

    const corpseId = Action.target[host];
    expect(corpseId).toMatch(/^character-/);
    expect(Lifecycle.state[world.entityIds.get(corpseId)!]).toBe(LIFECYCLE_STATES.indexOf('dead'));
    expect(Math.floor(Position.x[world.entityIds.get(corpseId)!])).toBe(2);
    expect([...world.gatherings.values()][0]).toMatchObject({
      kind: 'pyre',
      focusId: corpseId,
      hostId: 'ada',
    });
    if (result.status === 'applied') {
      expect(result.focus).toEqual({
        x: Position.x[world.entityIds.get(corpseId)!],
        y: Position.y[world.entityIds.get(corpseId)!],
        characterId: 'ada',
      });
    }
  });

  it('rejects begin rite when nobody is alive', () => {
    const world = createSimulationWorld(createWorldMap(8, 8, 'dirt'));
    const clock = createSimulationClock();

    expect(executeCommand(world, clock, command({ type: 'rite.begin', params: {} }))).toMatchObject({
      status: 'rejected',
      reason: 'character_not_found',
    });
  });
});
