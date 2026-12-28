import { afterEach, describe, expect, it } from 'vitest';

import type { EntityInspection, SimulationStatus, WorldSnapshot } from '@simsand/shared';
import { actionAvailability, actionUtilities, derivedStats, emptyCooldowns, generateCharacterProfile } from '@simsand/simulation';

import { createInspectionServer } from './inspection-server.js';
import type { InspectionSource } from './inspection-server.js';

const status: SimulationStatus = {
  tick: 120,
  elapsedSeconds: 12,
  paused: false,
  population: 2,
  living: 2,
  director: {
    enabled: true,
    rules: { mercy: true, scarcity: true, kindness: true, hubris: true },
    checkSeconds: 5,
    actSeconds: 60,
    targetSeconds: 300,
    mercyAfterSeconds: 60,
    mercyRadius: 8,
    kindnessWindowSeconds: 300,
    kindnessActs: 3,
    hoardMinItems: 12,
    hoardFactor: 3,
    scarcityBounty: 3,
  },
  ticksRun: 120,
  ticksDropped: 0,
  recentTicks: 120,
  meanTickMs: 0.02,
  maxTickMs: 0.4,
};

const entity: EntityInspection = {
  id: 'character-0001',
  x: 1.5,
  y: 2.5,
  velocityX: 0.1,
  velocityY: -0.2,
  color: 0xff0000,
  sprite: 'wanderer',
  profession: 'worker',
  practice: 0,
  otherPractice: [],
  skilled: false,
  quest: null,
  expeditionHistory: null,
  renown: 0,
  away: false,
  effects: [],
  ...generateCharacterProfile(1, 'character-0001'),
  resting: false, eating: false, drinking: false, working: false,
  ageSeconds: 12,
  action: 'move',
  utilities: actionUtilities({
    ...generateCharacterProfile(1, 'character-0001').needs,
    curiosity: generateCharacterProfile(1, 'character-0001').personality.curiosity,
    industriousness: generateCharacterProfile(1, 'character-0001').personality.industriousness,
    sociability: generateCharacterProfile(1, 'character-0001').personality.sociability,
  }),
  cooldowns: emptyCooldowns(),
  available: actionAvailability({
    alive: true,
    ...generateCharacterProfile(1, 'character-0001').needs,
    cooldowns: emptyCooldowns(),
  }),
  outcome: null,
  actionTarget: null,
  relationships: [],
  beliefs: [],
  memories: [],
  inventory: [],
  node: null,
  derived: derivedStats(generateCharacterProfile(1, 'character-0001').attributes.constitution),
  viewerId: null,
  tile: { x: 1, y: 2, terrain: 'grass' },
  details: {
    elapsedSeconds: 12,
    ageBand: 'youth',
    diedAt: null,
    deathCause: null,
    actionSeconds: 0,
    skilledAt: 10,
    urgentAt: 0.7,
    questRestSeconds: 0,
    expeditionSuccessChance: null,
    walkTarget: null,
    shelter: null,
    shelterLingerSeconds: 0,
    carrying: null,
    carriedBy: null,
    gatherings: [],
    usedSites: [],
    beliefsAbout: [],
    actionBias: emptyCooldowns(),
    expeditionWeights: { experience: 0.1, inventory: 0.2, profession: 0.05, personality: 0.65 },
    requiredExpedition: null,
    director: { targetedAt: null, hungrySince: null, cursedHoldings: null },
  },
};

const snapshot: WorldSnapshot = {
  tick: 118,
  elapsedSeconds: 11.8,
  map: { width: 1, height: 1, tiles: [0] },
  entities: [
    { id: 'character-0001', x: 1.5, y: 2.5, color: 0xff0000, sprite: 'wanderer', name: 'Test', profession: 'worker', action: 'idle', viewerId: null, resting: false, eating: false, drinking: false, working: false, lifecycle: 'alive', inventory: [], destination: null, personality: { aggression: 0.5, sociability: 0.5, greed: 0.5, ambition: 0.5, loyalty: 0.5, curiosity: 0.5, courage: 0.5, honesty: 0.5, industriousness: 0.5, empathy: 0.5 }, ageBand: 'adult' },
    { id: 'character-0002', x: 3, y: 4, color: 0x00ff00, sprite: 'wanderer', name: 'Other', profession: 'gatherer', action: 'eat', viewerId: 'viewer-1', resting: false, eating: false, drinking: false, working: false, lifecycle: 'alive', inventory: [{ item: 'food', quantity: 1 }], destination: null, personality: { aggression: 0.5, sociability: 0.5, greed: 0.5, ambition: 0.5, loyalty: 0.5, curiosity: 0.5, courage: 0.5, honesty: 0.5, industriousness: 0.5, empathy: 0.5 }, ageBand: 'adult' },
  ],
  nodes: [{ x: 0, y: 0, item: 'material', quantity: 2 }],
  returning: [],
  shelters: [],
};

function source(overrides: Partial<InspectionSource> = {}): InspectionSource {
  return {
    getStatus: async () => status,
    inspectEntity: async (id) => (id === entity.id ? entity : undefined),
    inspectHistory: async (id) => (id === entity.id ? [] : undefined),
    inspectLog: async () => [],
    getSnapshot: () => snapshot,
    getRecentChronicle: () => [],
    getServerInfo: () => ({
      startedAt: new Date(Date.now() - 90_000),
      browserClients: 3,
      lastSave: { tick: 100, savedAt: '2026-11-13T07:00:00.000Z' },
      lastBackup: undefined,
      worker: { restarts: 0, lastCrashAt: null, gaveUp: false },
      saveIntervalMs: 30_000,
      backupIntervalMs: null,
    }),
    inspectWorld: async () => ({
      tick: 120,
      elapsedSeconds: 12,
      seed: 1,
      saveVersion: 39,
      living: 2,
      dead: 0,
      away: 0,
      viewerOwned: 1,
      needs: {
        hunger: { mean: 0.2, max: 0.3, critical: 0 },
        thirst: { mean: 0.2, max: 0.3, critical: 0 },
        fatigue: { mean: 0.2, max: 0.3, critical: 0 },
      },
      distressed: 0,
      actions: { idle: 1, move: 1, eat: 0, rest: 0, drink: 0, work: 0, greet: 0, comfort: 0, keep: 0, confide: 0, bluff: 0, give: 0, gather: 0, craft: 0, dine: 0, buy: 0, bring: 0, burn: 0, loot: 0, haul: 0, bury: 0 },
      professions: { worker: 1, gatherer: 1, crafter: 0 },
      relationships: { pairs: 0, meanValence: 0, meanTrust: 0 },
      quests: { active: 0, byKind: { journey: 0, greet: 0, explore: 0, visit: 0, expedition: 0 } },
      gatherings: 0,
      shelterOccupied: 0,
      shelterSites: 1,
      effects: 0,
      joinQueue: 0,
      economy: { held: { goods: 0, material: 0, food: 1 }, piled: { goods: 0, material: 2, food: 0 }, returning: 0 },
      circadian: { phase: 'day', cycleSeconds: 12, bedtime: false },
      watch: [],
      roster: [],
      map: { width: 1, height: 1 },
    }),
    inspectLogAfter: async () => [],
    eventCounts: () => ({ 'character.greeted': 3 }),
    maxEventSequence: () => 0,
    getOverviewHistory: () => [],
    getIterations: () => [],
    getSaveVersion: () => 39,
    ...overrides,
  };
}

describe('inspection server', () => {
  let app: ReturnType<typeof createInspectionServer> | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  it('reports server and simulation status', async () => {
    app = createInspectionServer(source());

    const response = await app.inject({ method: 'GET', url: '/status' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      server: {
        uptimeSeconds: 90,
        browserClients: 3,
        lastSave: { tick: 100, savedAt: '2026-11-13T07:00:00.000Z' },
        lastBackup: null,
        worker: { restarts: 0, lastCrashAt: null, gaveUp: false },
      },
      simulation: status,
    });
  });

  it('reports health with a status code a load balancer can use, and metrics as text', async () => {
    const fresh = () => ({
      startedAt: new Date(Date.now() - 90_000),
      browserClients: 0,
      lastSave: { tick: 100, savedAt: new Date().toISOString() },
      lastBackup: undefined,
      worker: { restarts: 0, lastCrashAt: null, gaveUp: false },
      saveIntervalMs: 30_000,
      backupIntervalMs: null,
    });
    app = createInspectionServer(source({ getServerInfo: fresh }));

    const healthy = await app.inject({ method: 'GET', url: '/health' });
    expect(healthy.statusCode).toBe(200);
    expect(healthy.json()).toMatchObject({ status: 'ok' });

    const metrics = await app.inject({ method: 'GET', url: '/metrics' });
    expect(metrics.headers['content-type']).toContain('text/plain');
    expect(metrics.body).toContain('simsand_tick 120\n');

    await app.close();
    app = createInspectionServer(source({
      getServerInfo: fresh,
      getStatus: async () => { throw new Error('Simulation worker is not running'); },
    }));

    const down = await app.inject({ method: 'GET', url: '/health' });
    expect(down.statusCode).toBe(503);
    expect(down.json()).toMatchObject({ status: 'failing' });
  });

  it('returns 503 when the simulation does not answer', async () => {
    app = createInspectionServer(source({
      getStatus: async () => { throw new Error('Simulation worker is not running'); },
    }));

    const response = await app.inject({ method: 'GET', url: '/status' });

    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({
      error: 'simulation_unavailable',
      message: 'Simulation worker is not running',
    });
  });

  it('lists entities from the latest snapshot with profile and action fields', async () => {
    app = createInspectionServer(source());

    const response = await app.inject({ method: 'GET', url: '/entities' });

    expect(response.json()).toEqual({
      tick: 118,
      count: 2,
      entities: [
        {
          id: 'character-0001',
          x: 1.5,
          y: 2.5,
          name: 'Test',
          profession: 'worker',
          action: 'idle',
          lifecycle: 'alive',
          sprite: 'wanderer',
          resting: false,
          eating: false,
          drinking: false,
          working: false,
          inventory: [],
          destination: null,
          viewerId: null,
        },
        {
          id: 'character-0002',
          x: 3,
          y: 4,
          name: 'Other',
          profession: 'gatherer',
          action: 'eat',
          lifecycle: 'alive',
          sprite: 'wanderer',
          resting: false,
          eating: false,
          drinking: false,
          working: false,
          inventory: [{ item: 'food', quantity: 1 }],
          destination: null,
          viewerId: 'viewer-1',
        },
      ],
    });
  });

  it('filters entities near a tile and by lifecycle', async () => {
    app = createInspectionServer(source({
      getSnapshot: () => ({
        ...snapshot,
        entities: [
          ...snapshot.entities,
          {
            ...snapshot.entities[0]!,
            id: 'character-0003',
            x: 1.2,
            y: 2.1,
            lifecycle: 'dead',
            name: 'Gone',
            action: 'idle',
            viewerId: null,
          },
        ],
      }),
    }));

    const near = await app.inject({ method: 'GET', url: '/entities?near=1,2&radius=0' });
    expect(near.statusCode).toBe(200);
    expect(near.json().entities.map((e: { id: string }) => e.id).sort()).toEqual([
      'character-0001',
      'character-0003',
    ]);

    const living = await app.inject({ method: 'GET', url: '/entities?near=1,2&radius=0&lifecycle=alive' });
    expect(living.json().entities.map((e: { id: string }) => e.id)).toEqual(['character-0001']);
  });

  it('reports piles, returning sites, and held/piled tallies', async () => {
    app = createInspectionServer(source({
      getSnapshot: () => ({
        ...snapshot,
        returning: [{ x: 2, y: 3 }],
      }),
    }));

    const response = await app.inject({ method: 'GET', url: '/economy' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      tick: 118,
      nodes: [{ x: 0, y: 0, item: 'material', quantity: 2 }],
      returning: [{ x: 2, y: 3 }],
      held: { goods: 0, material: 0, food: 1 },
      piled: { goods: 0, material: 2, food: 0 },
    });
  });

  it('returns 503 for the entity list before the first snapshot', async () => {
    app = createInspectionServer(source({ getSnapshot: () => undefined }));

    const response = await app.inject({ method: 'GET', url: '/entities' });

    expect(response.statusCode).toBe(503);
  });

  it('returns the cached village snapshot for tracking', async () => {
    app = createInspectionServer(source());

    const response = await app.inject({ method: 'GET', url: '/village' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      tick: 118,
      map: { width: 1, height: 1 },
      entities: [
        { id: 'character-0001', color: 0xff0000, sprite: 'wanderer' },
        { id: 'character-0002', color: 0x00ff00, sprite: 'wanderer' },
      ],
    });
  });

  it('returns 503 for the village snapshot before the first snapshot', async () => {
    app = createInspectionServer(source({ getSnapshot: () => undefined }));

    const response = await app.inject({ method: 'GET', url: '/village' });

    expect(response.statusCode).toBe(503);
  });

  it('returns the full state of one entity', async () => {
    app = createInspectionServer(source());

    const response = await app.inject({ method: 'GET', url: '/entities/character-0001' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(entity);
  });

  it('pages history for one entity newest first', async () => {
    const events = [
      {
        eventId: 'log-4',
        type: 'action.ended' as const,
        tick: 8,
        elapsedSeconds: 0.8,
        participants: ['character-0001'],
        location: { x: 1.5, y: 2.5 },
        payload: { action: 'work' as const, result: 'completed' as const, initiator: 'character-0001' },
      },
      {
        eventId: 'log-1',
        type: 'character.greeted' as const,
        tick: 4,
        elapsedSeconds: 0.4,
        participants: ['character-0001', 'character-0002'],
        location: { x: 1.5, y: 2.5 },
        payload: { action: 'greet' as const, result: 'completed' as const, initiator: 'character-0001' },
      },
    ];
    app = createInspectionServer(source({
      inspectLog: async (query) => {
        expect(query).toEqual({ limit: 2, participant: 'character-0001' });
        return events;
      },
    }));

    const response = await app.inject({
      method: 'GET',
      url: '/entities/character-0001/history?limit=2',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      id: 'character-0001',
      count: 2,
      next: 1,
      events: [
        { ...events[0], summary: 'character-0001 finished camp work' },
        { ...events[1], summary: 'character-0001 met character-0002' },
      ],
    });
  });

  it('returns 404 for history of an unknown entity', async () => {
    app = createInspectionServer(source());

    const response = await app.inject({ method: 'GET', url: '/entities/nobody/history' });

    expect(response.statusCode).toBe(404);
  });

  it('scores a greeting into the character chronicle', async () => {
    app = createInspectionServer(source({
      inspectHistory: async () => [
        {
          eventId: 'log-1',
          type: 'character.greeted',
          tick: 4,
          elapsedSeconds: 0.4,
          participants: ['character-0001', 'character-0002'],
          location: { x: 1.5, y: 2.5 },
          payload: { action: 'greet', result: 'completed', initiator: 'character-0001' },
        },
        {
          eventId: 'log-2',
          type: 'action.ended',
          tick: 5,
          elapsedSeconds: 0.5,
          participants: ['character-0001'],
          location: { x: 1.5, y: 2.5 },
          payload: { action: 'idle', result: 'completed', initiator: 'character-0001' },
        },
      ],
    }));

    const response = await app.inject({ method: 'GET', url: '/entities/character-0001/chronicle' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      id: 'character-0001',
      count: 1,
      entries: [{
        eventId: 'log-1',
        type: 'character.greeted',
        tick: 4,
        elapsedSeconds: 0.4,
        participants: ['character-0001', 'character-0002'],
        speakerId: 'character-0001',
        location: { x: 1.5, y: 2.5 },
        score: 0.35,
        tier: 'notable',
        summary: 'character-0001 met character-0002',
      }],
    });
  });

  it('lists the recent world-wide chronicle feed', async () => {
    const entries = [{
      eventId: 'log-7',
      type: 'item.traded' as const,
      tick: 9,
      elapsedSeconds: 0.9,
      participants: ['character-0001', 'character-0002'],
      speakerId: 'character-0001',
      location: { x: 4.5, y: 4.5 },
      score: 0.55,
      tier: 'significant' as const,
      summary: 'character-0001 bought 1 food from character-0002 for 2 goods',
    }];
    app = createInspectionServer(source({ getRecentChronicle: () => entries }));

    const response = await app.inject({ method: 'GET', url: '/chronicle' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ count: 1, entries });
  });

  it('pages the world-wide log newest first and returns next for the following page', async () => {
    const events = [
      {
        eventId: 'log-4',
        type: 'action.ended' as const,
        tick: 8,
        elapsedSeconds: 0.8,
        participants: ['character-0001'],
        location: { x: 1.5, y: 2.5 },
        payload: { action: 'work' as const, result: 'completed' as const, initiator: 'character-0001' },
      },
      {
        eventId: 'log-3',
        type: 'character.greeted' as const,
        tick: 6,
        elapsedSeconds: 0.6,
        participants: ['character-0001', 'character-0002'],
        location: { x: 1.5, y: 2.5 },
        payload: { action: 'greet' as const, result: 'completed' as const, initiator: 'character-0001' },
      },
    ];
    app = createInspectionServer(source({
      inspectLog: async (query) => {
        expect(query).toEqual({ limit: 2, types: ['character.greeted', 'action.ended'], participant: 'character-0001' });

        return events;
      },
    }));

    const response = await app.inject({
      method: 'GET',
      url: '/events?limit=2&type=character.greeted,action.ended&participant=character-0001',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      count: 2,
      next: 3,
      events: [
        { ...events[0], summary: 'character-0001 finished camp work' },
        { ...events[1], summary: 'character-0001 met character-0002' },
      ],
    });
  });

  it('rejects an unknown log type on /events', async () => {
    app = createInspectionServer(source());

    const response = await app.inject({ method: 'GET', url: '/events?type=not.a.type' });

    expect(response.statusCode).toBe(400);
    expect(response.json().error).toBe('invalid_query');
  });

  it('serves the admin log browser', async () => {
    app = createInspectionServer(source());

    const response = await app.inject({ method: 'GET', url: '/admin' });

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('text/html');
    expect(response.body).toContain('World log');
    expect(response.body).toContain('/events?');
  });

  it('serves the inspection dashboard and overview', async () => {
    app = createInspectionServer(source());

    const page = await app.inject({ method: 'GET', url: '/dashboard' });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('Simsand inspect');
    expect(page.body).toContain('Fuzzy name search');
    expect(page.body).toContain('id="track"');
    expect(page.body).not.toContain('id="map"');

    const overview = await app.inject({ method: 'GET', url: '/overview' });
    expect(overview.statusCode).toBe(200);
    expect(overview.json()).toMatchObject({
      saveVersion: 39,
      world: { living: 2, seed: 1 },
      eventCounts: { 'character.greeted': 3 },
      village: {
        map: { width: 1, height: 1 },
        entities: [
          { id: 'character-0001', color: 0xff0000, sprite: 'wanderer' },
          { id: 'character-0002', color: 0x00ff00, sprite: 'wanderer' },
        ],
      },
    });
  });

  it('fuzzy-filters the entity list by name', async () => {
    app = createInspectionServer(source());

    const response = await app.inject({ method: 'GET', url: '/entities?q=oth' });

    expect(response.statusCode).toBe(200);
    expect(response.json().entities.map((entity: { name: string }) => entity.name)).toEqual(['Other']);
  });

  it('returns 404 for an unknown entity', async () => {
    app = createInspectionServer(source());

    const response = await app.inject({ method: 'GET', url: '/entities/nobody' });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({ error: 'not_found' });
  });

  it('does not accept writes', async () => {
    app = createInspectionServer(source());

    const response = await app.inject({ method: 'POST', url: '/entities/character-0001' });

    expect(response.statusCode).toBe(404);
  });
});
