import { PROFESSION_IDS } from '@simsand/shared';
import type { ActionId, OtherPracticeRecord, ProfessionId } from '@simsand/shared';

import type { SimulationWorld } from '../core/world.js';
import { Profession } from '../components/profession.js';
import { PROFESSION_LABOUR } from '../systems/actions.js';

// Completed visits at their own job before that job yields twice. In seeded
// 20-character worlds about a fifth of characters reach it in the first half
// hour, out of lives of 6 to 60 hours.
export const SKILLED_AT = 10;
export const SKILLED_YIELD = 2;

// The first job in their profession's order.
export function ownJob(eid: number): ActionId {
  return PROFESSION_LABOUR[Profession.id[eid]][0]!;
}

export function isSkilled(eid: number): boolean {
  return Profession.practice[eid] >= SKILLED_AT;
}

// How many a completed visit at this job yields. Practice counts the visits
// that came before this one.
export function labourYield(eid: number, action: ActionId): number {
  return action === ownJob(eid) && isSkilled(eid) ? SKILLED_YIELD : 1;
}

export function practise(eid: number, action: ActionId): void {
  if (action === ownJob(eid)) Profession.practice[eid] += 1;
}

// Completed visits at one other profession's job that make a character take it up.
export const CHANGE_PROFESSION_AT = 5;

export function otherPracticeRecords(world: SimulationWorld, characterId?: string): OtherPracticeRecord[] {
  const records: OtherPracticeRecord[] = [];
  const ids = characterId === undefined ? [...world.otherPractice.keys()].sort() : [characterId];

  for (const id of ids) {
    const counts = world.otherPractice.get(id);
    if (!counts) continue;
    for (const profession of PROFESSION_IDS) {
      const count = counts[profession] ?? 0;
      if (count > 0) records.push({ characterId: id, profession, count });
    }
  }

  return records;
}

// Counts a completed visit at another job. Reaching the threshold changes the
// profession and starts the new one with no practice.
export function practiseOther(
  world: SimulationWorld,
  eid: number,
  characterId: string,
  action: ActionId,
): { from: ProfessionId; to: ProfessionId } | undefined {
  const from = Profession.id[eid];
  const to = PROFESSION_IDS.find((profession) => PROFESSION_LABOUR[profession][0] === action);

  if (to === undefined || to === from) return undefined;

  const counts = world.otherPractice.get(characterId) ?? {};
  const count = (counts[to] ?? 0) + 1;
  counts[to] = count;
  world.otherPractice.set(characterId, counts);

  if (count < CHANGE_PROFESSION_AT) return undefined;

  Profession.id[eid] = to;
  Profession.practice[eid] = 0;
  world.otherPractice.delete(characterId);
  return { from, to };
}
