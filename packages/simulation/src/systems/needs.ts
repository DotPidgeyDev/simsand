import { query } from 'bitecs';

import { ACTION_IDS, ATTRIBUTE_MAX, LIFECYCLE_STATES } from '@simsand/shared';
import type { ActionId, DerivedStats } from '@simsand/shared';

import type { SimulationWorld } from '../core/world.js';
import { tuning, tuningDefaults } from '../tuning.js';
import { lifespanSeconds } from './lifecycle.js';
import { isAway } from '../effects/effects.js';
import { Identity } from '../components/identity.js';

import { Action } from '../components/action.js';
import { Attributes } from '../components/attributes.js';
import { Condition } from '../components/condition.js';
import { Lifecycle } from '../components/lifecycle.js';
import { Needs } from '../components/needs.js';

const DEAD = LIFECYCLE_STATES.indexOf('dead');

// Comfort eases the neighbour's worst need, slower than a meal or a rest.
export const COMFORT_RELIEF_PER_SECOND = 0.01;

// Standing, talking, eating and drinking do not tire anyone.
const TIRING: ReadonlySet<number> = new Set(
  (['move', 'work', 'gather', 'craft'] satisfies ActionId[]).map((id) => ACTION_IDS.indexOf(id)),
);

// The per-second rates live in tuning.ts and can be overridden from the
// environment. These names are the defaults. The thresholds stay here because
// they decide when an action starts and stops, not how fast a need moves.
// A need starts to matter above its resume line. A recovery keeps going
// down to the recovered line, so the quiet stretch afterwards lasts.
export const FATIGUE_GAIN_PER_SECOND = tuningDefaults.fatigueGainPerSecond;
export const FATIGUE_RECOVERY_PER_SECOND = tuningDefaults.fatigueRecoveryPerSecond;
export const FATIGUE_REST_AT = 0.8;
export const FATIGUE_RESUME_AT = 0.3;
export const FATIGUE_RECOVERED_AT = 0;

export const HUNGER_GAIN_PER_SECOND = tuningDefaults.hungerGainPerSecond;
export const HUNGER_RECOVERY_PER_SECOND = tuningDefaults.hungerRecoveryPerSecond;
export const HUNGER_EAT_AT = 0.8;
export const HUNGER_RESUME_AT = 0.3;
export const HUNGER_RECOVERED_AT = 0;

export const THIRST_GAIN_PER_SECOND = tuningDefaults.thirstGainPerSecond;
export const THIRST_RECOVERY_PER_SECOND = tuningDefaults.thirstRecoveryPerSecond;
export const THIRST_DRINK_AT = 0.8;
export const THIRST_RESUME_AT = 0.3;
export const THIRST_RECOVERED_AT = 0;

// Constitution 10 tires at a tenth of the rate of constitution 1.
export function fatigueGainPerSecond(constitution: number): number {
  return tuning.fatigueGainPerSecond * (ATTRIBUTE_MAX + 1 - constitution) / ATTRIBUTE_MAX;
}

export function derivedStats(constitution: number): DerivedStats {
  return {
    fatigueGainPerSecond: fatigueGainPerSecond(constitution),
    fatigueRecoveryPerSecond: tuning.fatigueRecoveryPerSecond,
    lifespanSeconds: lifespanSeconds(constitution),
  };
}

function applyNeed(
  value: number,
  active: number,
  gainPerSecond: number,
  recoveryPerSecond: number,
  deltaSeconds: number,
): number {
  if (active === 1) return Math.max(0, value - recoveryPerSecond * deltaSeconds);

  return Math.min(1, value + gainPerSecond * deltaSeconds);
}

// Runs after the action choice. The flags say which need is recovering.
// This system does not start or stop an action.
function comfortedIds(world: SimulationWorld): Set<string> {
  const comforted = new Set<string>();
  const comfort = ACTION_IDS.indexOf('comfort');

  for (const eid of query(world.ecs, [Action, Lifecycle, Identity])) {
    if (Lifecycle.state[eid] === DEAD) continue;
    if (Action.kind[eid] !== comfort || !Action.target[eid]) continue;
    comforted.add(Action.target[eid]);
  }

  return comforted;
}

function relieveWorstNeed(eid: number, deltaSeconds: number): void {
  const hunger = Needs.hunger[eid];
  const thirst = Needs.thirst[eid];
  const fatigue = Needs.fatigue[eid];
  const worst = Math.max(hunger, thirst, fatigue);
  const relief = COMFORT_RELIEF_PER_SECOND * deltaSeconds;

  if (worst <= 0) return;
  if (hunger === worst) Needs.hunger[eid] = Math.max(0, hunger - relief);
  if (thirst === worst) Needs.thirst[eid] = Math.max(0, thirst - relief);
  if (fatigue === worst) Needs.fatigue[eid] = Math.max(0, fatigue - relief);
}

export function updateNeeds(world: SimulationWorld, deltaSeconds: number): void {
  const entities = query(world.ecs, [Needs, Attributes, Lifecycle, Condition, Identity]);
  const comforted = comfortedIds(world);

  for (const eid of entities) {
    if (Lifecycle.state[eid] === DEAD) continue;
    // Away on an expedition: needs hold where they were until the return.
    if (isAway(world, Identity.id[eid])) continue;

    Needs.fatigue[eid] = applyNeed(
      Needs.fatigue[eid],
      Condition.resting[eid],
      TIRING.has(Action.kind[eid]) ? fatigueGainPerSecond(Attributes.constitution[eid]) : 0,
      tuning.fatigueRecoveryPerSecond,
      deltaSeconds,
    );
    const restGain = Condition.resting[eid] === 1 ? tuning.restNeedGainMultiplier : 1;
    Needs.hunger[eid] = applyNeed(
      Needs.hunger[eid],
      Condition.eating[eid],
      tuning.hungerGainPerSecond * restGain,
      tuning.hungerRecoveryPerSecond,
      deltaSeconds,
    );
    Needs.thirst[eid] = applyNeed(
      Needs.thirst[eid],
      Condition.drinking[eid],
      tuning.thirstGainPerSecond * restGain,
      tuning.thirstRecoveryPerSecond,
      deltaSeconds,
    );

    if (comforted.has(Identity.id[eid])) relieveWorstNeed(eid, deltaSeconds);
  }
}
