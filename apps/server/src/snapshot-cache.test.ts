import { describe, expect, it } from 'vitest';

import type { EntitySnapshot, WorldSnapshot } from '@simsand/shared';

import { applyDeltaToSnapshot } from './snapshot-cache.js';

const snapshot: WorldSnapshot = {
  tick: 10,
  elapsedSeconds: 1,
  map: { width: 1, height: 1, tiles: [0] },
  entities: [
    { id: 'character-0001', x: 1, y: 2, color: 1, sprite: 'wanderer', name: 'Test', profession: 'worker', action: 'idle', viewerId: null, resting: false, eating: false, drinking: false, working: false, lifecycle: 'alive', inventory: [], destination: null, personality: { aggression: 0.5, sociability: 0.5, greed: 0.5, ambition: 0.5, loyalty: 0.5, curiosity: 0.5, courage: 0.5, honesty: 0.5, industriousness: 0.5, empathy: 0.5 }, ageBand: 'adult' },
    { id: 'character-0002', x: 3, y: 4, color: 2, sprite: 'wanderer', name: 'Other', profession: 'gatherer', action: 'move', viewerId: null, resting: false, eating: false, drinking: false, working: false, lifecycle: 'alive', inventory: [{ item: 'goods', quantity: 2 }], destination: null, personality: { aggression: 0.5, sociability: 0.5, greed: 0.5, ambition: 0.5, loyalty: 0.5, curiosity: 0.5, courage: 0.5, honesty: 0.5, industriousness: 0.5, empathy: 0.5 }, ageBand: 'adult' },
  ],
  nodes: [{ x: 0, y: 0, item: 'material', quantity: 3 }],
  returning: [],
  shelters: [],
};

describe('applyDeltaToSnapshot', () => {
  it('keeps the cached world current for a client that connects later', () => {
    const updated = applyDeltaToSnapshot(snapshot, {
      tick: 12,
      elapsedSeconds: 1.2,
      entities: [
        { id: 'character-0001', x: 8, y: 9, color: 1, sprite: 'wanderer', name: 'Test', profession: 'worker', action: 'idle', viewerId: null, resting: false, eating: false, drinking: false, working: false, lifecycle: 'alive', inventory: [], destination: null, personality: { aggression: 0.5, sociability: 0.5, greed: 0.5, ambition: 0.5, loyalty: 0.5, curiosity: 0.5, courage: 0.5, honesty: 0.5, industriousness: 0.5, empathy: 0.5 }, ageBand: 'adult' },
      ],
      removed: [],
    });

    expect(updated.tick).toBe(12);
    expect(updated.elapsedSeconds).toBe(1.2);
    expect(updated.map).toBe(snapshot.map);
    expect(updated.nodes).toBe(snapshot.nodes);
    expect(updated.entities).toEqual([
      { id: 'character-0001', x: 8, y: 9, color: 1, sprite: 'wanderer', name: 'Test', profession: 'worker', action: 'idle', viewerId: null, resting: false, eating: false, drinking: false, working: false, lifecycle: 'alive', inventory: [], destination: null, personality: { aggression: 0.5, sociability: 0.5, greed: 0.5, ambition: 0.5, loyalty: 0.5, curiosity: 0.5, courage: 0.5, honesty: 0.5, industriousness: 0.5, empathy: 0.5 }, ageBand: 'adult' },
      snapshot.entities[1],
    ]);
  });

  it('adds an entity that was not in the cached snapshot', () => {
    const created: EntitySnapshot = {
      id: 'character-0003',
      x: 5,
      y: 6,
      color: 3,
      sprite: 'wanderer', name: 'Test', profession: 'worker', action: 'idle', viewerId: null, resting: false, eating: false, drinking: false, working: false, lifecycle: 'alive', inventory: [], destination: null,
      personality: { aggression: 0.5, sociability: 0.5, greed: 0.5, ambition: 0.5, loyalty: 0.5, curiosity: 0.5, courage: 0.5, honesty: 0.5, industriousness: 0.5, empathy: 0.5 }, ageBand: 'adult',
    };

    const updated = applyDeltaToSnapshot(snapshot, {
      tick: 11,
      elapsedSeconds: 1.1,
      entities: [created],
      removed: [],
    });

    expect(updated.entities).toEqual([...snapshot.entities, created]);
  });

  it('drops removed entities so later clients do not see them', () => {
    const updated = applyDeltaToSnapshot(snapshot, {
      tick: 11,
      elapsedSeconds: 1.1,
      entities: [],
      removed: ['character-0001'],
    });

    expect(updated.entities).toEqual([snapshot.entities[1]]);
  });

  it('replaces piles when the delta carries a new node list', () => {
    const updated = applyDeltaToSnapshot(snapshot, {
      tick: 11,
      elapsedSeconds: 1.1,
      entities: [],
      removed: [],
      nodes: [{ x: 1, y: 1, item: 'material', quantity: 1 }],
    });

    expect(updated.nodes).toEqual([{ x: 1, y: 1, item: 'material', quantity: 1 }]);
    expect(updated.returning).toBe(snapshot.returning);
  });

  it('replaces waiting sites when the delta carries a returning list', () => {
    const updated = applyDeltaToSnapshot(snapshot, {
      tick: 11,
      elapsedSeconds: 1.1,
      entities: [],
      removed: [],
      returning: [{ x: 2, y: 3 }],
    });

    expect(updated.returning).toEqual([{ x: 2, y: 3 }]);
    expect(updated.nodes).toBe(snapshot.nodes);
  });
});
