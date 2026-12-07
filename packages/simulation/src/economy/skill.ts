import type { ActionId } from '@simsand/shared';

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
