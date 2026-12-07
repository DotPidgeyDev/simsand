import { logSequence } from '@simsand/shared';
import type { LogQuery, SimulationLogEvent } from '@simsand/shared';

import type { SimulationWorld } from '../core/world.js';

// The newest live events matching a world-wide query, newest first.
// Unsaved events the live window has dropped are older than everything
// still in it, so they are read after it.
export function inspectLog(world: SimulationWorld, query: LogQuery): SimulationLogEvent[] {
  const before = query.before ?? Number.POSITIVE_INFINITY;
  const types = query.types && query.types.length > 0 ? new Set<string>(query.types) : undefined;
  const page: SimulationLogEvent[] = [];

  for (const list of [world.log, world.pendingLog]) {
    for (let i = list.length - 1; i >= 0 && page.length < query.limit; i--) {
      const event = list[i]!;

      if (logSequence(event.eventId) >= before) continue;
      if (types && !types.has(event.type)) continue;
      if (query.participant !== undefined && !event.participants.includes(query.participant)) continue;

      page.push(structuredClone(event));
    }
  }

  return page;
}
