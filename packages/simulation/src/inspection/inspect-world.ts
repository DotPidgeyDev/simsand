import {
  ACTION_IDS,
  BASIC_NEEDS,
  ITEM_IDS,
  LIFECYCLE_STATES,
  PERSISTED_WORLD_VERSION,
  PROFESSION_IDS,
  QUEST_KINDS,
  circadianAt,
  logSequence,
} from '@simsand/shared';
import type {
  ActionId,
  BasicNeed,
  ItemId,
  ProfessionId,
  QuestKind,
  LifecycleState,
  SimulationLogEvent,
  WorldInspection,
  WorldRosterEntry,
  WorldWatchEntry,
} from '@simsand/shared';

import { Action } from '../components/action.js';
import { Identity } from '../components/identity.js';
import { Lifecycle } from '../components/lifecycle.js';
import { Needs } from '../components/needs.js';
import { Position } from '../components/position.js';
import { Profession } from '../components/profession.js';
import { isAway } from '../effects/effects.js';
import type { SimulationWorld } from '../core/world.js';

const DEAD = LIFECYCLE_STATES.indexOf('dead');
const CRITICAL = 0.8;

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function emptyCounts<K extends string>(keys: readonly K[]): Record<K, number> {
  return Object.fromEntries(keys.map((key) => [key, 0])) as Record<K, number>;
}

function emptyItems(): Record<ItemId, number> {
  return emptyCounts(ITEM_IDS);
}

function needValue(eid: number, need: BasicNeed): number {
  if (need === 'hunger') return Needs.hunger[eid];
  if (need === 'thirst') return Needs.thirst[eid];
  return Needs.fatigue[eid];
}

function worstNeed(eid: number): { need: BasicNeed; value: number } {
  let need: BasicNeed = 'hunger';
  let value = Needs.hunger[eid];

  if (Needs.thirst[eid] > value) {
    need = 'thirst';
    value = Needs.thirst[eid];
  }

  if (Needs.fatigue[eid] > value) {
    need = 'fatigue';
    value = Needs.fatigue[eid];
  }

  return { need, value };
}

// Live aggregates for the inspection dashboard. Reads world state; does not
// change how characters act.
export function inspectWorld(world: SimulationWorld): WorldInspection {
  const actions = emptyCounts(ACTION_IDS);
  const professions = emptyCounts(PROFESSION_IDS);
  const questsByKind = emptyCounts(QUEST_KINDS);
  const held = emptyItems();
  const piled = emptyItems();
  const needTotals: Record<BasicNeed, { sum: number; max: number; critical: number }> = {
    hunger: { sum: 0, max: 0, critical: 0 },
    thirst: { sum: 0, max: 0, critical: 0 },
    fatigue: { sum: 0, max: 0, critical: 0 },
  };
  const watch: WorldWatchEntry[] = [];
  const roster: WorldRosterEntry[] = [];

  let living = 0;
  let dead = 0;
  let away = 0;
  let viewerOwned = 0;
  let distressed = 0;
  let effects = 0;

  for (const [id, eid] of world.entityIds) {
    if (world.viewerByCharacter.has(id)) viewerOwned += 1;

    const alive = Lifecycle.state[eid] !== DEAD;
    const lifecycle: LifecycleState = alive ? 'alive' : 'dead';
    const action = ACTION_IDS[Action.kind[eid]] ?? 'move';
    const awayNow = alive && isAway(world, id);

    roster.push({
      id,
      name: Identity.name[eid],
      profession: Profession.id[eid],
      action,
      lifecycle,
      away: awayNow,
      x: Position.x[eid],
      y: Position.y[eid],
      viewerId: world.viewerByCharacter.get(id) ?? null,
    });

    if (!alive) {
      dead += 1;
      continue;
    }

    living += 1;
    if (awayNow) away += 1;

    actions[action] += 1;
    professions[Profession.id[eid]] += 1;

    let anyCritical = false;
    for (const need of BASIC_NEEDS) {
      const value = needValue(eid, need);
      needTotals[need].sum += value;
      if (value > needTotals[need].max) needTotals[need].max = value;
      if (value >= CRITICAL) {
        needTotals[need].critical += 1;
        anyCritical = true;
      }
    }

    if (anyCritical) distressed += 1;

    const worst = worstNeed(eid);
    watch.push({
      id,
      name: Identity.name[eid],
      action,
      worstNeed: worst.need,
      worstValue: round3(worst.value),
    });

    const running = world.effects.get(id);
    if (running) effects += running.length;
  }

  watch.sort((left, right) => right.worstValue - left.worstValue || left.name.localeCompare(right.name));
  roster.sort((left, right) => left.name.localeCompare(right.name) || left.id.localeCompare(right.id));

  for (const record of world.inventories.values()) {
    for (const stack of record.stacks) {
      if (stack.item in held) held[stack.item] += stack.quantity;
    }
  }

  for (const node of world.nodes.values()) {
    if (node.item in piled) piled[node.item] += node.quantity;
  }

  let valence = 0;
  let trust = 0;
  for (const pair of world.relationships.values()) {
    valence += pair.valence;
    trust += pair.trust;
  }

  const pairs = world.relationships.size;

  for (const quest of world.quests.values()) {
    questsByKind[quest.kind] += 1;
  }

  const needs = Object.fromEntries(BASIC_NEEDS.map((need) => {
    const total = needTotals[need];
    return [need, {
      mean: living === 0 ? 0 : round3(total.sum / living),
      max: round3(total.max),
      critical: total.critical,
    }];
  })) as WorldInspection['needs'];

  const clock = circadianAt(world.elapsedSeconds);

  return {
    tick: world.tick,
    elapsedSeconds: world.elapsedSeconds,
    seed: world.seed,
    saveVersion: PERSISTED_WORLD_VERSION,
    living,
    dead,
    away,
    viewerOwned,
    needs,
    distressed,
    actions,
    professions,
    relationships: {
      pairs,
      meanValence: pairs === 0 ? 0 : round3(valence / pairs),
      meanTrust: pairs === 0 ? 0 : round3(trust / pairs),
    },
    quests: { active: world.quests.size, byKind: questsByKind },
    gatherings: world.gatherings.size,
    shelterOccupied: world.shelterOccupancy.size,
    shelterSites: world.shelters.size,
    effects,
    joinQueue: world.joinQueue.length,
    economy: { held, piled, returning: world.returning.size },
    circadian: { phase: clock.phase, cycleSeconds: clock.cycleSeconds, bedtime: clock.bedtime },
    watch: watch.slice(0, 12),
    roster,
    map: { width: world.map.width, height: world.map.height },
  };
}

// Live events newer than a confirmed sequence. Used to top up retained counts.
export function inspectLogAfter(world: SimulationWorld, after: number): SimulationLogEvent[] {
  const events: SimulationLogEvent[] = [];

  for (const list of [world.pendingLog, world.log]) {
    for (const event of list) {
      if (logSequence(event.eventId) > after) events.push(structuredClone(event));
    }
  }

  events.sort((left, right) => logSequence(left.eventId) - logSequence(right.eventId));
  return events;
}
