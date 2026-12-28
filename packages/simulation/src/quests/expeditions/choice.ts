import {
  EXPEDITIONS,
  EXPEDITION_DIFFICULTIES,
  EXPEDITION_HISTORY_LIMIT,
  EXPEDITION_IDS,
  expeditionForTale,
  expeditionOpen,
  expeditionRewards,
  requiredExpedition,
} from '@simsand/shared';
import type {
  ExpeditionDifficulty,
  ExpeditionHistory,
  ExpeditionId,
  ExpeditionOutcome,
  ExpeditionTale,
  InventoryStack,
} from '@simsand/shared';

import { Personality } from '../../components/personality.js';
import { Profession } from '../../components/profession.js';
import { createRandom } from '../../core/random.js';
import type { SimulationWorld } from '../../core/world.js';
import { heldQuantity } from '../../economy/inventory.js';
import { SKILLED_AT } from '../../economy/skill.js';

// Renown at which experience fully outweighs personality.
export const EXPEDITION_MATURE_RENOWN = 4;
const CHOICE_SALT = 0x27d4eb2d;
// A small seeded variation keeps equally suitable expeditions from always
// resolving to the same one.
const CHOICE_VARIATION = 0.08;

export interface ExpeditionWeights {
  experience: number;
  inventory: number;
  profession: number;
  personality: number;
}

// Early expeditions follow personality. As renown grows, renown and history
// lead, then the rewards the inventory lacks, then profession and skill.
export function expeditionWeights(renown: number): ExpeditionWeights {
  const t = Math.min(1, Math.max(0, renown / EXPEDITION_MATURE_RENOWN));
  const early: ExpeditionWeights = { experience: 0.1, inventory: 0.2, profession: 0.05, personality: 0.65 };
  const mature: ExpeditionWeights = { experience: 0.4, inventory: 0.28, profession: 0.22, personality: 0.1 };

  return {
    experience: early.experience + (mature.experience - early.experience) * t,
    inventory: early.inventory + (mature.inventory - early.inventory) * t,
    profession: early.profession + (mature.profession - early.profession) * t,
    personality: early.personality + (mature.personality - early.personality) * t,
  };
}

function choiceRandom(seed: number, text: string): number {
  let hash = (seed ^ CHOICE_SALT) | 0;

  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 0x5bd1e995);
  }

  return createRandom(hash >>> 0)();
}

export function copyExpeditionHistory(history: ExpeditionHistory): ExpeditionHistory {
  return {
    ...history,
    recent: history.recent.map((entry) => ({ ...entry })),
    completed: [...(history.completed ?? [])],
  };
}

export function rememberExpedition(
  world: SimulationWorld,
  characterId: string,
  outcome: ExpeditionOutcome,
  tale: ExpeditionTale,
  difficulty?: ExpeditionDifficulty,
): void {
  const id = expeditionForTale(tale);

  if (id === undefined) return;

  const history = world.expeditionHistory.get(characterId) ?? { characterId, successes: 0, failures: 0, recent: [], completed: [] };

  if (outcome === 'success') {
    history.successes += 1;
    if (id !== undefined && !history.completed.includes(id)) history.completed = [...history.completed, id];
  } else history.failures += 1;

  history.recent = [
    ...history.recent,
    { id, ...(difficulty === undefined ? {} : { difficulty }), outcome, tale },
  ].slice(-EXPEDITION_HISTORY_LIMIT);
  world.expeditionHistory.set(characterId, history);
}

// How much the villager wants these rewards, given what they already carry.
function rewardNeed(world: SimulationWorld, characterId: string, rewards: readonly InventoryStack[]): number {
  let total = 0;
  let need = 0;

  for (const stack of rewards) {
    total += stack.quantity;
    need += stack.quantity / (1 + heldQuantity(world, characterId, stack.item));
  }

  return total > 0 ? need / total : 0;
}

export function expeditionScore(world: SimulationWorld, eid: number, characterId: string, id: ExpeditionId): number {
  const definition = EXPEDITIONS[id];
  const level = EXPEDITION_DIFFICULTIES.indexOf(definition.difficulty);
  const renown = world.renown.get(characterId) ?? 0;
  const history = world.expeditionHistory.get(characterId);

  // Renowned villagers seek harder expeditions. A recent failure makes them
  // a little more cautious.
  let targetLevel = Math.min(2, renown / 2);
  const last = history?.recent.at(-1);

  if (last?.outcome === 'failure') targetLevel = Math.max(0, targetLevel - 0.5);

  const difficultyFit = 1 - Math.abs(level - targetLevel) / 2;
  let novelty = 1;

  history?.recent.forEach((entry, index, recent) => {
    if (entry.id === id) {
      const recency = (index + 1) / recent.length;
      novelty = Math.min(novelty, 1 - recency);
    }
  });

  const experience = 0.6 * difficultyFit + 0.4 * novelty;
  const inventory = rewardNeed(world, characterId, expeditionRewards(id, definition.difficulty));

  const practice = Math.min(1, Math.max(0, (Profession.practice[eid] ?? 0) / SKILLED_AT));
  const profession = Profession.id[eid] === definition.profession
    ? 0.6 + 0.4 * practice
    : 0.3 - 0.1 * level;

  const traits = ((Personality[definition.traits[0]][eid] ?? 0) + (Personality[definition.traits[1]][eid] ?? 0)) / 2;
  const courage = Personality.courage[eid] ?? 0;
  const courageFit = 1 - Math.abs(courage - level / 2);
  const personality = 0.7 * traits + 0.3 * courageFit;

  const weights = expeditionWeights(renown);

  return weights.experience * experience
    + weights.inventory * inventory
    + weights.profession * profession
    + weights.personality * personality;
}

export function chooseExpedition(
  world: SimulationWorld,
  eid: number,
  characterId: string,
  difficulty?: ExpeditionDifficulty,
): ExpeditionId {
  const completed = world.expeditionHistory.get(characterId)?.completed ?? [];
  const required = requiredExpedition(completed);

  // A success leaves this villager one follow-on. Their next departure takes it,
  // unless an operator asked for a different difficulty.
  if (required !== undefined && (difficulty === undefined || EXPEDITIONS[required].difficulty === difficulty)) {
    return required;
  }

  let best: ExpeditionId | undefined;
  let bestScore = -Infinity;

  for (const id of EXPEDITION_IDS) {
    if (difficulty !== undefined && EXPEDITIONS[id].difficulty !== difficulty) continue;
    if (!expeditionOpen(id, completed)) continue;

    const score = expeditionScore(world, eid, characterId, id)
      + CHOICE_VARIATION * choiceRandom(world.seed, `${characterId}@${world.tick}:${id}`);

    if (score > bestScore) {
      best = id;
      bestScore = score;
    }
  }

  return best!;
}
