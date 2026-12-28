import { EXPEDITION_TALES, ITEM_IDS } from './index.js';
import type { ExpeditionOutcome, ExpeditionTale, InventoryStack, PersonalityTrait, ProfessionId } from './index.js';

// Append only. Saved expeditions store these names.
export const EXPEDITION_DIFFICULTIES = ['easy', 'medium', 'hard'] as const;

export type ExpeditionDifficulty = (typeof EXPEDITION_DIFFICULTIES)[number];

export interface ExpeditionDifficultyRules {
  successChance: number;
  renown: number;
  minSeconds: number;
  maxSeconds: number;
  // Share of each carried stack lost on failure.
  failureLoss: number;
}

export const EXPEDITION_DIFFICULTY_RULES: Record<ExpeditionDifficulty, ExpeditionDifficultyRules> = {
  easy: { successChance: 0.8, renown: 1, minSeconds: 300, maxSeconds: 400, failureLoss: 0.25 },
  medium: { successChance: 0.5, renown: 2, minSeconds: 400, maxSeconds: 500, failureLoss: 0.5 },
  hard: { successChance: 0.25, renown: 3, minSeconds: 500, maxSeconds: 600, failureLoss: 1 },
};

type SuccessTale = (typeof EXPEDITION_TALES.success)[number];
type FailureTale = (typeof EXPEDITION_TALES.failure)[number];

export interface ExpeditionDefinition {
  name: string;
  // Follows "left the village on a hard expedition".
  purpose: string;
  difficulty: ExpeditionDifficulty;
  success: SuccessTale;
  failure: FailureTale;
  profession: ProfessionId;
  traits: readonly [PersonalityTrait, PersonalityTrait];
}

// Append only. Chosen when the villager leaves; the outcome picks the tale.
export const EXPEDITIONS = {
  witch_cat: { name: "The witch's black cat", purpose: "to find the witch's black cat", difficulty: 'easy', success: 'witch_cat_found', failure: 'witch_cat_lost', profession: 'gatherer', traits: ['empathy', 'curiosity'] },
  marsh_toll: { name: 'The marsh toll', purpose: 'to bargain down the marsh toll', difficulty: 'easy', success: 'toll_lowered', failure: 'false_map', profession: 'crafter', traits: ['sociability', 'honesty'] },
  millers: { name: 'Helping the millers', purpose: 'to help the millers', difficulty: 'easy', success: 'child_pulled', failure: 'feud_unsettled', profession: 'worker', traits: ['empathy', 'loyalty'] },
  winter_grain: { name: 'Winter grain', purpose: 'to secure the winter grain', difficulty: 'easy', success: 'granary_saved', failure: 'grain_missed', profession: 'gatherer', traits: ['industriousness', 'empathy'] },
  river_crossing: { name: 'The river crossing', purpose: 'to open the river crossing', difficulty: 'easy', success: 'ford_opened', failure: 'ferry_refused', profession: 'worker', traits: ['sociability', 'courage'] },

  abbey_relic: { name: 'The abbey relic', purpose: "to recover the abbey's relic", difficulty: 'medium', success: 'relic_returned', failure: 'relic_outbid', profession: 'crafter', traits: ['loyalty', 'honesty'] },
  old_mine: { name: 'The old mine', purpose: 'to map the old mine', difficulty: 'medium', success: 'mine_mapped', failure: 'mine_collapsed', profession: 'gatherer', traits: ['curiosity', 'industriousness'] },
  south_blight: { name: 'The south fields blight', purpose: 'to lift the blight from the south fields', difficulty: 'medium', success: 'blight_lifted', failure: 'blight_held', profession: 'crafter', traits: ['industriousness', 'empathy'] },
  cart_escort: { name: 'The escort cart', purpose: 'to escort a cart', difficulty: 'medium', success: 'tax_cart_escorted', failure: 'cart_lost', profession: 'worker', traits: ['loyalty', 'greed'] },
  pilgrimage: { name: 'The hill shrine', purpose: 'to guide pilgrims to the hill shrine', difficulty: 'medium', success: 'pilgrims_guided', failure: 'shrine_emptied', profession: 'gatherer', traits: ['empathy', 'sociability'] },

  dragon: { name: 'The dragon hunt', purpose: 'to hunt the dragon', difficulty: 'hard', success: 'dragon_slain', failure: 'dragon_trail_lost', profession: 'worker', traits: ['courage', 'aggression'] },
  drowned_chapel: { name: 'The drowned chapel', purpose: "to recover the lord's signet", difficulty: 'hard', success: 'signet_recovered', failure: 'wrong_chapel', profession: 'crafter', traits: ['curiosity', 'loyalty'] },
  tourney: { name: 'The tourney', purpose: 'to compete in the tourney', difficulty: 'hard', success: 'tourney_won', failure: 'tourney_lost', profession: 'worker', traits: ['aggression', 'ambition'] },
  mountain_pass: { name: 'The mountain pass', purpose: 'to reach the mountain pass', difficulty: 'hard', success: 'pass_opened', failure: 'gate_refused', profession: 'gatherer', traits: ['curiosity', 'courage'] },
  mill_road: { name: 'The mill road', purpose: 'to secure the mill road', difficulty: 'hard', success: 'wolves_driven', failure: 'watch_late', profession: 'crafter', traits: ['courage', 'loyalty'] },
} as const satisfies Record<string, ExpeditionDefinition>;

export type ExpeditionId = keyof typeof EXPEDITIONS;

export const EXPEDITION_IDS = Object.keys(EXPEDITIONS) as ExpeditionId[];

// Explicit rewards, so adding items to the catalog does not change a payout.
export const EXPEDITION_TALE_REWARDS: Record<SuccessTale, readonly InventoryStack[]> = {
  witch_cat_found: [{ item: 'goods', quantity: 1 }, { item: 'material', quantity: 1 }],
  toll_lowered: [{ item: 'goods', quantity: 2 }],
  child_pulled: [{ item: 'food', quantity: 1 }, { item: 'goods', quantity: 1 }],
  granary_saved: [{ item: 'food', quantity: 2 }],
  ford_opened: [{ item: 'material', quantity: 2 }],

  relic_returned: [{ item: 'goods', quantity: 3 }, { item: 'material', quantity: 1 }],
  mine_mapped: [{ item: 'material', quantity: 4 }],
  blight_lifted: [{ item: 'food', quantity: 3 }, { item: 'material', quantity: 1 }],
  tax_cart_escorted: [{ item: 'goods', quantity: 3 }, { item: 'food', quantity: 1 }],
  pilgrims_guided: [{ item: 'food', quantity: 2 }, { item: 'goods', quantity: 2 }],

  dragon_slain: [{ item: 'goods', quantity: 4 }, { item: 'material', quantity: 2 }],
  signet_recovered: [{ item: 'goods', quantity: 3 }, { item: 'material', quantity: 3 }],
  tourney_won: [{ item: 'goods', quantity: 6 }],
  pass_opened: [{ item: 'material', quantity: 4 }, { item: 'food', quantity: 2 }],
  wolves_driven: [{ item: 'material', quantity: 3 }, { item: 'food', quantity: 3 }],
};

const REWARD_TOTAL: Record<ExpeditionDifficulty, number> = { easy: 2, medium: 4, hard: 6 };

// The tale's own reward, scaled only when an operator changes the difficulty.
export function expeditionRewards(id: ExpeditionId, difficulty: ExpeditionDifficulty): InventoryStack[] {
  const definition = EXPEDITIONS[id];
  const base = EXPEDITION_TALE_REWARDS[definition.success];

  if (difficulty === definition.difficulty) return base.map((stack) => ({ ...stack }));

  const total = REWARD_TOTAL[difficulty];
  const baseTotal = base.reduce((sum, stack) => sum + stack.quantity, 0);

  if (base.length === 1) return [{ item: base[0]!.item, quantity: total }];

  const first = Math.min(total - 1, Math.max(1, Math.round((base[0]!.quantity / baseTotal) * total)));

  return [
    { item: base[0]!.item, quantity: first },
    { item: base[1]!.item, quantity: total - first },
  ];
}

// Fixed at departure and saved with the quest.
export interface ExpeditionPlan {
  id: ExpeditionId;
  difficulty: ExpeditionDifficulty;
  successChance: number;
  // True when an operator set the chance; skill then leaves it unchanged.
  fixedSuccessChance?: boolean;
  rewards: InventoryStack[];
  renown: number;
  failureLoss: number;
}

// Optional overrides for a manual expedition. Anything omitted is derived.
export interface ExpeditionAssignment {
  id?: ExpeditionId;
  difficulty?: ExpeditionDifficulty;
  durationSeconds?: number;
  successChance?: number;
  rewards?: InventoryStack[];
  renown?: number;
  failureLoss?: number;
}

export interface ExpeditionReference {
  id: ExpeditionId;
  difficulty: ExpeditionDifficulty;
}

export interface ExpeditionResult {
  rewards: InventoryStack[];
  lost: InventoryStack[];
  successChance: number;
}

export interface ExpeditionHistoryEntry {
  id: ExpeditionId;
  difficulty?: ExpeditionDifficulty;
  outcome: ExpeditionOutcome;
  tale: ExpeditionTale;
}

export interface ExpeditionHistory {
  characterId: string;
  successes: number;
  failures: number;
  // Oldest first, bounded.
  recent: ExpeditionHistoryEntry[];
}

export const EXPEDITION_HISTORY_LIMIT = 5;
export const EXPEDITION_CUSTOM_MAX_SECONDS = 3600;
export const EXPEDITION_CUSTOM_MAX_ITEMS = 10;
export const EXPEDITION_CUSTOM_MAX_RENOWN = 5;

export function isExpeditionId(value: unknown): value is ExpeditionId {
  return typeof value === 'string' && Object.hasOwn(EXPEDITIONS, value);
}

export function isExpeditionDifficulty(value: unknown): value is ExpeditionDifficulty {
  return (EXPEDITION_DIFFICULTIES as readonly unknown[]).includes(value);
}

export function expeditionForTale(tale: ExpeditionTale): ExpeditionId | undefined {
  return EXPEDITION_IDS.find((id) => EXPEDITIONS[id].success === tale || EXPEDITIONS[id].failure === tale);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function inRange(value: unknown, min: number, max: number, integer = false): boolean {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
    && (!integer || Number.isInteger(value));
}

export function isInventoryStacks(value: unknown, maxQuantity = Number.MAX_SAFE_INTEGER): value is InventoryStack[] {
  if (!Array.isArray(value)) return false;

  const seen = new Set<unknown>();

  for (const stack of value as unknown[]) {
    if (
      !isObject(stack)
      || !(ITEM_IDS as readonly unknown[]).includes(stack.item)
      || !inRange(stack.quantity, 1, maxQuantity, true)
      || seen.has(stack.item)
    ) {
      return false;
    }

    seen.add(stack.item);
  }

  return true;
}

// Returns what is wrong with a manual assignment, or undefined when it is valid.
export function expeditionAssignmentError(value: unknown): string | undefined {
  if (!isObject(value)) return 'Expedition parameters must be an object';

  const allowed = ['id', 'difficulty', 'durationSeconds', 'successChance', 'rewards', 'renown', 'failureLoss'];

  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) return `Unknown expedition parameter: ${key}`;
  }

  if (value.id !== undefined && !isExpeditionId(value.id)) return 'Unknown expedition';
  if (value.difficulty !== undefined && !isExpeditionDifficulty(value.difficulty)) return 'Unknown expedition difficulty';
  if (value.durationSeconds !== undefined && !inRange(value.durationSeconds, 1, EXPEDITION_CUSTOM_MAX_SECONDS, true)) {
    return `Expedition duration must be a whole number from 1 to ${EXPEDITION_CUSTOM_MAX_SECONDS} seconds`;
  }
  if (value.successChance !== undefined && !inRange(value.successChance, 0, 1)) return 'Expedition success chance must be from 0 to 1';
  if (value.rewards !== undefined && !isInventoryStacks(value.rewards, EXPEDITION_CUSTOM_MAX_ITEMS)) {
    return `Expedition rewards must be distinct items with quantities from 1 to ${EXPEDITION_CUSTOM_MAX_ITEMS}`;
  }
  if (value.renown !== undefined && !inRange(value.renown, 0, EXPEDITION_CUSTOM_MAX_RENOWN, true)) {
    return `Expedition renown must be a whole number from 0 to ${EXPEDITION_CUSTOM_MAX_RENOWN}`;
  }
  if (value.failureLoss !== undefined && !inRange(value.failureLoss, 0, 1)) return 'Expedition failure loss must be from 0 to 1';

  return undefined;
}

export function isExpeditionPlan(value: unknown): value is ExpeditionPlan {
  if (!isObject(value)) return false;

  return isExpeditionId(value.id)
    && isExpeditionDifficulty(value.difficulty)
    && inRange(value.successChance, 0, 1)
    && (value.fixedSuccessChance === undefined || typeof value.fixedSuccessChance === 'boolean')
    && isInventoryStacks(value.rewards)
    && inRange(value.renown, 0, Number.MAX_SAFE_INTEGER, true)
    && inRange(value.failureLoss, 0, 1);
}

export function copyExpeditionPlan(plan: ExpeditionPlan): ExpeditionPlan {
  return { ...plan, rewards: plan.rewards.map((stack) => ({ ...stack })) };
}
