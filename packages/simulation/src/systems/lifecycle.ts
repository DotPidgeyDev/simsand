import { query } from 'bitecs';

import { LIFECYCLE_STATES } from '@simsand/shared';

import type { SimulationWorld } from '../core/world.js';
import { removeCharacter } from '../entities/remove-character.js';
import { tuning } from '../tuning.js';

import { Attributes } from '../components/attributes.js';
import { Condition } from '../components/condition.js';
import { Identity } from '../components/identity.js';
import { Lifecycle } from '../components/lifecycle.js';
import { closeGatheringForCorpse } from '../gatherings/gatherings.js';
import { recordDeath, recordDecay } from '../log/events.js';
import { dropHaul } from '../burial/burial.js';
import { releaseShelter } from '../shelter/shelter.js';

const DEAD = LIFECYCLE_STATES.indexOf('dead');

// Constitution 10 lives ten times as long as constitution 1. The dead stay
// in the world until corpse decay removes them; repopulation adds newcomers
// rather than replacing them. The length comes from tuning, so a test run
// can extend it.
export function lifespanSeconds(constitution: number): number {
  return tuning.lifespanPerConstitutionSeconds * constitution;
}

// Runs before needs and movement, so the tick a character dies is also the
// tick they stop recovering and stop moving. Bodies leave after
// tuning.corpseSeconds; any stacks still on them vanish with them.
export function updateLifecycle(world: SimulationWorld, deltaSeconds: number): void {
  const entities = query(world.ecs, [Lifecycle, Attributes, Condition]);
  const toDecay: string[] = [];

  for (const eid of entities) {
    if (Lifecycle.state[eid] !== DEAD) {
      Lifecycle.ageSeconds[eid] += deltaSeconds;

      if (Lifecycle.ageSeconds[eid] >= lifespanSeconds(Attributes.constitution[eid])) {
        Lifecycle.state[eid] = DEAD;
        Lifecycle.diedAt[eid] = world.elapsedSeconds;
        Condition.resting[eid] = 0;
        Condition.eating[eid] = 0;
        Condition.drinking[eid] = 0;
        Condition.working[eid] = 0;
        releaseShelter(world, Identity.id[eid]);
        dropHaul(world, Identity.id[eid]);
        recordDeath(world, eid, Identity.id[eid], 'old_age', Lifecycle.ageSeconds[eid]);
      }
    }

    if (Lifecycle.state[eid] !== DEAD) continue;

    const diedAt = Lifecycle.diedAt[eid];

    if (diedAt < 0) continue;
    if (world.elapsedSeconds - diedAt < tuning.corpseSeconds) continue;

    toDecay.push(Identity.id[eid]);
  }

  for (const id of toDecay) {
    const eid = world.entityIds.get(id);

    if (eid === undefined) continue;

    recordDecay(world, eid, id, Lifecycle.ageSeconds[eid], Lifecycle.diedAt[eid]);
    closeGatheringForCorpse(world, id);
    removeCharacter(world, id);
  }
}
