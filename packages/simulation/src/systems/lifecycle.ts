import { query } from 'bitecs';

import { LIFECYCLE_STATES } from '@simsand/shared';

import type { SimulationWorld } from '../core/world.js';
import { tuning } from '../tuning.js';

import { Attributes } from '../components/attributes.js';
import { Condition } from '../components/condition.js';
import { Identity } from '../components/identity.js';
import { Lifecycle } from '../components/lifecycle.js';
import { recordDeath } from '../log/events.js';

const DEAD = LIFECYCLE_STATES.indexOf('dead');

// Constitution 10 lives ten times as long as constitution 1. The dead stay
// in the world; repopulation adds newcomers rather than replacing them. The
// length comes from tuning, so a test run can extend it.
export function lifespanSeconds(constitution: number): number {
  return tuning.lifespanPerConstitutionSeconds * constitution;
}

// Runs before needs and movement, so the tick a character dies is also the
// tick they stop recovering and stop moving.
export function updateLifecycle(world: SimulationWorld, deltaSeconds: number): void {
  const entities = query(world.ecs, [Lifecycle, Attributes, Condition]);

  for (const eid of entities) {
    if (Lifecycle.state[eid] === DEAD) continue;

    Lifecycle.ageSeconds[eid] += deltaSeconds;

    if (Lifecycle.ageSeconds[eid] < lifespanSeconds(Attributes.constitution[eid])) continue;

    Lifecycle.state[eid] = DEAD;
    Condition.resting[eid] = 0;
    Condition.eating[eid] = 0;
    Condition.drinking[eid] = 0;
    Condition.working[eid] = 0;
    recordDeath(world, eid, Identity.id[eid], 'old_age', Lifecycle.ageSeconds[eid]);
  }
}
