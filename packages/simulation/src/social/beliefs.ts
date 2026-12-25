import type { BeliefRecord, CharacterNeeds } from '@simsand/shared';

import type { SimulationWorld } from '../core/world.js';
import { distressOf } from './presence.js';
import { pairKey } from './relationships.js';

// A bluff is taken as said while the pair still trusts the speaker this far.
export const BLUFF_BELIEF_TRUST = 0.45;

export function beliefKey(listenerId: string, speakerId: string): string {
  return `${listenerId}\t${speakerId}`;
}

export function rememberBelief(
  world: SimulationWorld,
  listenerId: string,
  speakerId: string,
  needs: CharacterNeeds,
  eventId: string,
  tick: number,
  spoken: 'confide' | 'bluff',
): BeliefRecord | undefined {
  if (spoken === 'bluff') {
    const trust = world.relationships.get(pairKey(listenerId, speakerId))?.trust ?? 0.5;
    if (trust < BLUFF_BELIEF_TRUST) return undefined;
  }

  const record: BeliefRecord = {
    listenerId,
    speakerId,
    needs: { ...needs },
    eventId,
    tick,
  };

  world.beliefs.set(beliefKey(listenerId, speakerId), record);
  return record;
}

// What this listener treats as the other person's distress: the live needs,
// or a kept report when that report is worse.
export function careDistress(world: SimulationWorld, listenerId: string, otherId: string): number {
  const live = distressOf(world, otherId);
  const belief = world.beliefs.get(beliefKey(listenerId, otherId));

  if (!belief) return live;

  return Math.max(live, belief.needs.hunger, belief.needs.thirst, belief.needs.fatigue);
}

export function believedHunger(world: SimulationWorld, listenerId: string, speakerId: string): number {
  return world.beliefs.get(beliefKey(listenerId, speakerId))?.needs.hunger ?? 0;
}

export function beliefsFor(world: SimulationWorld, listenerId: string): BeliefRecord[] {
  const result: BeliefRecord[] = [];

  for (const record of world.beliefs.values()) {
    if (record.listenerId === listenerId) result.push({ ...record, needs: { ...record.needs } });
  }

  result.sort((left, right) => left.speakerId.localeCompare(right.speakerId));
  return result;
}

export function dropBeliefsFor(world: SimulationWorld, id: string): void {
  for (const [key, record] of world.beliefs) {
    if (record.listenerId === id || record.speakerId === id) world.beliefs.delete(key);
  }
}
