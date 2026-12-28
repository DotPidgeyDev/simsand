import { describe, expect, it } from 'vitest';

import { LIFECYCLE_STATES, TERRAIN_TYPES } from '@simsand/shared';

import { generateCharacterProfile, professionFor, startingAgeSeconds } from '../characters/profile.js';
import { actionAvailability, actionBias, actionUtilities, biasedUtilities, emptyCooldowns } from '../systems/actions.js';
import { derivedStats } from '../systems/needs.js';
import { createWorldMap } from '../core/map.js';
import { createSimulationWorld } from '../core/world.js';
import { Lifecycle } from '../components/lifecycle.js';
import { Needs } from '../components/needs.js';
import { createCharacter } from '../entities/create-character.js';
import { inspectCharacter } from './inspect-character.js';

describe('inspectCharacter', () => {
  it('reports full state and the terrain under the character', () => {
    const map = createWorldMap(8, 8);
    map.tiles[3 * 8 + 2] = TERRAIN_TYPES.indexOf('water');
    const world = createSimulationWorld(map);

    createCharacter(world, {
      id: 'swimmer',
      x: 2.5,
      y: 3.9,
      velocityX: 0.25,
      velocityY: -0.5,
      color: 0x123456,
      sprite: 'scout',
    });

    expect(inspectCharacter(world, 'swimmer')).toEqual({
      id: 'swimmer',
      x: 2.5,
      y: expect.closeTo(3.9),
      velocityX: 0.25,
      velocityY: -0.5,
      color: 0x123456,
      sprite: 'scout',
      profession: professionFor(0, 'swimmer'),
      practice: 0,
      skilled: false,
      quest: null,
      expeditionHistory: null,
      renown: 0,
      away: false,
      effects: [],
      ...generateCharacterProfile(0, 'swimmer'),
      resting: false,
      eating: false,
      drinking: false,
      working: false,
      ageSeconds: startingAgeSeconds(0, 'swimmer', generateCharacterProfile(0, 'swimmer').attributes.constitution),
      action: 'move',
      utilities: biasedUtilities(
        actionUtilities({
          ...generateCharacterProfile(0, 'swimmer').needs,
          curiosity: generateCharacterProfile(0, 'swimmer').personality.curiosity,
          industriousness: generateCharacterProfile(0, 'swimmer').personality.industriousness,
          sociability: generateCharacterProfile(0, 'swimmer').personality.sociability,
          empathy: generateCharacterProfile(0, 'swimmer').personality.empathy,
          loyalty: generateCharacterProfile(0, 'swimmer').personality.loyalty,
          honesty: generateCharacterProfile(0, 'swimmer').personality.honesty,
          greed: generateCharacterProfile(0, 'swimmer').personality.greed,
        }),
        actionBias(0, 'swimmer'),
      ),
      cooldowns: emptyCooldowns(),
      available: actionAvailability({
        alive: true,
        ...generateCharacterProfile(0, 'swimmer').needs,
        curiosity: generateCharacterProfile(0, 'swimmer').personality.curiosity,
        industriousness: generateCharacterProfile(0, 'swimmer').personality.industriousness,
        sociability: generateCharacterProfile(0, 'swimmer').personality.sociability,
        onWater: true,
        cooldowns: emptyCooldowns(),
      }),
      outcome: null,
      otherPractice: [],
      actionTarget: null,
      relationships: [],
      beliefs: [],
      memories: [],
      inventory: [],
      node: null,
      derived: derivedStats(generateCharacterProfile(0, 'swimmer').attributes.constitution),
      viewerId: null,
      tile: { x: 2, y: 3, terrain: 'water' },
      details: expect.objectContaining({
        diedAt: null,
        deathCause: null,
        questRestSeconds: 0,
        expeditionSuccessChance: null,
        shelter: null,
        carrying: null,
        usedSites: [],
      }),
    });
  });

  it('reports quest rest, shelter, hauling, and death details', () => {
    const world = createSimulationWorld();
    const eid = createCharacter(world, {
      id: 'ada', x: 1, y: 1, velocityX: 0, velocityY: 0, color: 0xffffff, sprite: 'keeper',
    });
    createCharacter(world, {
      id: 'bram', x: 2, y: 1, velocityX: 0, velocityY: 0, color: 0xffffff, sprite: 'keeper',
    });

    world.elapsedSeconds = 100;
    world.questCooldowns.set('ada', 160);
    world.shelterOccupancy.set(world.map.width * 2 + 3, 'ada');
    world.hauling.set('ada', 'bram');
    world.usedSites.set('ada', new Set([world.map.width + 1]));

    expect(inspectCharacter(world, 'ada')?.details).toMatchObject({
      elapsedSeconds: 100,
      questRestSeconds: 60,
      shelter: { x: 3, y: 2 },
      carrying: 'bram',
      usedSites: [{ x: 1, y: 1 }],
    });
    expect(inspectCharacter(world, 'bram')?.details?.carriedBy).toBe('ada');

    Lifecycle.state[eid] = LIFECYCLE_STATES.indexOf('dead');
    Lifecycle.diedAt[eid] = 90;
    expect(inspectCharacter(world, 'ada')?.details).toMatchObject({ diedAt: 90 });
  });

  it('offers a dead character only idle, even when a need is pressing', () => {
    const world = createSimulationWorld();
    const eid = createCharacter(world, {
      id: 'corpse',
      x: 1,
      y: 1,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'keeper',
    });

    Lifecycle.state[eid] = LIFECYCLE_STATES.indexOf('dead');
    Needs.hunger[eid] = 0.9;
    Needs.thirst[eid] = 0.9;
    Needs.fatigue[eid] = 0.9;

    expect(inspectCharacter(world, 'corpse')?.available).toEqual({
      idle: true,
      move: false,
      eat: false,
      rest: false,
      drink: false,
      work: false,
      greet: false,
      comfort: false,
      keep: false,
      confide: false,
      bluff: false,
      give: false,
      gather: false,
      craft: false,
      dine: false,
      buy: false,
      bring: false,
      burn: false,
      loot: false,
      haul: false,
      bury: false,
    });
  });

  it('reports the last tile for a character on the far edge of the map', () => {
    const world = createSimulationWorld(createWorldMap(8, 8, 'dirt'));

    createCharacter(world, { id: 'edge', x: 8, y: 8, velocityX: 0, velocityY: 0, color: 0, sprite: 'keeper' });

    expect(inspectCharacter(world, 'edge')?.tile).toEqual({ x: 7, y: 7, terrain: 'dirt' });
  });

  it('returns undefined for an unknown character', () => {
    expect(inspectCharacter(createSimulationWorld(), 'nobody')).toBeUndefined();
  });
});
