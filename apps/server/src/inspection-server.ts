import { readFileSync } from 'node:fs';

import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { SIMULATION_LOG_TYPES, logSequence } from '@simsand/shared';
import type { ChronicleEntry, EntityInspection, LogQuery, SimulationLogEvent, SimulationStatus, WorldSnapshot } from '@simsand/shared';
import { chronicleEntryFromEvent, chronicleFromEvents } from '@simsand/simulation';

import { assessHealth, renderMetrics } from './health.js';
import type { ServerInfo } from './health.js';

const adminLogPage = readFileSync(new URL('./admin-log.html', import.meta.url), 'utf8');

export type { ServerInfo } from './health.js';

export interface InspectionSource {
  getStatus(): Promise<SimulationStatus>;
  inspectEntity(id: string): Promise<EntityInspection | undefined>;
  inspectHistory(id: string): Promise<SimulationLogEvent[] | undefined>;
  // One world-wide page, newest first, over retained and live events.
  inspectLog(query: LogQuery): Promise<SimulationLogEvent[]>;
  getSnapshot(): WorldSnapshot | undefined;
  // The world-wide feed since the server started, oldest first.
  getRecentChronicle(): ChronicleEntry[];
  getServerInfo(): ServerInfo;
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

function unavailable(error: unknown) {
  return {
    error: 'simulation_unavailable',
    message: error instanceof Error ? error.message : String(error),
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

  app.get('/entities', async (_request, reply) => {
    const snapshot = source.getSnapshot();

    if (!snapshot) {
      return reply.code(503).send(unavailable('No world snapshot is available yet'));
    }

    return {
      tick: snapshot.tick,
      count: snapshot.entities.length,
      entities: snapshot.entities.map(({ id, x, y }) => ({ id, x, y })),
    };
  });

  app.get('/chronicle', async () => {
    const entries = source.getRecentChronicle();

    return { count: entries.length, entries };
  });

  // Localhost admin view over GET /events. Same origin, no auth yet.
  app.get('/admin', async (_request, reply) => {
    return reply.type('text/html; charset=utf-8').send(adminLogPage);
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

    const last = events.at(-1);

    return {
      count: events.length,
      next: events.length === query.limit && last ? logSequence(last.eventId) : null,
      events: events.map((event) => ({ ...event, summary: chronicleEntryFromEvent(event)?.summary ?? null })),
    };
  });

  app.get<{ Params: { id: string } }>('/entities/:id/history', async (request, reply) => {
    let events: SimulationLogEvent[] | undefined;

    try {
      events = await source.inspectHistory(request.params.id);
    } catch (error) {
      return reply.code(503).send(unavailable(error));
    }

    if (!events) {
      return reply.code(404).send({ error: 'not_found', message: `No entity with ID ${request.params.id}` });
    }

    return { id: request.params.id, count: events.length, events };
  });

  // Presentation over the same retained+live history. Scoring stays here;
  // the simulation does not store chronicle rows.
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
