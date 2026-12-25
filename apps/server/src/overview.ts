import {
  BASIC_NEEDS,
  PERSISTED_WORLD_VERSION,
  SIMULATION_LOG_TYPES,
} from '@simsand/shared';
import type {
  BasicNeed,
  ItemId,
  IterationCheckpoint,
  OverviewSample,
  PersistedWorld,
  SimulationLogEvent,
  WorldInspection,
} from '@simsand/shared';

const CRITICAL = 0.8;
const SOCIAL_ACTIONS = new Set(['greet', 'comfort', 'keep', 'confide', 'bluff', 'give', 'buy', 'bring']);
const LABOUR_ACTIONS = new Set(['work', 'gather', 'craft']);

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function emptyItems(): Record<ItemId, number> {
  return { goods: 0, material: 0, food: 0 };
}

export function emptyEventCounts(): Record<string, number> {
  return Object.fromEntries(SIMULATION_LOG_TYPES.map((type) => [type, 0]));
}

export function addEventCounts(
  counts: Record<string, number>,
  events: readonly SimulationLogEvent[],
  participant?: string,
): Record<string, number> {
  const next = { ...counts };

  for (const event of events) {
    if (participant !== undefined && !event.participants.includes(participant)) continue;
    next[event.type] = (next[event.type] ?? 0) + 1;
  }

  return next;
}

export function sampleFromOverview(
  overview: WorldInspection,
  meanTickMs: number,
  recordedAt = new Date().toISOString(),
): OverviewSample {
  let socialActions = 0;
  let labourActions = 0;

  for (const [action, count] of Object.entries(overview.actions)) {
    if (SOCIAL_ACTIONS.has(action)) socialActions += count;
    if (LABOUR_ACTIONS.has(action)) labourActions += count;
  }

  return {
    recordedAt,
    tick: overview.tick,
    elapsedSeconds: overview.elapsedSeconds,
    saveVersion: overview.saveVersion,
    seed: overview.seed,
    living: overview.living,
    dead: overview.dead,
    distressed: overview.distressed,
    meanHunger: overview.needs.hunger.mean,
    meanThirst: overview.needs.thirst.mean,
    meanFatigue: overview.needs.fatigue.mean,
    heldFood: overview.economy.held.food,
    piledMaterial: overview.economy.piled.material,
    socialActions,
    labourActions,
    meanTickMs,
  };
}

export function summarizePersistedWorld(
  world: PersistedWorld,
  options: {
    id: string;
    label: string;
    source: IterationCheckpoint['source'];
    path: string | null;
    recordedAt: string | null;
    saveVersion: number;
    eventCounts: Record<string, number>;
    currentSaveVersion?: number;
  },
): IterationCheckpoint {
  const livingEntities = world.entities.filter((entity) => entity.lifecycle === 'alive');
  const dead = world.entities.length - livingEntities.length;
  const held = emptyItems();
  const piled = emptyItems();
  const needTotals: Record<BasicNeed, number> = { hunger: 0, thirst: 0, fatigue: 0 };
  let distressed = 0;

  for (const entity of livingEntities) {
    let anyCritical = false;
    for (const need of BASIC_NEEDS) {
      needTotals[need] += entity.needs[need];
      if (entity.needs[need] >= CRITICAL) anyCritical = true;
    }
    if (anyCritical) distressed += 1;
  }

  for (const record of world.inventories) {
    for (const stack of record.stacks) {
      if (stack.item in held) held[stack.item] += stack.quantity;
    }
  }

  for (const node of world.nodes) {
    if (node.item in piled) piled[node.item] += node.quantity;
  }

  const living = livingEntities.length;
  const current = options.currentSaveVersion ?? PERSISTED_WORLD_VERSION;

  return {
    id: options.id,
    label: options.label,
    source: options.source,
    path: options.path,
    recordedAt: options.recordedAt,
    saveVersion: options.saveVersion,
    seed: world.seed,
    tick: world.tick,
    elapsedSeconds: world.elapsedSeconds,
    living,
    dead,
    distressed,
    meanHunger: living === 0 ? 0 : round3(needTotals.hunger / living),
    meanThirst: living === 0 ? 0 : round3(needTotals.thirst / living),
    meanFatigue: living === 0 ? 0 : round3(needTotals.fatigue / living),
    held,
    piled,
    relationships: world.relationships.length,
    questsActive: world.quests.length,
    eventCounts: options.eventCounts,
    comparable: options.saveVersion === current,
  };
}

export function checkpointFromOverview(
  overview: WorldInspection,
  eventCounts: Record<string, number>,
): IterationCheckpoint {
  return {
    id: 'live',
    label: 'Current iteration',
    source: 'live',
    path: null,
    recordedAt: new Date().toISOString(),
    saveVersion: overview.saveVersion,
    seed: overview.seed,
    tick: overview.tick,
    elapsedSeconds: overview.elapsedSeconds,
    living: overview.living,
    dead: overview.dead,
    distressed: overview.distressed,
    meanHunger: overview.needs.hunger.mean,
    meanThirst: overview.needs.thirst.mean,
    meanFatigue: overview.needs.fatigue.mean,
    held: overview.economy.held,
    piled: overview.economy.piled,
    relationships: overview.relationships.pairs,
    questsActive: overview.quests.active,
    eventCounts,
    comparable: true,
  };
}

// Subsequence match with a bonus for prefixes and contiguous runs.
export function fuzzyScore(query: string, ...fields: string[]): number | null {
  const needle = query.trim().toLowerCase();
  if (needle === '') return 0;

  let best: number | null = null;

  for (const field of fields) {
    const hay = field.toLowerCase();
    if (hay === needle) return 1000;
    if (hay.startsWith(needle)) {
      best = Math.max(best ?? 0, 800 - hay.length);
      continue;
    }
    if (hay.includes(needle)) {
      best = Math.max(best ?? 0, 600 - hay.indexOf(needle));
      continue;
    }

    let i = 0;
    let score = 0;
    let streak = 0;
    for (const char of hay) {
      if (char === needle[i]) {
        i += 1;
        streak += 1;
        score += 4 + streak;
        if (i === needle.length) break;
      } else {
        streak = 0;
      }
    }

    if (i === needle.length) best = Math.max(best ?? 0, score);
  }

  return best;
}

export function fuzzyMatch(query: string, ...fields: string[]): boolean {
  return fuzzyScore(query, ...fields) !== null;
}
