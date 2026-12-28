import { ITEM_IDS } from '../index.js';
import type { AgeBand, InventoryStack, PersonalityTrait, ProfessionId } from '../index.js';
import {
  EXPEDITION_CATALOG,
  EXPEDITION_DIFFICULTIES,
  EXPEDITION_DIFFICULTY_RULES,
  GENERAL_EXPEDITION_ARRIVAL_MESSAGES,
} from './catalog.js';
import type {
  ExpeditionCatalogEntry,
  ExpeditionDifficulty,
  ExpeditionOutcome,
} from './catalog.js';

export * from './catalog.js';

// Derived from catalog.ts. Add and edit expeditions there.

export type ExpeditionId = keyof typeof EXPEDITION_CATALOG;
type SuccessTale = (typeof EXPEDITION_CATALOG)[ExpeditionId]['success']['id'];
type FailureTale = (typeof EXPEDITION_CATALOG)[ExpeditionId]['failure']['id'];
export type ExpeditionTale = SuccessTale | FailureTale;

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

export const EXPEDITION_IDS = Object.keys(EXPEDITION_CATALOG) as ExpeditionId[];

export const EXPEDITIONS = Object.fromEntries(
  EXPEDITION_IDS.map((id) => {
    const entry: ExpeditionCatalogEntry = EXPEDITION_CATALOG[id];
    return [id, {
      name: entry.name,
      purpose: entry.purpose,
      difficulty: entry.difficulty,
      success: entry.success.id,
      failure: entry.failure.id,
      profession: entry.profession,
      traits: entry.traits,
    }];
  }),
) as {
  [K in ExpeditionId]: Omit<ExpeditionDefinition, 'success' | 'failure'> & {
    success: (typeof EXPEDITION_CATALOG)[K]['success']['id'];
    failure: (typeof EXPEDITION_CATALOG)[K]['failure']['id'];
  };
};

// Frozen order: expeditions saved before Milestone 19 still choose from these.
export const LEGACY_EXPEDITION_TALES = {
  success: [
    'dragon_slain',
    'wolves_driven',
    'relic_returned',
    'ford_opened',
    'pilgrims_guided',
    'witch_cat_found',
    'granary_saved',
    'mine_mapped',
    'tax_cart_escorted',
    'signet_recovered',
    'blight_lifted',
    'pass_opened',
    'tourney_won',
    'toll_lowered',
    'child_pulled',
  ],
  failure: [
    'witch_cat_lost',
    'dragon_trail_lost',
    'shrine_emptied',
    'gate_refused',
    'false_map',
    'blight_held',
    'cart_lost',
    'relic_outbid',
    'mine_collapsed',
    'grain_missed',
    'wrong_chapel',
    'ferry_refused',
    'watch_late',
    'feud_unsettled',
    'tourney_lost',
  ],
} as const;


export const EXPEDITION_TALES: { readonly success: readonly SuccessTale[]; readonly failure: readonly FailureTale[] } = {
  success: [
    ...LEGACY_EXPEDITION_TALES.success,
    ...EXPEDITION_IDS.map((id) => EXPEDITIONS[id].success).filter(
      (tale) => !(LEGACY_EXPEDITION_TALES.success as readonly string[]).includes(tale),
    ),
  ],
  failure: [
    ...LEGACY_EXPEDITION_TALES.failure,
    ...EXPEDITION_IDS.map((id) => EXPEDITIONS[id].failure).filter(
      (tale) => !(LEGACY_EXPEDITION_TALES.failure as readonly string[]).includes(tale),
    ),
  ],
};

export const EXPEDITION_TALE_LINES = Object.fromEntries(
  EXPEDITION_IDS.flatMap((id) => {
    const entry = EXPEDITION_CATALOG[id];
    return [[entry.success.id, entry.success.text], [entry.failure.id, entry.failure.text]];
  }),
) as Record<ExpeditionTale, string>;

// Explicit rewards, so adding items to the catalog does not change a payout.
export const EXPEDITION_TALE_REWARDS = Object.fromEntries(
  EXPEDITION_IDS.map((id) => [EXPEDITIONS[id].success, EXPEDITION_CATALOG[id].rewards]),
) as unknown as Record<SuccessTale, readonly InventoryStack[]>;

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
  // Expeditions this character has succeeded, in the order of the first success.
  completed: ExpeditionId[];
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

export function expeditionRequires(id: ExpeditionId): ExpeditionId | undefined {
  const entry: ExpeditionCatalogEntry = EXPEDITION_CATALOG[id];
  const requires = entry.requires;

  return requires !== undefined && isExpeditionId(requires) ? requires : undefined;
}

// Open when it has no prerequisite, or this character has succeeded at that prerequisite.
export function expeditionOpen(id: ExpeditionId, completed: readonly ExpeditionId[]): boolean {
  const requires = expeditionRequires(id);

  return requires === undefined || completed.includes(requires);
}

// The follow-on this character must take next. Undefined when none is waiting.
export function requiredExpedition(completed: readonly ExpeditionId[]): ExpeditionId | undefined {
  const done = new Set(completed);

  return EXPEDITION_IDS.find((id) => {
    const requires = expeditionRequires(id);

    return requires !== undefined && done.has(requires) && !done.has(id);
  });
}

// What is wrong with the requires links, or undefined when the catalog is sound.
export function expeditionCatalogError(): string | undefined {
  const claimed = new Map<ExpeditionId, ExpeditionId>();

  for (const id of EXPEDITION_IDS) {
    const entry: ExpeditionCatalogEntry = EXPEDITION_CATALOG[id];
    const raw = entry.requires;

    if (raw === undefined) continue;
    if (!isExpeditionId(raw)) return `${id} requires an unknown expedition`;
    if (raw === id) return `${id} requires itself`;
    if (claimed.has(raw)) return `${claimed.get(raw)} and ${id} both require ${raw}`;

    claimed.set(raw, id);
  }

  for (const id of EXPEDITION_IDS) {
    const seen = new Set<ExpeditionId>();
    let current: ExpeditionId | undefined = id;

    while (current !== undefined) {
      if (seen.has(current)) return `${id} is part of a requires cycle`;
      seen.add(current);
      current = expeditionRequires(current);
    }
  }

  return undefined;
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

/** Specific arrival messages for this expedition, or the general pool. */
export function expeditionArrivalMessages(
  id: ExpeditionId | undefined,
  outcome: ExpeditionOutcome,
  ageBand: AgeBand,
): readonly string[] {
  const entry: ExpeditionCatalogEntry | undefined = id !== undefined && isExpeditionId(id)
    ? EXPEDITION_CATALOG[id]
    : undefined;
  const specific = entry?.arrivalMessages?.[outcome];
  const lines: readonly string[] | undefined = specific === undefined
    ? undefined
    : Array.isArray(specific)
      ? specific
      : (specific as Partial<Record<AgeBand, readonly string[]>>)[ageBand];

  return lines && lines.length > 0 ? lines : GENERAL_EXPEDITION_ARRIVAL_MESSAGES[outcome][ageBand];
}
