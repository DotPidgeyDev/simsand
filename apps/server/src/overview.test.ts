import { describe, expect, it } from 'vitest';

import { PERSISTED_WORLD_VERSION } from '@simsand/shared';
import type { PersistedWorld } from '@simsand/shared';
import { generateCharacterProfile, professionFor, spriteIdFor, startingAgeSeconds, toWorldMapData, generateWorldMap } from '@simsand/simulation';

import { addEventCounts, emptyEventCounts, fuzzyMatch, fuzzyScore, summarizePersistedWorld } from './overview.js';

function world(): PersistedWorld {
  const profile = generateCharacterProfile(12345, 'character-0001');

  return {
    version: PERSISTED_WORLD_VERSION,
    seed: 12345,
    tick: 10,
    elapsedSeconds: 1,
    fixedDeltaSeconds: 0.1,
    map: toWorldMapData(generateWorldMap(12345)),
    entities: [{
      id: 'character-0001',
      x: 1,
      y: 2,
      velocityX: 0,
      velocityY: 0,
      color: 3,
      sprite: spriteIdFor(12345, 'character-0001'),
      profession: professionFor(12345, 'character-0001'),
      practice: 0,
      resting: false,
      eating: false,
      drinking: false,
      working: false,
      ...profile,
      needs: { hunger: 0.9, thirst: 0.1, fatigue: 0.2 },
      ageSeconds: startingAgeSeconds(12345, 'character-0001', profile.attributes.constitution),
      diedAt: null,
      action: 'move',
      actionSeconds: 0,
      cooldowns: { idle: 0, move: 0, eat: 0, rest: 0, drink: 0, work: 0, greet: 0, comfort: 0, keep: 0, confide: 0, bluff: 0, give: 0, gather: 0, craft: 0, dine: 0, buy: 0, bring: 0, burn: 0, loot: 0, haul: 0, bury: 0 },
      outcome: null,
      actionTarget: '',
      viewerId: null,
    }],
    relationships: [],
    beliefs: [],
    log: [],
    memories: [],
    inventories: [{ holderId: 'character-0001', stacks: [{ item: 'food', quantity: 2 }] }],
    nodes: [],
    returning: [],
    director: { lastActAt: null, targeted: [], hungrySince: [], cursedHoldings: [] },
    quests: [],
    questCooldowns: [],
    renown: [],
    usedSites: [],
    effects: [],
    gatherings: [],
    shelterOccupancy: [],
    hauling: [],
    otherPractice: [],
    expeditionHistory: [],
    population: { lastArrivalAt: null },
    joinQueue: [],
    viewerLifeCounts: [],
  };
}

describe('overview helpers', () => {
  it('summarizes a persisted world and marks matching save versions comparable', () => {
    const summary = summarizePersistedWorld(world(), {
      id: 'save',
      label: 'Last save',
      source: 'save',
      path: null,
      recordedAt: '2026-12-25T00:00:00.000Z',
      saveVersion: PERSISTED_WORLD_VERSION,
      eventCounts: emptyEventCounts(),
    });

    expect(summary.living).toBe(1);
    expect(summary.distressed).toBe(1);
    expect(summary.held.food).toBe(2);
    expect(summary.comparable).toBe(true);
    expect(summary.meanHunger).toBeCloseTo(0.9);
  });

  it('adds unsaved events onto retained counts', () => {
    const counts = addEventCounts(emptyEventCounts(), [{
      eventId: 'log-9',
      type: 'character.died',
      tick: 9,
      elapsedSeconds: 0.9,
      participants: ['character-0001'],
      location: { x: 1, y: 2 },
      payload: { cause: 'old_age', ageSeconds: 10 },
    }]);

    expect(counts['character.died']).toBe(1);
  });

  it('ranks prefix matches above subsequence matches', () => {
    expect(fuzzyMatch('cra', 'Cora Oak', 'character-0001')).toBe(true);
    expect(fuzzyMatch('zzz', 'Cora Oak')).toBe(false);
    expect(fuzzyScore('cora', 'Cora Oak')!).toBeGreaterThan(fuzzyScore('coa', 'Cora Oak')!);
  });
});
