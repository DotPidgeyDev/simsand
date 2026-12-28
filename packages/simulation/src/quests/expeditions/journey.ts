import {
  EXPEDITIONS,
  EXPEDITION_DIFFICULTY_RULES,
  ITEM_IDS,
  LEGACY_EXPEDITION_TALES,
  copyExpeditionPlan,
  expeditionRewards,
} from '@simsand/shared';
import type {
  CommandIssuer,
  ExpeditionAssignment,
  ExpeditionOutcome,
  ExpeditionPlan,
  ExpeditionTale,
  ItemId,
  LifecycleLogEvent,
  QuestRecord,
} from '@simsand/shared';

import { followHauler } from '../../burial/burial.js';
import { Position } from '../../components/position.js';
import { Profession } from '../../components/profession.js';
import { createRandom } from '../../core/random.js';
import type { SimulationWorld } from '../../core/world.js';
import { clearInventory, grantItem, inventoryFor, spendItem } from '../../economy/inventory.js';
import { isSkilled } from '../../economy/skill.js';
import { applyEffect } from '../../effects/effects.js';
import { recordLifecycleEvent } from '../../log/events.js';
import { releaseShelter } from '../../shelter/shelter.js';
import { endQuest, hashOf, tileOf } from '../quest-common.js';
import { chooseExpedition, rememberExpedition } from './choice.js';

// Expeditions. The character leaves the village, hidden, for a stretch drawn
// from the world seed, and comes back better or worse off.
export const EXPEDITION_MIN_SECONDS = 300;
export const EXPEDITION_MAX_SECONDS = 600;
// Never more than this many away at once, and never more than this share of
// the living (at least one), so the village is not emptied.
export const EXPEDITION_MAX_AWAY = 3;
export const EXPEDITION_AWAY_SHARE = 0.15;
// How long the blessing, the burden and the shunning last after a return.
export const EXPEDITION_EFFECT_SECONDS = 300;
// Renown lost on a failed expedition. It does not fall below zero.
export const EXPEDITION_RENOWN_LOSS = 1;
const EXPEDITION_SALT = 0x1b873593;
// What a returning character brings back: one of each kind of item.
export const EXPEDITION_HAUL = 1;

export function depart(
  world: SimulationWorld,
  eid: number,
  id: string,
  assignedBy?: CommandIssuer,
  custom?: ExpeditionAssignment,
): { quest: QuestRecord; event: LifecycleLogEvent } {
  const random = createRandom(hashOf(world.seed ^ EXPEDITION_SALT, `${id}@${world.tick}`));
  const expeditionId = custom?.id ?? chooseExpedition(world, eid, id, custom?.difficulty);
  const difficulty = custom?.difficulty ?? EXPEDITIONS[expeditionId].difficulty;
  const rules = EXPEDITION_DIFFICULTY_RULES[difficulty];
  const span = rules.minSeconds + random() * (rules.maxSeconds - rules.minSeconds);
  const expiresAt = world.elapsedSeconds + (custom?.durationSeconds ?? Math.round(span));
  const plan: ExpeditionPlan = {
    id: expeditionId,
    difficulty,
    successChance: custom?.successChance ?? rules.successChance,
    ...(custom?.successChance === undefined ? {} : { fixedSuccessChance: true }),
    rewards: custom?.rewards
      ? custom.rewards.map(({ item, quantity }) => ({ item, quantity }))
      : expeditionRewards(expeditionId, difficulty),
    renown: custom?.renown ?? rules.renown,
    failureLoss: custom?.failureLoss ?? rules.failureLoss,
  };
  const tile = tileOf(world, eid);
  const event = recordLifecycleEvent(world, 'quest.started', id, { x: Position.x[eid], y: Position.y[eid] }, (eventId) => ({
    questId: eventId,
    kind: 'expedition',
    destination: { ...tile },
    expiresAt,
    expedition: { id: expeditionId, difficulty },
    expeditionPlan: copyExpeditionPlan(plan),
    ...(assignedBy ? { assignedBy: { ...assignedBy } } : {}),
  }));
  const quest: QuestRecord = {
    questId: event.eventId,
    characterId: id,
    kind: 'expedition',
    x: tile.x,
    y: tile.y,
    startedAt: world.elapsedSeconds,
    expiresAt,
    expedition: plan,
  };

  // They leave behind any bed and any walk they were on. An assigned
  // expedition also leaves a carried body where they depart.
  if (world.hauling.has(id)) {
    followHauler(world, id);
    world.hauling.delete(id);
  }
  releaseShelter(world, id);
  world.shelterLingerUntil.delete(id);
  world.walkTargets.delete(id);
  world.quests.set(id, quest);
  return { quest, event };
}

// The outcome is drawn from the world seed and the quest, so a replay ends the
// same way. Success brings one of each item, a blessing and renown. Failure
// costs everything they carry, a burden, being shunned, and renown.
export function expeditionOutcome(seed: number, questId: string): ExpeditionOutcome {
  return createRandom(hashOf(seed ^ EXPEDITION_SALT, `outcome:${questId}`))() < 0.5 ? 'success' : 'failure';
}

// Which tale the return tells. Chosen from the seed and the quest, on its
// own salt, so the outcome and the story are not locked together.
export function expeditionTale(seed: number, questId: string, outcome: ExpeditionOutcome): ExpeditionTale {
  const tales = LEGACY_EXPEDITION_TALES[outcome];
  const random = createRandom(hashOf(seed ^ EXPEDITION_SALT, `tale:${questId}`));

  return tales[Math.floor(random() * tales.length)]!;
}

// A skilled villager in the expedition's profession has a small advantage.
// Read on return, so the current profession is the one that counts.
export const EXPEDITION_SKILL_BONUS = 0.05;

export function expeditionSuccessChance(eid: number, plan: ExpeditionPlan): number {
  if (plan.fixedSuccessChance) return plan.successChance;

  const skilled = Profession.id[eid] === EXPEDITIONS[plan.id].profession && isSkilled(eid);

  return Math.min(1, plan.successChance + (skilled ? EXPEDITION_SKILL_BONUS : 0));
}

export function plannedExpeditionOutcome(seed: number, questId: string, successChance: number): ExpeditionOutcome {
  return createRandom(hashOf(seed ^ EXPEDITION_SALT, `outcome:${questId}`))() < successChance ? 'success' : 'failure';
}

export function returnFromExpedition(world: SimulationWorld, eid: number, quest: QuestRecord): void {
  const id = quest.characterId;
  const plan = quest.expedition;
  const successChance = plan ? expeditionSuccessChance(eid, plan) : 0.5;
  const outcome = plan
    ? plannedExpeditionOutcome(world.seed, quest.questId, successChance)
    : expeditionOutcome(world.seed, quest.questId);
  const tale = plan ? EXPEDITIONS[plan.id][outcome] : expeditionTale(world.seed, quest.questId, outcome);
  const rewards = plan ? plan.rewards.map((stack) => ({ ...stack })) : ITEM_IDS.map((item) => ({ item, quantity: EXPEDITION_HAUL }));
  let lost: Array<{ item: ItemId; quantity: number }> = [];
  let renown = world.renown.get(id) ?? 0;

  if (outcome === 'success') {
    for (const stack of rewards) grantItem(world, id, stack.item, stack.quantity);

    renown += plan ? plan.renown : 1;
    applyEffect(world, id, 'blessed', EXPEDITION_EFFECT_SECONDS);
  } else {
    const loss = plan ? plan.failureLoss : 1;

    if (loss >= 1) {
      lost = clearInventory(world, id);
    } else {
      for (const stack of inventoryFor(world, id)) {
        const quantity = Math.round(stack.quantity * loss);

        if (quantity > 0 && spendItem(world, id, stack.item, quantity)) {
          lost.push({ item: stack.item, quantity });
        }
      }
    }

    renown = Math.max(0, renown - EXPEDITION_RENOWN_LOSS);
    applyEffect(world, id, 'burdened', EXPEDITION_EFFECT_SECONDS);
    applyEffect(world, id, 'shunned', EXPEDITION_EFFECT_SECONDS);
  }

  if (renown > 0) world.renown.set(id, renown);
  else world.renown.delete(id);

  recordLifecycleEvent(world, 'quest.completed', id, { x: Position.x[eid], y: Position.y[eid] }, () => ({
    questId: quest.questId,
    kind: 'expedition',
    destination: { x: quest.x, y: quest.y },
    outcome,
    tale,
    renown,
    ...(plan
      ? {
          expedition: { id: plan.id, difficulty: plan.difficulty },
          expeditionResult: {
            rewards: outcome === 'success' ? rewards.map((stack) => ({ ...stack })) : [],
            lost,
            successChance,
          },
        }
      : {}),
  }));
  rememberExpedition(world, id, outcome, tale, plan?.difficulty);
  endQuest(world, quest);
}

