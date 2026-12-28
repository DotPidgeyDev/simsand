import { query } from 'bitecs';

import { ACTION_IDS, LIFECYCLE_STATES } from '@simsand/shared';
import type { ActionId, SimulationLogEvent } from '@simsand/shared';

import { Action } from '../components/action.js';
import { Identity } from '../components/identity.js';
import { Lifecycle } from '../components/lifecycle.js';
import { Needs } from '../components/needs.js';
import { TERRAIN_TYPES } from '@simsand/shared';

import { createSimulationClock } from '../core/clock.js';
import { generateWorldMap } from '../core/map.js';
import { createSimulationRunner, tickSimulation } from '../core/runner.js';
import { createSimulationWorld } from '../core/world.js';
import { placeGeneratedNodes } from '../economy/nodes.js';
import { createPopulation } from '../entities/create-population.js';
import { placeGeneratedBurials } from '../burial/burial.js';
import { placeGeneratedShelters } from '../shelter/shelter.js';
import { circadianAt } from '../circadian/circadian.js';
import {
  HUNGER_RESUME_AT,
  THIRST_RESUME_AT,
} from '../systems/needs.js';

const DEAD = LIFECYCLE_STATES.indexOf('dead');

const NEED_CARE = new Set<ActionId>(['eat', 'drink', 'rest', 'dine']);
const LABOUR = new Set<ActionId>(['work', 'gather', 'craft']);
const SOCIAL = new Set<ActionId>(['greet', 'comfort', 'keep', 'confide', 'bluff', 'give', 'buy', 'bring']);
const WANDER = new Set<ActionId>(['idle', 'move']);

const SOCIAL_LOG = new Set([
  'character.greeted',
  'character.comforted',
  'character.kept',
  'character.confided',
  'character.bluffed',
]);

export interface BalanceRunOptions {
  seed?: number;
  population?: number;
  // Simulated duration. Milestone 09 baselines used 10 minutes.
  minutes?: number;
  fixedDeltaSeconds?: number;
  // When false, strip shelter terrain so rest stays outdoor (A/B). Default true.
  shelter?: boolean;
  // When false, wake-and-go with no post-rest linger (A/B). Default true.
  linger?: boolean;
}

export interface BalanceReport {
  seed: number;
  population: number;
  minutes: number;
  livingSeconds: number;
  quietShare: number;
  urgentShare: number;
  shelterShare: number;
  nightShelterShare: number;
  dayShelterShare: number;
  actionShares: {
    needCare: number;
    labour: number;
    social: number;
    wander: number;
    other: number;
  };
  completions: {
    labour: number;
    social: number;
    bring: number;
    questStarted: number;
    questCompleted: number;
    questAbandoned: number;
    deaths: number;
    arrivals: number;
  };
  livingAtEnd: number;
}

// Headless balance soak. Director and repopulation stay off so the mix is
// the needs/actions loop alone, matching the Milestone 09 seeded baselines.
export function runBalanceReport(options: BalanceRunOptions = {}): BalanceReport {
  const seed = options.seed ?? 12345;
  const population = options.population ?? 20;
  const minutes = options.minutes ?? 10;
  const fixedDeltaSeconds = options.fixedDeltaSeconds ?? 0.1;
  const ticks = Math.round((minutes * 60) / fixedDeltaSeconds);

  const map = generateWorldMap(seed);
  const withShelter = options.shelter !== false;

  if (!withShelter) {
    const grass = TERRAIN_TYPES.indexOf('grass');
    const shelter = TERRAIN_TYPES.indexOf('shelter');
    for (let i = 0; i < map.tiles.length; i++) {
      if (map.tiles[i] === shelter) map.tiles[i] = grass;
    }
  }

  const world = createSimulationWorld(map, seed);
  placeGeneratedNodes(world);
  if (withShelter) placeGeneratedShelters(world);
  placeGeneratedBurials(world);
  if (options.linger === false) world.shelterLingerSeconds = 0;
  createPopulation(world, population, seed);
  const runner = createSimulationRunner(world, createSimulationClock(fixedDeltaSeconds));

  let livingSeconds = 0;
  let quietSeconds = 0;
  let urgentSeconds = 0;
  let shelterSeconds = 0;
  let nightLivingSeconds = 0;
  let nightShelterSeconds = 0;
  let dayLivingSeconds = 0;
  let dayShelterSeconds = 0;
  const actionSeconds = {
    needCare: 0,
    labour: 0,
    social: 0,
    wander: 0,
    other: 0,
  };

  for (let i = 0; i < ticks; i++) {
    tickSimulation(runner);
    for (const eid of query(world.ecs, [Lifecycle, Needs, Action, Identity])) {
      if (Lifecycle.state[eid] === DEAD) continue;

      const hunger = Needs.hunger[eid];
      const thirst = Needs.thirst[eid];
      const fatigue = Needs.fatigue[eid];
      livingSeconds += fixedDeltaSeconds;
      const clock = circadianAt(world.elapsedSeconds);
      if (
        hunger <= HUNGER_RESUME_AT
        && thirst <= THIRST_RESUME_AT
        && fatigue <= clock.fatigueQuietAt
      ) {
        quietSeconds += fixedDeltaSeconds;
      }
      const sheltered = [...world.shelterOccupancy.values()].includes(Identity.id[eid]);
      if (sheltered) shelterSeconds += fixedDeltaSeconds;
      if (clock.phase === 'night') {
        nightLivingSeconds += fixedDeltaSeconds;
        if (sheltered) nightShelterSeconds += fixedDeltaSeconds;
      } else if (clock.phase === 'day' || clock.phase === 'dawn') {
        dayLivingSeconds += fixedDeltaSeconds;
        if (sheltered) dayShelterSeconds += fixedDeltaSeconds;
      }
      if (hunger >= 0.8 || thirst >= 0.8 || fatigue >= 0.8) {
        urgentSeconds += fixedDeltaSeconds;
      }

      const action = ACTION_IDS[Action.kind[eid]] as ActionId | undefined;
      if (!action) actionSeconds.other += fixedDeltaSeconds;
      else if (NEED_CARE.has(action)) actionSeconds.needCare += fixedDeltaSeconds;
      else if (LABOUR.has(action)) actionSeconds.labour += fixedDeltaSeconds;
      else if (SOCIAL.has(action)) actionSeconds.social += fixedDeltaSeconds;
      else if (WANDER.has(action)) actionSeconds.wander += fixedDeltaSeconds;
      else actionSeconds.other += fixedDeltaSeconds;
    }
  }

  const completions = countCompletions(world.log);
  let livingAtEnd = 0;
  for (const eid of query(world.ecs, [Lifecycle])) {
    if (Lifecycle.state[eid] !== DEAD) livingAtEnd += 1;
  }

  const share = (seconds: number) => (livingSeconds > 0 ? seconds / livingSeconds : 0);

  return {
    seed,
    population,
    minutes,
    livingSeconds,
    quietShare: share(quietSeconds),
    urgentShare: share(urgentSeconds),
    shelterShare: share(shelterSeconds),
    nightShelterShare: nightLivingSeconds > 0 ? nightShelterSeconds / nightLivingSeconds : 0,
    dayShelterShare: dayLivingSeconds > 0 ? dayShelterSeconds / dayLivingSeconds : 0,
    actionShares: {
      needCare: share(actionSeconds.needCare),
      labour: share(actionSeconds.labour),
      social: share(actionSeconds.social),
      wander: share(actionSeconds.wander),
      other: share(actionSeconds.other),
    },
    completions,
    livingAtEnd,
  };
}

function countCompletions(log: SimulationLogEvent[]): BalanceReport['completions'] {
  const completions = {
    labour: 0,
    social: 0,
    bring: 0,
    questStarted: 0,
    questCompleted: 0,
    questAbandoned: 0,
    deaths: 0,
    arrivals: 0,
  };

  for (const event of log) {
    if (event.type === 'action.ended' && event.payload.result === 'completed') {
      const action = event.payload.action;
      if (LABOUR.has(action)) completions.labour += 1;
      if (action === 'bring') completions.bring += 1;
    }
    if (SOCIAL_LOG.has(event.type)) completions.social += 1;
    if (event.type === 'item.transferred' && event.payload.action === 'bring') {
      completions.bring += 1;
    }
    if (event.type === 'quest.started') completions.questStarted += 1;
    if (event.type === 'quest.completed') completions.questCompleted += 1;
    if (event.type === 'quest.abandoned') completions.questAbandoned += 1;
    if (event.type === 'character.died') completions.deaths += 1;
    if (event.type === 'character.arrived') completions.arrivals += 1;
  }

  return completions;
}

export function formatBalanceReport(report: BalanceReport): string {
  const pct = (value: number) => `${(value * 100).toFixed(1)}%`;

  return [
    `seed ${report.seed}, ${report.population} chars, ${report.minutes} min`,
    `quiet ${pct(report.quietShare)}, urgent ${pct(report.urgentShare)}, living end ${report.livingAtEnd}`,
    `shelter ${pct(report.shelterShare)} night ${pct(report.nightShelterShare)} day ${pct(report.dayShelterShare)}`,
    `actions need ${pct(report.actionShares.needCare)} labour ${pct(report.actionShares.labour)} social ${pct(report.actionShares.social)} wander ${pct(report.actionShares.wander)}`,
    `completions labour ${report.completions.labour} social ${report.completions.social} bring ${report.completions.bring} journeys ${report.completions.questStarted}/${report.completions.questCompleted}/${report.completions.questAbandoned}`,
    `deaths ${report.completions.deaths} arrivals ${report.completions.arrivals}`,
  ].join('\n');
}
