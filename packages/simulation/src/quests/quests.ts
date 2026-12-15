import { query } from 'bitecs';

import { ENCOUNTER_KINDS, ITEM_IDS, LIFECYCLE_STATES, TERRAIN_TYPES } from '@simsand/shared';
import type { EncounterKind, ItemId, QuestAbandonReason, QuestRecord } from '@simsand/shared';

import { Identity } from '../components/identity.js';
import { Lifecycle } from '../components/lifecycle.js';
import { Needs } from '../components/needs.js';
import { Personality } from '../components/personality.js';
import { Position } from '../components/position.js';
import { routeToTile, routesToward } from '../core/map.js';
import type { TerrainRoute } from '../core/map.js';
import { createRandom } from '../core/random.js';
import type { SimulationWorld } from '../core/world.js';
import { grantItem } from '../economy/inventory.js';
import { recordLifecycleEvent } from '../log/events.js';
import { FATIGUE_RESUME_AT, HUNGER_RECOVERED_AT, HUNGER_RESUME_AT, THIRST_RECOVERED_AT, THIRST_RESUME_AT } from '../systems/needs.js';

const DEAD = LIFECYCLE_STATES.indexOf('dead');
const CAMP = TERRAIN_TYPES.indexOf('camp');

// Ambition is the only trait that sends someone on a journey.
export const QUEST_AMBITION = 0.6;
// Far enough that the walk crosses the map rather than the next field.
export const QUEST_MIN_STEPS = 16;
// Long enough to walk any reachable distance on a 64 × 64 map with stops for
// a meal, a drink and a rest. Past it the journey is abandoned.
export const QUEST_LIMIT_SECONDS = 600;
// After any journey ends, before the same character sets out again.
export const QUEST_REST_SECONDS = 900;
// How often the world looks for someone to set out, and how many routes it
// searches each time, so a fresh crowd does not search them all in one tick.
export const QUEST_CHECK_SECONDS = 5;
export const QUEST_STARTS_PER_CHECK = 3;
// What a cache holds. Feedback bump: enough that a find visibly moves inventory.
export const CACHE_QUANTITY = 3;

const QUEST_SALT = 0x51ed270b;
const ENCOUNTER_SALT = 0x2545f491;

function hashOf(seed: number, text: string): number {
  let hash = seed | 0;

  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 0x5bd1e995);
  }

  return hash >>> 0;
}

function tileOf(world: SimulationWorld, eid: number): { x: number; y: number } {
  return {
    x: Math.min(world.map.width - 1, Math.max(0, Math.floor(Position.x[eid]))),
    y: Math.min(world.map.height - 1, Math.max(0, Math.floor(Position.y[eid]))),
  };
}

export function questFor(world: SimulationWorld, characterId: string): QuestRecord | undefined {
  return world.quests.get(characterId);
}

// The next step toward the journey's camp. Missing when there is no journey,
// when they are standing on it, or when rock leaves no way through.
export function questRoute(world: SimulationWorld, eid: number, characterId: string): TerrainRoute | undefined {
  const quest = world.quests.get(characterId);

  if (!quest) return undefined;

  const route = routeToTile(world.map, Position.x[eid], Position.y[eid], quest.x, quest.y);

  return route && route.distance > 0 ? route : undefined;
}

function quiet(eid: number): boolean {
  return Needs.hunger[eid] <= HUNGER_RESUME_AT
    && Needs.thirst[eid] <= THIRST_RESUME_AT
    && Needs.fatigue[eid] <= FATIGUE_RESUME_AT;
}

function canSetOut(world: SimulationWorld, eid: number, id: string): boolean {
  return Lifecycle.state[eid] !== DEAD
    && Personality.ambition[eid] >= QUEST_AMBITION
    && !world.quests.has(id)
    && (world.questCooldowns.get(id) ?? 0) <= world.elapsedSeconds
    && quiet(eid);
}

// A camp at least QUEST_MIN_STEPS walking steps away, picked from the world
// seed, the character and the tick. Missing when no camp is that far and reachable.
function chooseDestination(world: SimulationWorld, eid: number, id: string): { x: number; y: number } | undefined {
  const { width } = world.map;
  const start = tileOf(world, eid);
  const startIndex = start.y * width + start.x;
  const distances = routesToward(world.map, (index) => index === startIndex);
  const candidates: number[] = [];

  for (let index = 0; index < world.map.tiles.length; index++) {
    if (world.map.tiles[index] !== CAMP) continue;

    const route = distances[index];

    if (route && route.distance >= QUEST_MIN_STEPS) candidates.push(index);
  }

  if (candidates.length === 0) return undefined;

  const random = createRandom(hashOf(world.seed ^ QUEST_SALT, `${id}@${world.tick}`));
  const chosen = candidates[Math.floor(random() * candidates.length)]!;

  return { x: chosen % width, y: Math.floor(chosen / width) };
}

export function startQuest(world: SimulationWorld, eid: number, id: string, destination: { x: number; y: number }): QuestRecord {
  const expiresAt = world.elapsedSeconds + QUEST_LIMIT_SECONDS;
  const event = recordLifecycleEvent(world, 'quest.started', id, { x: Position.x[eid], y: Position.y[eid] }, (eventId) => ({
    questId: eventId,
    kind: 'journey',
    destination: { ...destination },
    expiresAt,
  }));
  const quest: QuestRecord = {
    questId: event.eventId,
    characterId: id,
    kind: 'journey',
    x: destination.x,
    y: destination.y,
    startedAt: world.elapsedSeconds,
    expiresAt,
  };

  world.quests.set(id, quest);
  return quest;
}

function endQuest(world: SimulationWorld, quest: QuestRecord): void {
  world.quests.delete(quest.characterId);
  world.questCooldowns.set(quest.characterId, world.elapsedSeconds + QUEST_REST_SECONDS);
}

function abandonQuest(world: SimulationWorld, eid: number, quest: QuestRecord, reason: QuestAbandonReason): void {
  recordLifecycleEvent(world, 'quest.abandoned', quest.characterId, { x: Position.x[eid], y: Position.y[eid] }, () => ({
    questId: quest.questId,
    kind: quest.kind,
    destination: { x: quest.x, y: quest.y },
    reason,
  }));
  endQuest(world, quest);
}

// Chosen from the world seed and the quest, so a replay meets the same thing.
export function encounterFor(seed: number, questId: string): { encounter: EncounterKind; item?: ItemId; quantity?: number } {
  const random = createRandom(hashOf(seed ^ ENCOUNTER_SALT, questId));
  const encounter = ENCOUNTER_KINDS[Math.floor(random() * ENCOUNTER_KINDS.length)]!;

  if (encounter === 'traveller') return { encounter };

  return { encounter, item: ITEM_IDS[Math.floor(random() * ITEM_IDS.length)]!, quantity: CACHE_QUANTITY };
}

function completeQuest(world: SimulationWorld, eid: number, quest: QuestRecord): void {
  const location = { x: Position.x[eid], y: Position.y[eid] };

  recordLifecycleEvent(world, 'quest.completed', quest.characterId, location, () => ({
    questId: quest.questId,
    kind: quest.kind,
    destination: { x: quest.x, y: quest.y },
  }));

  const found = encounterFor(world.seed, quest.questId);

  if (found.encounter === 'cache') {
    grantItem(world, quest.characterId, found.item!, found.quantity!);
  } else {
    Needs.hunger[eid] = Math.min(Needs.hunger[eid], HUNGER_RECOVERED_AT);
    Needs.thirst[eid] = Math.min(Needs.thirst[eid], THIRST_RECOVERED_AT);
  }

  recordLifecycleEvent(world, 'character.encountered', quest.characterId, location, () => ({
    questId: quest.questId,
    ...found,
  }));
  endQuest(world, quest);
}

// Runs after movement, so arriving on the camp tile ends the journey on the
// tick they step onto it. Death or the time limit abandons it.
export function updateQuests(world: SimulationWorld, deltaSeconds: number): void {
  for (const quest of [...world.quests.values()]) {
    const eid = world.entityIds.get(quest.characterId);

    if (eid === undefined) {
      world.quests.delete(quest.characterId);
      continue;
    }

    const tile = tileOf(world, eid);

    if (Lifecycle.state[eid] === DEAD) abandonQuest(world, eid, quest, 'died');
    else if (tile.x === quest.x && tile.y === quest.y) completeQuest(world, eid, quest);
    else if (world.elapsedSeconds >= quest.expiresAt) abandonQuest(world, eid, quest, 'expired');
  }

  const ticksPerCheck = Math.max(1, Math.round(QUEST_CHECK_SECONDS / deltaSeconds));

  if (world.tick % ticksPerCheck !== 0) return;

  let started = 0;

  for (const eid of query(world.ecs, [Identity, Position, Lifecycle, Needs, Personality])) {
    if (started >= QUEST_STARTS_PER_CHECK) break;

    const id = Identity.id[eid];

    if (!canSetOut(world, eid, id)) continue;

    const destination = chooseDestination(world, eid, id);
    started++;

    // Nowhere far enough to go waits out the same rest as a journey.
    if (!destination) {
      world.questCooldowns.set(id, world.elapsedSeconds + QUEST_REST_SECONDS);
      continue;
    }

    startQuest(world, eid, id, destination);
  }
}
