import { readFileSync } from 'node:fs';

import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { SIMULATION_LOG_TYPES, logSequence } from '@simsand/shared';
import type {
  ChronicleEntry,
  EntityInspection,
  EntitySnapshot,
  InventoryStack,
  ItemId,
  IterationCheckpoint,
  LogQuery,
  OverviewSample,
  SimulationLogEvent,
  SimulationStatus,
  WorldInspection,
  WorldSnapshot,
} from '@simsand/shared';
import { chronicleEntryFromEvent, chronicleFromEvents } from '@simsand/simulation';

import { assessHealth, renderMetrics } from './health.js';
import type { ServerInfo } from './health.js';
import { addEventCounts, checkpointFromOverview, fuzzyScore } from './overview.js';

const adminLogPage = readFileSync(new URL('./admin-log.html', import.meta.url), 'utf8');
const dashboardPage = readFileSync(new URL('./admin-dashboard.html', import.meta.url), 'utf8');

export type { ServerInfo } from './health.js';

export interface InspectionSource {
  getStatus(): Promise<SimulationStatus>;
  inspectEntity(id: string): Promise<EntityInspection | undefined>;
  // Full retained+live history for one character (oldest first). Used by chronicle.
  inspectHistory(id: string): Promise<SimulationLogEvent[] | undefined>;
  // One world-wide page, newest first, over retained and live events.
  inspectLog(query: LogQuery): Promise<SimulationLogEvent[]>;
  getSnapshot(): WorldSnapshot | undefined;
  // The world-wide feed since the server started, oldest first.
  getRecentChronicle(): ChronicleEntry[];
  getServerInfo(): ServerInfo;
  inspectWorld(): Promise<WorldInspection>;
  inspectLogAfter(after: number): Promise<SimulationLogEvent[]>;
  eventCounts(participant?: string): Record<string, number>;
  maxEventSequence(): number;
  getOverviewHistory(): OverviewSample[];
  getIterations(): IterationCheckpoint[];
  getSaveVersion(): number;
}

export const LOG_PAGE_DEFAULT = 50;
export const LOG_PAGE_MAX = 500;

const logQuerySchema = z.strictObject({
  before: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(LOG_PAGE_MAX).default(LOG_PAGE_DEFAULT),
  // Comma-separated log types.
  type: z.string().optional().transform((raw, context) => {
    if (raw === undefined || raw.trim() === '') return undefined;

    const types = raw.split(',').map((type) => type.trim());

    for (const type of types) {
      if (!(SIMULATION_LOG_TYPES as readonly string[]).includes(type)) {
        context.addIssue({ code: 'custom', message: `Unknown log type: ${type}` });
        return z.NEVER;
      }
    }

    return types as LogQuery['types'];
  }),
  participant: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/).optional(),
});

// History uses the same paging knobs as /events; the participant is the path id.
const historyQuerySchema = logQuerySchema.omit({ participant: true });

const entitiesQuerySchema = z.strictObject({
  // Chebyshev (king-move) radius in tiles from nearX/nearY. Requires near.
  near: z
    .string()
    .regex(/^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/)
    .optional()
    .transform((raw) => {
      if (raw === undefined) return undefined;
      const [x, y] = raw.split(',').map(Number);
      return { x, y };
    }),
  radius: z.coerce.number().min(0).default(1),
  lifecycle: z.enum(['alive', 'dead']).optional(),
  q: z.string().max(64).optional(),
});

function unavailable(error: unknown) {
  return {
    error: 'simulation_unavailable',
    message: error instanceof Error ? error.message : String(error),
  };
}

function entityListRow(entity: EntitySnapshot) {
  return {
    id: entity.id,
    x: entity.x,
    y: entity.y,
    name: entity.name,
    profession: entity.profession,
    action: entity.action,
    lifecycle: entity.lifecycle,
    sprite: entity.sprite,
    resting: entity.resting,
    eating: entity.eating,
    drinking: entity.drinking,
    working: entity.working,
    inventory: entity.inventory,
    destination: entity.destination,
    viewerId: entity.viewerId,
  };
}

function tileDistance(ax: number, ay: number, bx: number, by: number): number {
  return Math.max(Math.abs(Math.floor(ax) - Math.floor(bx)), Math.abs(Math.floor(ay) - Math.floor(by)));
}

function emptyItemCounts(): Record<ItemId, number> {
  return { goods: 0, material: 0, food: 0 };
}

function addStacks(into: Record<ItemId, number>, stacks: readonly InventoryStack[]): void {
  for (const stack of stacks) {
    if (stack.item in into) into[stack.item as ItemId] += stack.quantity;
  }
}

function villageFromSnapshot(snapshot: WorldSnapshot) {
  return {
    tick: snapshot.tick,
    map: snapshot.map,
    entities: snapshot.entities.map((entity) => ({
      id: entity.id,
      name: entity.name,
      x: entity.x,
      y: entity.y,
      color: entity.color,
      sprite: entity.sprite,
      lifecycle: entity.lifecycle,
      action: entity.action,
      resting: entity.resting,
      eating: entity.eating,
      drinking: entity.drinking,
      working: entity.working,
      inventory: entity.inventory,
    })),
    nodes: snapshot.nodes,
    shelters: snapshot.shelters,
  };
}

function snapshotEconomy(snapshot: WorldSnapshot) {
  const held = emptyItemCounts();
  const piled = emptyItemCounts();

  for (const entity of snapshot.entities) addStacks(held, entity.inventory);
  for (const node of snapshot.nodes) {
    if (node.item in piled) piled[node.item as ItemId] += node.quantity;
  }

  return {
    tick: snapshot.tick,
    nodes: snapshot.nodes,
    returning: snapshot.returning,
    held,
    piled,
  };
}

function pagedLogResponse(events: SimulationLogEvent[], limit: number) {
  const last = events.at(-1);

  return {
    count: events.length,
    next: events.length === limit && last ? logSequence(last.eventId) : null,
    events: events.map((event) => ({
      ...event,
      summary: chronicleEntryFromEvent(event)?.summary ?? null,
    })),
  };
}

// Read-only. It must only be bound to a local interface until it has
// authentication.
export function createInspectionServer(source: InspectionSource): FastifyInstance {
  const app = Fastify({ logger: false });

  app.get('/status', async (_request, reply) => {
    const info = source.getServerInfo();

    let simulation: SimulationStatus;

    try {
      simulation = await source.getStatus();
    } catch (error) {
      return reply.code(503).send(unavailable(error));
    }

    return {
      server: {
        uptimeSeconds: Math.round((Date.now() - info.startedAt.getTime()) / 1000),
        browserClients: info.browserClients,
        lastSave: info.lastSave ?? null,
        lastBackup: info.lastBackup ?? null,
        worker: info.worker,
      },
      simulation,
    };
  });

  async function simulationOrError(): Promise<SimulationStatus | Error> {
    try {
      return await source.getStatus();
    } catch (error) {
      return error instanceof Error ? error : new Error(String(error));
    }
  }

  app.get('/health', async (_request, reply) => {
    const report = assessHealth(source.getServerInfo(), await simulationOrError());

    return reply.code(report.status === 'failing' ? 503 : 200).send(report);
  });

  app.get('/metrics', async (_request, reply) => {
    const body = renderMetrics(source.getServerInfo(), await simulationOrError());

    return reply.type('text/plain; version=0.0.4').send(body);
  });

  // Browseable entity list from the cached snapshot. Optional near=x,y&radius
  // filters by Chebyshev tile distance; lifecycle=alive|dead narrows further.
  app.get('/entities', async (request, reply) => {
    const parsed = entitiesQuerySchema.safeParse(request.query);

    if (!parsed.success) {
      return reply.code(400).send({ error: 'invalid_query', message: z.prettifyError(parsed.error) });
    }

    const snapshot = source.getSnapshot();

    if (!snapshot) {
      return reply.code(503).send(unavailable('No world snapshot is available yet'));
    }

    let entities = snapshot.entities;

    if (parsed.data.lifecycle) {
      entities = entities.filter((entity) => entity.lifecycle === parsed.data.lifecycle);
    }

    if (parsed.data.near) {
      const { x, y } = parsed.data.near;
      const radius = parsed.data.radius;
      entities = entities.filter((entity) => tileDistance(entity.x, entity.y, x, y) <= radius);
    }

    if (parsed.data.q) {
      const query = parsed.data.q;
      entities = entities
        .map((entity) => ({ entity, score: fuzzyScore(query, entity.name, entity.id) }))
        .filter((row) => row.score !== null)
        .sort((left, right) => (right.score ?? 0) - (left.score ?? 0) || left.entity.name.localeCompare(right.entity.name))
        .map((row) => row.entity);
    }

    return {
      tick: snapshot.tick,
      count: entities.length,
      entities: entities.map(entityListRow),
    };
  });

  // Piles, returning sites, and held/piled tallies from the cached snapshot.
  app.get('/economy', async (_request, reply) => {
    const snapshot = source.getSnapshot();

    if (!snapshot) {
      return reply.code(503).send(unavailable('No world snapshot is available yet'));
    }

    return snapshotEconomy(snapshot);
  });

  // Cached village snapshot for the dashboard tracking view. Updates with
  // the same 200 ms deltas as the observer client, without a worker round trip.
  app.get('/village', async (_request, reply) => {
    const snapshot = source.getSnapshot();

    if (!snapshot) {
      return reply.code(503).send(unavailable('No world snapshot is available yet'));
    }

    return villageFromSnapshot(snapshot);
  });

  app.get('/chronicle', async () => {
    const entries = source.getRecentChronicle();

    return { count: entries.length, entries };
  });

  app.get('/', async (_request, reply) => {
    return reply.redirect('/dashboard');
  });

  // Localhost inspection dashboard. Same origin, no auth yet.
  app.get('/dashboard', async (_request, reply) => {
    return reply.type('text/html; charset=utf-8').send(dashboardPage);
  });

  // Localhost admin view over GET /events. Same origin, no auth yet.
  app.get('/admin', async (_request, reply) => {
    return reply.type('text/html; charset=utf-8').send(adminLogPage);
  });

  app.get('/overview', async (_request, reply) => {
    const info = source.getServerInfo();
    let simulation: SimulationStatus;
    let world: WorldInspection;

    try {
      simulation = await source.getStatus();
      world = await source.inspectWorld();
    } catch (error) {
      return reply.code(503).send(unavailable(error));
    }

    let unsaved: SimulationLogEvent[] = [];

    try {
      unsaved = await source.inspectLogAfter(source.maxEventSequence());
    } catch (error) {
      return reply.code(503).send(unavailable(error));
    }

    const eventCounts = addEventCounts(source.eventCounts(), unsaved);
    const health = assessHealth(info, simulation);
    const snapshot = source.getSnapshot();

    return {
      saveVersion: source.getSaveVersion(),
      server: {
        uptimeSeconds: Math.round((Date.now() - info.startedAt.getTime()) / 1000),
        browserClients: info.browserClients,
        lastSave: info.lastSave ?? null,
        lastBackup: info.lastBackup ?? null,
        worker: info.worker,
      },
      health,
      simulation,
      world,
      eventCounts,
      snapshotTick: snapshot?.tick ?? null,
      village: snapshot ? villageFromSnapshot(snapshot) : null,
      chronicle: source.getRecentChronicle().slice(-12),
    };
  });

  app.get('/overview/history', async () => {
    const samples = source.getOverviewHistory();
    return { count: samples.length, samples };
  });

  app.get('/iterations', async (_request, reply) => {
    let world: WorldInspection;

    try {
      world = await source.inspectWorld();
    } catch (error) {
      return reply.code(503).send(unavailable(error));
    }

    let unsaved: SimulationLogEvent[] = [];

    try {
      unsaved = await source.inspectLogAfter(source.maxEventSequence());
    } catch (error) {
      return reply.code(503).send(unavailable(error));
    }

    const live = checkpointFromOverview(world, addEventCounts(source.eventCounts(), unsaved));
    const currentSaveVersion = source.getSaveVersion();
    const checkpoints = source.getIterations().map((checkpoint) => ({
      ...checkpoint,
      comparable: checkpoint.saveVersion === currentSaveVersion,
    }));

    return {
      saveVersion: currentSaveVersion,
      live,
      checkpoints,
      comparable: checkpoints.filter((checkpoint) => checkpoint.comparable),
    };
  });

  // The world-wide log, newest first. Pass `next` back as `before` for the
  // following page; it is null on the last one.
  app.get('/events', async (request, reply) => {
    const parsed = logQuerySchema.safeParse(request.query);

    if (!parsed.success) {
      return reply.code(400).send({ error: 'invalid_query', message: z.prettifyError(parsed.error) });
    }

    const { type, ...rest } = parsed.data;
    const query: LogQuery = { ...rest, ...(type ? { types: type } : {}) };
    let events: SimulationLogEvent[];

    try {
      events = await source.inspectLog(query);
    } catch (error) {
      return reply.code(503).send(unavailable(error));
    }

    return pagedLogResponse(events, query.limit);
  });

  // One character's log, newest first, same paging contract as /events.
  // Chronicle stays on the full unpaged history window below.
  app.get<{ Params: { id: string } }>('/entities/:id/history', async (request, reply) => {
    const parsed = historyQuerySchema.safeParse(request.query);

    if (!parsed.success) {
      return reply.code(400).send({ error: 'invalid_query', message: z.prettifyError(parsed.error) });
    }

    let entity: EntityInspection | undefined;

    try {
      entity = await source.inspectEntity(request.params.id);
    } catch (error) {
      return reply.code(503).send(unavailable(error));
    }

    if (!entity) {
      return reply.code(404).send({ error: 'not_found', message: `No entity with ID ${request.params.id}` });
    }

    const { type, ...rest } = parsed.data;
    const query: LogQuery = {
      ...rest,
      participant: request.params.id,
      ...(type ? { types: type } : {}),
    };
    let events: SimulationLogEvent[];

    try {
      events = await source.inspectLog(query);
    } catch (error) {
      return reply.code(503).send(unavailable(error));
    }

    return { id: request.params.id, ...pagedLogResponse(events, query.limit) };
  });

  // Presentation over the full retained+live history (not the paged window).
  // Scoring stays here; the simulation does not store chronicle rows.
  app.get<{ Params: { id: string } }>('/entities/:id/chronicle', async (request, reply) => {
    let events: SimulationLogEvent[] | undefined;

    try {
      events = await source.inspectHistory(request.params.id);
    } catch (error) {
      return reply.code(503).send(unavailable(error));
    }

    if (!events) {
      return reply.code(404).send({ error: 'not_found', message: `No entity with ID ${request.params.id}` });
    }

    const entries = chronicleFromEvents(events);

    return { id: request.params.id, count: entries.length, entries };
  });

  app.get<{ Params: { id: string } }>('/entities/:id/stats', async (request, reply) => {
    let entity: EntityInspection | undefined;

    try {
      entity = await source.inspectEntity(request.params.id);
    } catch (error) {
      return reply.code(503).send(unavailable(error));
    }

    if (!entity) {
      return reply.code(404).send({ error: 'not_found', message: `No entity with ID ${request.params.id}` });
    }

    let unsaved: SimulationLogEvent[] = [];

    try {
      unsaved = await source.inspectLogAfter(source.maxEventSequence());
    } catch (error) {
      return reply.code(503).send(unavailable(error));
    }

    const eventCounts = addEventCounts(source.eventCounts(request.params.id), unsaved, request.params.id);
    const totalEvents = Object.values(eventCounts).reduce((sum, count) => sum + count, 0);

    return {
      id: request.params.id,
      eventCounts,
      totalEvents,
      relationships: entity.relationships.length,
      memories: entity.memories.length,
      beliefs: entity.beliefs.length,
      meanValence: entity.relationships.length === 0
        ? 0
        : entity.relationships.reduce((sum, row) => sum + row.valence, 0) / entity.relationships.length,
      meanTrust: entity.relationships.length === 0
        ? 0
        : entity.relationships.reduce((sum, row) => sum + row.trust, 0) / entity.relationships.length,
    };
  });

  app.get<{ Params: { id: string } }>('/entities/:id', async (request, reply) => {
    let entity: EntityInspection | undefined;

    try {
      entity = await source.inspectEntity(request.params.id);
    } catch (error) {
      return reply.code(503).send(unavailable(error));
    }

    if (!entity) {
      return reply.code(404).send({ error: 'not_found', message: `No entity with ID ${request.params.id}` });
    }

    return entity;
  });

  return app;
}
