import { removeEntity } from 'bitecs';

import type { SimulationWorld } from '../core/world.js';
import { dropHaul } from '../burial/burial.js';
import { releaseShelter } from '../shelter/shelter.js';
import { dropBeliefsFor } from '../social/beliefs.js';

// remove a char by its stable id. returns false if no char has that id.
export function removeCharacter(
  world: SimulationWorld,
  id: string,
): boolean {
  const eid = world.entityIds.get(id);

  if (eid === undefined) {
    return false;
  }

  releaseShelter(world, id);
  dropHaul(world, id);
  world.otherPractice.delete(id);
  world.shelterLingerUntil.delete(id);
  removeEntity(world.ecs, eid);
  world.entityIds.delete(id);
  world.inventories.delete(id);
  world.quests.delete(id);
  world.questCooldowns.delete(id);
  world.renown.delete(id);
  world.expeditionHistory.delete(id);
  world.usedSites.delete(id);
  world.effects.delete(id);
  world.walkTargets.delete(id);
  dropBeliefsFor(world, id);

  const viewerId = world.viewerByCharacter.get(id);

  if (viewerId !== undefined) {
    world.viewerByCharacter.delete(id);
    world.characterByViewer.delete(viewerId);
  }

  return true;
}
