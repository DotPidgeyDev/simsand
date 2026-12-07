import { logSequence } from '@simsand/shared';
import type { SimulationLogEvent } from '@simsand/shared';

export function compareLogEvents(left: SimulationLogEvent, right: SimulationLogEvent): number {
  if (left.tick !== right.tick) return left.tick - right.tick;

  return logSequence(left.eventId) - logSequence(right.eventId);
}

// The live list is the newest window. The store keeps what that window
// has already dropped. The same event id is one fact, and the live copy wins.
export function mergeHistory(
  retained: readonly SimulationLogEvent[],
  live: readonly SimulationLogEvent[],
): SimulationLogEvent[] {
  const byId = new Map<string, SimulationLogEvent>();

  for (const event of retained) byId.set(event.eventId, event);
  for (const event of live) byId.set(event.eventId, event);

  return [...byId.values()].sort(compareLogEvents);
}

// One world-wide page, newest first, from the store's page and the live
// log's page for the same query. Each source already returns its newest
// matches, so the newest `limit` of the union are the page.
export function mergeLogPage(
  retained: readonly SimulationLogEvent[],
  live: readonly SimulationLogEvent[],
  limit: number,
): SimulationLogEvent[] {
  return mergeHistory(retained, live).reverse().slice(0, limit);
}
