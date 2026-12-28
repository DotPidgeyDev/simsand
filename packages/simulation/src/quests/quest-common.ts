import type { QuestKind, QuestRecord, SmallQuestKind } from '@simsand/shared';
import { SMALL_QUEST_KINDS } from '@simsand/shared';

import { Position } from '../components/position.js';
import type { SimulationWorld } from '../core/world.js';

// After any journey ends, before the same character sets out again.
export const QUEST_REST_SECONDS = 900;
// After a small errand ends, whichever way, before the next quest of any kind.
export const SMALL_QUEST_REST_SECONDS = 300;

export function hashOf(seed: number, text: string): number {
  let hash = seed | 0;

  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 0x5bd1e995);
  }

  return hash >>> 0;
}

export function tileOf(world: SimulationWorld, eid: number): { x: number; y: number } {
  return {
    x: Math.min(world.map.width - 1, Math.max(0, Math.floor(Position.x[eid]))),
    y: Math.min(world.map.height - 1, Math.max(0, Math.floor(Position.y[eid]))),
  };
}

export function isSmallQuest(kind: QuestKind): kind is SmallQuestKind {
  return (SMALL_QUEST_KINDS as readonly string[]).includes(kind);
}

export function endQuest(world: SimulationWorld, quest: QuestRecord): void {
  world.quests.delete(quest.characterId);
  world.questCooldowns.set(
    quest.characterId,
    world.elapsedSeconds + (isSmallQuest(quest.kind) ? SMALL_QUEST_REST_SECONDS : QUEST_REST_SECONDS),
  );
}

