import type { CharacterRelationship, RelationshipRecord } from '@simsand/shared';

import type { SimulationWorld } from '../core/world.js';
import { indexRelationship, relationshipsFor as recordsFor } from '../history/records.js';

export const RELATIONSHIP_VALENCE_START = 0;
export const RELATIONSHIP_TRUST_START = 0.5;

// Small, inspectable shifts. Companion walk reads valence. Trust prefers
// keep, confide, and give, and still gates a believed bluff. Valence
// colours speech. A bluff cools the pair.
export const RELATIONSHIP_SHIFTS = {
  greet: { valence: 0.05, trust: 0.02 },
  comfort: { valence: 0.06, trust: 0.03 },
  keep: { valence: 0.04, trust: 0.02 },
  confide: { valence: 0.04, trust: 0.06 },
  bluff: { valence: -0.04, trust: -0.04 },
  give: { valence: 0.05, trust: 0.04 },
  buy: { valence: 0.02, trust: 0.02 },
  bring: { valence: 0.08, trust: 0.05 },
  burn: { valence: 0.03, trust: 0.02 },
} as const;

export type RelationshipShift = keyof typeof RELATIONSHIP_SHIFTS;

export function pairKey(a: string, b: string): string {
  return a < b ? `${a}\t${b}` : `${b}\t${a}`;
}

export function sortedPair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function applyShift(record: RelationshipRecord, shift: RelationshipShift | undefined): void {
  if (!shift) return;

  const delta = RELATIONSHIP_SHIFTS[shift];
  record.valence = clamp(round2(record.valence + delta.valence), -1, 1);
  record.trust = clamp(round2(record.trust + delta.trust), 0, 1);
}

export function rememberMeeting(
  world: SimulationWorld,
  a: string,
  b: string,
  eventId: string,
  tick: number,
  shift?: RelationshipShift,
): RelationshipRecord {
  const [left, right] = sortedPair(a, b);
  const key = pairKey(left, right);
  const existing = world.relationships.get(key);

  if (existing) {
    existing.meetings += 1;
    existing.lastEventId = eventId;
    existing.lastTick = tick;
    applyShift(existing, shift);
    return existing;
  }

  const created: RelationshipRecord = {
    a: left,
    b: right,
    meetings: 1,
    lastEventId: eventId,
    lastTick: tick,
    valence: RELATIONSHIP_VALENCE_START,
    trust: RELATIONSHIP_TRUST_START,
  };

  applyShift(created, shift);
  world.relationships.set(key, created);
  indexRelationship(world, created);
  return created;
}

// Lowest stable ID among neighbours this character has already met.
export function knownNeighborId(
  world: SimulationWorld,
  selfId: string,
  nearby: readonly { id: string }[],
): string | undefined {
  let best: string | undefined;

  for (const neighbor of nearby) {
    const record = world.relationships.get(pairKey(selfId, neighbor.id));

    if (!record || record.meetings < 1) continue;
    if (best === undefined || neighbor.id < best) best = neighbor.id;
  }

  return best;
}

// Most trusted known neighbour. A tie keeps the lowest stable ID. Used by
// keep, confide, and give. Buy and bluff stay on the lowest known ID.
export function trustedNeighborId(
  world: SimulationWorld,
  selfId: string,
  nearby: readonly { id: string }[],
): string | undefined {
  let best: string | undefined;
  let bestTrust = -1;

  for (const neighbor of nearby) {
    const record = world.relationships.get(pairKey(selfId, neighbor.id));

    if (!record || record.meetings < 1) continue;
    if (
      best === undefined
      || record.trust > bestTrust
      || (record.trust === bestTrust && neighbor.id < best)
    ) {
      best = neighbor.id;
      bestTrust = record.trust;
    }
  }

  return best;
}

export function relationshipsFor(world: SimulationWorld, id: string): CharacterRelationship[] {
  const result: CharacterRelationship[] = [];

  for (const record of recordsFor(world, id)) {
    result.push({
      otherId: record.a === id ? record.b : record.a,
      meetings: record.meetings,
      lastEventId: record.lastEventId,
      lastTick: record.lastTick,
      valence: record.valence,
      trust: record.trust,
    });
  }

  result.sort((left, right) => left.otherId.localeCompare(right.otherId));
  return result;
}
