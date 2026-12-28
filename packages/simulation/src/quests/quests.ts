import { query } from 'bitecs';

import {
  ENCOUNTER_KINDS,
  EXPEDITIONS,
  EXPEDITION_DIFFICULTY_RULES,
  EXPEDITION_TALES,
  ITEM_IDS,
  LIFECYCLE_STATES,
  SMALL_QUEST_KINDS,
  TERRAIN_TYPES,
  copyExpeditionPlan,
  expeditionAssignmentError,
  expeditionRewards,
} from '@simsand/shared';
import type {
  AssignableQuestKind,
  ExpeditionAssignment,
  ExpeditionPlan,
  CommandIssuer,
  ExpeditionOutcome,
  ExpeditionTale,
  CommandRejectionReason,
  EncounterKind,
  ItemId,
  LifecycleLogEvent,
  QuestAbandonReason,
  QuestKind,
  QuestRecord,
  SmallQuestKind,
} from '@simsand/shared';

import { followHauler } from '../burial/burial.js';
import { Identity } from '../components/identity.js';
import { Lifecycle } from '../components/lifecycle.js';
import { Needs } from '../components/needs.js';
import { Personality } from '../components/personality.js';
import { Position } from '../components/position.js';
import { routeToTile, routesToward } from '../core/map.js';
import type { TerrainRoute, WorldMap } from '../core/map.js';
import { createRandom } from '../core/random.js';
import type { SimulationWorld } from '../core/world.js';
import { clearInventory, grantItem, inventoryFor, spendItem } from '../economy/inventory.js';
import { Profession } from '../components/profession.js';
import { isSkilled } from '../economy/skill.js';
import { chooseExpedition, rememberExpedition } from './expeditions.js';
import { applyEffect, isAway, isShunned } from '../effects/effects.js';
import { releaseShelter } from '../shelter/shelter.js';
import { nodeKey } from '../economy/nodes.js';
import { recordLifecycleEvent } from '../log/events.js';
import { pairKey } from '../social/relationships.js';
import { relationshipsFor } from '../history/records.js';
import { circadianAt } from '../circadian/circadian.js';
import { HUNGER_RECOVERED_AT, HUNGER_RESUME_AT, THIRST_RECOVERED_AT, THIRST_RESUME_AT } from '../systems/needs.js';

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

// Small errands. Short and local: the walk is at most this many steps, and
// past the limit the errand is given up.
export const SMALL_QUEST_MIN_STEPS = 2;
export const SMALL_QUEST_MAX_STEPS = 30;
// Needs interrupt the walk, and a tired character stops to rest, so the limit
// leaves room for a meal, a drink and a rest on the way.
export const SMALL_QUEST_LIMIT_SECONDS = 360;
// After a small errand ends, whichever way, before the next quest of any kind.
export const SMALL_QUEST_REST_SECONDS = 300;
// Someone with nothing to do, or nobody to do it with, waits this long before
// the world looks for an errand for them again.
export const SMALL_QUEST_RETRY_SECONDS = 60;
// The world starts at most this many errands per check, and never has more
// than this share of the living out on one at once (at least one).
export const SMALL_QUEST_STARTS_PER_CHECK = 2;
export const SMALL_QUEST_ACTIVE_SHARE = 0.25;
// A greet or visit needs sociability, an exploration needs curiosity. Both are
// lower than the line for a journey.
export const SMALL_QUEST_TRAIT = 0.4;
// Candidates searched for a route before the nearest that works is taken.
const SMALL_QUEST_SEARCH = 6;
// What finishing an errand pays: one item and one renown.
export const SMALL_QUEST_REWARD_QUANTITY = 1;

const QUEST_SALT = 0x51ed270b;
const ENCOUNTER_SALT = 0x2545f491;
const SMALL_QUEST_SALT = 0x3f84d5b5;
const REWARD_SALT = 0x6c8e9cf5;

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

function tileIndexOf(world: SimulationWorld, tile: { x: number; y: number }): number {
  return tile.y * world.map.width + tile.x;
}

export function questFor(world: SimulationWorld, characterId: string): QuestRecord | undefined {
  return world.quests.get(characterId);
}

export function isSmallQuest(kind: QuestKind): kind is SmallQuestKind {
  return (SMALL_QUEST_KINDS as readonly string[]).includes(kind);
}

function livingEid(world: SimulationWorld, id: string): number | undefined {
  const eid = world.entityIds.get(id);

  if (eid === undefined || Lifecycle.state[eid] === DEAD) return undefined;
  if (isAway(world, id)) return undefined;

  return eid;
}

// Where a quest is leading right now. A person is where they stand this
// tick, anything else is the tile fixed when it began. Missing when the
// person is gone.
function questGoal(world: SimulationWorld, quest: QuestRecord): { x: number; y: number } | undefined {
  if (quest.targetId === undefined) return { x: quest.x, y: quest.y };

  const eid = livingEid(world, quest.targetId);

  return eid === undefined ? undefined : { x: Position.x[eid], y: Position.y[eid] };
}

// The tile the client draws a path to.
export function questDestinationOf(world: SimulationWorld, quest: QuestRecord): { x: number; y: number } {
  const goal = questGoal(world, quest);

  if (!goal) return { x: quest.x, y: quest.y };

  return {
    x: Math.min(world.map.width - 1, Math.max(0, Math.floor(goal.x))),
    y: Math.min(world.map.height - 1, Math.max(0, Math.floor(goal.y))),
  };
}

// The next step toward the quest. Missing when there is no quest, when they
// are standing on it, or when rock leaves no way through.
export function questRoute(world: SimulationWorld, eid: number, characterId: string): TerrainRoute | undefined {
  const quest = world.quests.get(characterId);

  if (!quest) return undefined;

  // Anywhere on the camp they came to explore is arriving.
  if (questSiteAt(world, eid, characterId)) return undefined;

  const goal = questGoal(world, quest);

  if (!goal) return undefined;

  const route = routeToTile(world.map, Position.x[eid], Position.y[eid], goal.x, goal.y);

  return route && route.distance > 0 ? route : undefined;
}

// A greet or visit's person, while they are alive. Whether they are beside
// the character is the action loop's question.
export function questMeetingTarget(world: SimulationWorld, characterId: string): string | undefined {
  const quest = world.quests.get(characterId);

  if (!quest || quest.targetId === undefined) return undefined;

  return livingEid(world, quest.targetId) === undefined ? undefined : quest.targetId;
}

// What a camp is: every connected camp tile is one site, so labouring at the
// next tile of the same camp is not a new place. A pile is its own tile.
const campSites = new WeakMap<WorldMap, Int32Array>();

function campSiteIndexes(map: WorldMap): Int32Array {
  let sites = campSites.get(map);

  if (sites) return sites;

  sites = new Int32Array(map.tiles.length).fill(-1);

  for (let start = 0; start < map.tiles.length; start++) {
    if (map.tiles[start] !== CAMP || sites[start] !== -1) continue;

    // The first tile met in reading order names the site, so it never moves.
    const stack = [start];

    sites[start] = start;

    while (stack.length > 0) {
      const index = stack.pop()!;
      const x = index % map.width;
      const y = Math.floor(index / map.width);

      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = x + dx;
        const ny = y + dy;

        if (nx < 0 || ny < 0 || nx >= map.width || ny >= map.height) continue;

        const next = ny * map.width + nx;

        if (map.tiles[next] !== CAMP || sites[next] !== -1) continue;

        sites[next] = start;
        stack.push(next);
      }
    }
  }

  campSites.set(map, sites);
  return sites;
}

// A tile's site, or undefined when labour there is not at a camp or a pile.
export function siteOf(world: SimulationWorld, tile: { x: number; y: number }): number | undefined {
  const index = tileIndexOf(world, tile);

  if (world.map.tiles[index] === CAMP) return campSiteIndexes(world.map)[index];
  if (world.nodes.has(nodeKey(world.map.width, tile.x, tile.y))) return index;

  return undefined;
}

// Whether the tile under them is a site the active exploration is about, and
// so what labour the quest wants there.
export function questSiteAt(world: SimulationWorld, eid: number, characterId: string): 'camp' | 'node' | undefined {
  const quest = world.quests.get(characterId);

  if (!quest || quest.kind !== 'explore') return undefined;

  const tile = tileOf(world, eid);
  const goalIndex = tileIndexOf(world, { x: quest.x, y: quest.y });

  if (world.map.tiles[goalIndex] === CAMP) {
    return world.map.tiles[tileIndexOf(world, tile)] === CAMP
      && campSiteIndexes(world.map)[tileIndexOf(world, tile)] === campSiteIndexes(world.map)[goalIndex]
      ? 'camp'
      : undefined;
  }

  return tile.x === quest.x && tile.y === quest.y ? 'node' : undefined;
}

function hasUsed(world: SimulationWorld, characterId: string, site: number): boolean {
  return world.usedSites.get(characterId)?.has(site) ?? false;
}

function markUsed(world: SimulationWorld, characterId: string, site: number): void {
  const used = world.usedSites.get(characterId);

  if (used) used.add(site);
  else world.usedSites.set(characterId, new Set([site]));
}

function quiet(world: SimulationWorld, eid: number): boolean {
  return Needs.hunger[eid] <= HUNGER_RESUME_AT
    && Needs.thirst[eid] <= THIRST_RESUME_AT
    && Needs.fatigue[eid] <= circadianAt(world.elapsedSeconds).fatigueQuietAt;
}

function bedtime(world: SimulationWorld): boolean {
  return circadianAt(world.elapsedSeconds).bedtime;
}

function canSetOut(world: SimulationWorld, eid: number, id: string): boolean {
  return Lifecycle.state[eid] !== DEAD
    && Personality.ambition[eid] >= QUEST_AMBITION
    && !world.quests.has(id)
    && !isShunned(world, id)
    && (world.questCooldowns.get(id) ?? 0) <= world.elapsedSeconds
    && quiet(world, eid)
    && !bedtime(world);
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

// What a small errand points at: a person, or a camp or pile site.
interface SmallTarget {
  x: number;
  y: number;
  targetId?: string;
}

// Others who are alive and reachable on foot within the errand's range, the
// nearest first. A target already beside them is not an errand.
function reachableOthers(
  world: SimulationWorld,
  eid: number,
  candidates: readonly string[],
): Array<{ id: string; steps: number }> {
  const reachable: Array<{ id: string; steps: number }> = [];

  for (const otherId of candidates) {
    if (reachable.length >= SMALL_QUEST_SEARCH) break;

    const other = livingEid(world, otherId);

    if (other === undefined) continue;

    const route = routeToTile(world.map, Position.x[eid], Position.y[eid], Position.x[other], Position.y[other]);

    if (!route || route.distance < SMALL_QUEST_MIN_STEPS || route.distance > SMALL_QUEST_MAX_STEPS) continue;

    reachable.push({ id: otherId, steps: route.distance });
  }

  return reachable;
}

function nearestFirst(world: SimulationWorld, eid: number, ids: readonly string[]): string[] {
  const near = (id: string): number => {
    const other = world.entityIds.get(id)!;

    return Math.hypot(Position.x[other] - Position.x[eid], Position.y[other] - Position.y[eid]);
  };

  return [...ids].sort((left, right) => near(left) - near(right) || (left < right ? -1 : left > right ? 1 : 0));
}

// Somebody they have never met, picked from the nearest few that can be walked
// to. Greeting them is the first meeting.
function pickGreet(world: SimulationWorld, eid: number, id: string): SmallTarget | undefined {
  const strangers: string[] = [];

  for (const other of query(world.ecs, [Identity, Lifecycle])) {
    const otherId = Identity.id[other];

    if (otherId === id || Lifecycle.state[other] === DEAD) continue;
    if (isAway(world, otherId) || isShunned(world, otherId)) continue;
    if (world.relationships.has(pairKey(id, otherId))) continue;

    strangers.push(otherId);
  }

  const reachable = reachableOthers(world, eid, nearestFirst(world, eid, strangers));

  if (reachable.length === 0) return undefined;

  const random = createRandom(hashOf(world.seed ^ SMALL_QUEST_SALT, `greet:${id}@${world.tick}`));
  const chosen = reachable[Math.floor(random() * reachable.length)]!;
  const other = world.entityIds.get(chosen.id)!;

  return { x: Math.floor(Position.x[other]), y: Math.floor(Position.y[other]), targetId: chosen.id };
}

// Somebody they know and have not seen in the longest while, who is not
// already beside them. Keep walks to whoever they have met most; this goes
// to whoever they have drifted from.
function pickVisit(world: SimulationWorld, eid: number, id: string): SmallTarget | undefined {
  const known = relationshipsFor(world, id)
    .filter((record) => record.meetings >= 1)
    .map((record) => ({ id: record.a === id ? record.b : record.a, lastTick: record.lastTick }))
    .sort((left, right) => left.lastTick - right.lastTick || (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
  const reachable = reachableOthers(world, eid, known.map((entry) => entry.id));

  if (reachable.length === 0) return undefined;

  const chosen = reachable[0]!;
  const other = world.entityIds.get(chosen.id)!;

  return { x: Math.floor(Position.x[other]), y: Math.floor(Position.y[other]), targetId: chosen.id };
}

// A camp or a pile they have never done labour at, within the errand's
// range. Piles waiting to return are not there to gather from.
function pickExplore(world: SimulationWorld, eid: number, id: string): SmallTarget | undefined {
  const { width } = world.map;
  const start = tileOf(world, eid);
  const startIndex = start.y * width + start.x;
  const distances = routesToward(world.map, (index) => index === startIndex);
  const candidates: number[] = [];

  for (let index = 0; index < world.map.tiles.length; index++) {
    const x = index % width;
    const y = Math.floor(index / width);
    const site = siteOf(world, { x, y });

    if (site === undefined || hasUsed(world, id, site)) continue;

    const route = distances[index];

    if (route && route.distance >= SMALL_QUEST_MIN_STEPS && route.distance <= SMALL_QUEST_MAX_STEPS) candidates.push(index);
  }

  if (candidates.length === 0) return undefined;

  const random = createRandom(hashOf(world.seed ^ SMALL_QUEST_SALT, `explore:${id}@${world.tick}`));
  const chosen = candidates[Math.floor(random() * candidates.length)]!;

  return { x: chosen % width, y: Math.floor(chosen / width) };
}

const PICKERS: Record<SmallQuestKind, (world: SimulationWorld, eid: number, id: string) => SmallTarget | undefined> = {
  greet: pickGreet,
  visit: pickVisit,
  explore: pickExplore,
};

// The order a character's kinds are tried in, from the world seed, the
// character and the tick.
function kindOrder(world: SimulationWorld, id: string, kinds: readonly SmallQuestKind[]): SmallQuestKind[] {
  const random = createRandom(hashOf(world.seed ^ SMALL_QUEST_SALT, `kinds:${id}@${world.tick}`));
  const order = [...kinds];

  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }

  return order;
}

// Starts the first of the kinds that has somewhere to go. The record is the
// one fact and the saved state; the fact names its person and who sent it.
function startSmallQuest(
  world: SimulationWorld,
  eid: number,
  id: string,
  kinds: readonly SmallQuestKind[],
  assignedBy?: CommandIssuer,
): { quest: QuestRecord; event: LifecycleLogEvent } | undefined {
  for (const kind of kindOrder(world, id, kinds)) {
    const target = PICKERS[kind](world, eid, id);

    if (!target) continue;

    const expiresAt = world.elapsedSeconds + SMALL_QUEST_LIMIT_SECONDS;
    const event = recordLifecycleEvent(world, 'quest.started', id, { x: Position.x[eid], y: Position.y[eid] }, (eventId) => ({
      questId: eventId,
      kind,
      destination: { x: target.x, y: target.y },
      expiresAt,
      ...(target.targetId === undefined ? {} : { target: target.targetId }),
      ...(assignedBy ? { assignedBy: { ...assignedBy } } : {}),
    }));
    const quest: QuestRecord = {
      questId: event.eventId,
      characterId: id,
      kind,
      x: target.x,
      y: target.y,
      ...(target.targetId === undefined ? {} : { targetId: target.targetId }),
      startedAt: world.elapsedSeconds,
      expiresAt,
    };

    world.quests.set(id, quest);
    return { quest, event };
  }

  return undefined;
}

function endQuest(world: SimulationWorld, quest: QuestRecord): void {
  world.quests.delete(quest.characterId);
  world.questCooldowns.set(
    quest.characterId,
    world.elapsedSeconds + (isSmallQuest(quest.kind) ? SMALL_QUEST_REST_SECONDS : QUEST_REST_SECONDS),
  );
}

function abandonQuest(world: SimulationWorld, eid: number, quest: QuestRecord, reason: QuestAbandonReason): void {
  recordLifecycleEvent(world, 'quest.abandoned', quest.characterId, { x: Position.x[eid], y: Position.y[eid] }, () => ({
    questId: quest.questId,
    kind: quest.kind,
    destination: { x: quest.x, y: quest.y },
    ...(quest.targetId === undefined ? {} : { target: quest.targetId }),
    ...(quest.expedition ? { expedition: { id: quest.expedition.id, difficulty: quest.expedition.difficulty } } : {}),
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

// What a small errand pays, chosen the same way so a replay is paid the same.
export function rewardFor(seed: number, questId: string): { item: ItemId; quantity: number } {
  const random = createRandom(hashOf(seed ^ REWARD_SALT, questId));

  return { item: ITEM_IDS[Math.floor(random() * ITEM_IDS.length)]!, quantity: SMALL_QUEST_REWARD_QUANTITY };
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

// A small errand paid in renown and one item. The fact carries both, so the
// feed can say why it mattered.
function completeSmallQuest(world: SimulationWorld, eid: number, quest: QuestRecord): void {
  const renown = (world.renown.get(quest.characterId) ?? 0) + 1;
  const reward = rewardFor(world.seed, quest.questId);

  world.renown.set(quest.characterId, renown);
  grantItem(world, quest.characterId, reward.item, reward.quantity);
  recordLifecycleEvent(world, 'quest.completed', quest.characterId, { x: Position.x[eid], y: Position.y[eid] }, () => ({
    questId: quest.questId,
    kind: quest.kind,
    destination: { x: quest.x, y: quest.y },
    ...(quest.targetId === undefined ? {} : { target: quest.targetId }),
    reward,
    renown,
  }));
  endQuest(world, quest);
}

// A meeting between two people just finished: any greet, comfort, keep,
// confide or bluff. It finishes a greet or a visit that is about the other
// person, for either of them.
export function noteMeeting(world: SimulationWorld, aId: string, bId: string): void {
  for (const [selfId, otherId] of [[aId, bId], [bId, aId]] as const) {
    const quest = world.quests.get(selfId);

    if (!quest || quest.targetId !== otherId || (quest.kind !== 'greet' && quest.kind !== 'visit')) continue;

    const eid = world.entityIds.get(selfId);

    if (eid !== undefined) completeSmallQuest(world, eid, quest);
  }
}

// Labour at a camp or pile just finished. The site is theirs from now on, and
// it finishes an exploration of that site.
export function noteLabour(world: SimulationWorld, eid: number, characterId: string): void {
  const site = siteOf(world, tileOf(world, eid));

  if (site === undefined) return;

  markUsed(world, characterId, site);

  const quest = world.quests.get(characterId);

  if (!quest || quest.kind !== 'explore') return;

  const goalSite = siteOf(world, { x: quest.x, y: quest.y });

  if (goalSite === site) completeSmallQuest(world, eid, quest);
}

// Whether the quest can still be finished: its person is alive, and its pile
// is still there to labour at.
function targetLost(world: SimulationWorld, quest: QuestRecord): boolean {
  if (quest.targetId !== undefined) return livingEid(world, quest.targetId) === undefined;
  if (quest.kind !== 'explore') return false;

  return siteOf(world, { x: quest.x, y: quest.y }) === undefined;
}

// Runs after movement, so arriving on the camp tile ends the journey on the
// tick they step onto it. Death or the time limit abandons it. A small errand
// finishes through the facts its action writes, so this only gives up on one.
function settleQuests(world: SimulationWorld): void {
  for (const quest of [...world.quests.values()]) {
    const eid = world.entityIds.get(quest.characterId);

    if (eid === undefined) {
      world.quests.delete(quest.characterId);
      continue;
    }

    if (Lifecycle.state[eid] === DEAD) {
      abandonQuest(world, eid, quest, 'died');
      continue;
    }

    if (quest.kind === 'expedition') {
      if (world.elapsedSeconds >= quest.expiresAt) returnFromExpedition(world, eid, quest);

      continue;
    }

    if (isSmallQuest(quest.kind)) {
      if (targetLost(world, quest)) abandonQuest(world, eid, quest, 'target_lost');
      else if (world.elapsedSeconds >= quest.expiresAt) abandonQuest(world, eid, quest, 'expired');

      continue;
    }

    const tile = tileOf(world, eid);

    if (tile.x === quest.x && tile.y === quest.y) completeQuest(world, eid, quest);
    else if (world.elapsedSeconds >= quest.expiresAt) abandonQuest(world, eid, quest, 'expired');
  }
}

function awayCount(world: SimulationWorld): number {
  let away = 0;

  for (const quest of world.quests.values()) {
    if (quest.kind === 'expedition') away++;
  }

  return away;
}

// One ambitious character leaves the village. They vanish from it until the
// stretch drawn for them is over.
function startExpeditions(world: SimulationWorld): void {
  if (bedtime(world)) return;

  const cap = Math.min(EXPEDITION_MAX_AWAY, Math.max(1, Math.floor(livingCount(world) * EXPEDITION_AWAY_SHARE)));

  if (awayCount(world) >= cap) return;

  for (const eid of query(world.ecs, [Identity, Position, Lifecycle, Needs, Personality])) {
    const id = Identity.id[eid];

    if (!canSetOut(world, eid, id)) continue;
    // Finish the burial before choosing to leave the village.
    if (world.hauling.has(id)) continue;

    depart(world, eid, id);
    return;
  }
}

function depart(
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
  const tales = EXPEDITION_TALES[outcome];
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

function returnFromExpedition(world: SimulationWorld, eid: number, quest: QuestRecord): void {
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

function activeSmallQuests(world: SimulationWorld): number {
  let active = 0;

  for (const quest of world.quests.values()) {
    if (isSmallQuest(quest.kind)) active++;
  }

  return active;
}

function livingCount(world: SimulationWorld): number {
  let living = 0;

  for (const eid of query(world.ecs, [Identity, Lifecycle])) {
    if (Lifecycle.state[eid] !== DEAD) living++;
  }

  return living;
}

// The kinds a character's temperament leads them to.
function kindsFor(eid: number): SmallQuestKind[] {
  const kinds: SmallQuestKind[] = [];

  if (Personality.sociability[eid] >= SMALL_QUEST_TRAIT) kinds.push('greet', 'visit');
  if (Personality.curiosity[eid] >= SMALL_QUEST_TRAIT) kinds.push('explore');

  return kinds;
}

function startSmallQuests(world: SimulationWorld): void {
  if (bedtime(world)) return;

  const cap = Math.max(1, Math.floor(livingCount(world) * SMALL_QUEST_ACTIVE_SHARE));
  let active = activeSmallQuests(world);
  let started = 0;
  const ready: Array<{ eid: number; id: string; order: number }> = [];

  for (const eid of query(world.ecs, [Identity, Position, Lifecycle, Needs, Personality])) {
    const id = Identity.id[eid];

    if (Lifecycle.state[eid] === DEAD || world.quests.has(id) || isShunned(world, id)) continue;
    if ((world.questCooldowns.get(id) ?? 0) > world.elapsedSeconds || !quiet(world, eid)) continue;
    if (kindsFor(eid).length === 0) continue;

    ready.push({ eid, id, order: hashOf(world.seed ^ SMALL_QUEST_SALT, `turn:${id}@${world.tick}`) });
  }

  // Who goes first comes from the seed and the tick, not from the order the
  // world happens to list its characters, so a restored world picks the same
  // people and nobody always goes first.
  ready.sort((left, right) => left.order - right.order || (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));

  for (const { eid, id } of ready) {
    if (started >= SMALL_QUEST_STARTS_PER_CHECK || active >= cap) break;

    started++;

    if (startSmallQuest(world, eid, id, kindsFor(eid))) active++;
    // Nothing to do or nobody to do it with waits a short while.
    else world.questCooldowns.set(id, world.elapsedSeconds + SMALL_QUEST_RETRY_SECONDS);
  }
}

export type AssignQuestOutcome =
  | { status: 'applied'; quest: QuestRecord; event: LifecycleLogEvent }
  | { status: 'rejected'; reason: CommandRejectionReason; message: string };

// An admin or the streamer sends one character on a small errand or an
// expedition. The trait gate and the world's caps do not apply, but a busy,
// resting or dead character is refused, and a small errand with nowhere to
// go is refused.
export function assignQuest(
  world: SimulationWorld,
  characterId: string,
  kind: AssignableQuestKind | undefined,
  issuer: CommandIssuer,
  custom?: ExpeditionAssignment,
): AssignQuestOutcome {
  if (custom !== undefined) {
    if (kind !== 'expedition') {
      return { status: 'rejected', reason: 'invalid_command', message: 'Expedition parameters require an expedition' };
    }

    const error = expeditionAssignmentError(custom);

    if (error) return { status: 'rejected', reason: 'invalid_command', message: error };
  }

  const eid = world.entityIds.get(characterId);

  if (eid === undefined) {
    return { status: 'rejected', reason: 'character_not_found', message: `Character ${characterId} does not exist` };
  }

  if (Lifecycle.state[eid] === DEAD) {
    return { status: 'rejected', reason: 'character_dead', message: `Character ${characterId} is dead` };
  }

  if (world.quests.has(characterId)) {
    return { status: 'rejected', reason: 'quest_active', message: `Character ${characterId} is already on a quest` };
  }

  if (bedtime(world)) {
    return { status: 'rejected', reason: 'night', message: `Character ${characterId} cannot start a quest at night` };
  }

  const restUntil = world.questCooldowns.get(characterId) ?? 0;

  if (restUntil > world.elapsedSeconds) {
    const seconds = Math.ceil(restUntil - world.elapsedSeconds);

    return { status: 'rejected', reason: 'on_cooldown', message: `Character ${characterId} is resting from a quest for ${seconds}s` };
  }

  if (kind === 'expedition') {
    return { status: 'applied', ...depart(world, eid, characterId, issuer, custom) };
  }

  const started = startSmallQuest(world, eid, characterId, kind ? [kind] : SMALL_QUEST_KINDS, issuer);

  if (!started) {
    return {
      status: 'rejected',
      reason: 'no_quest_target',
      message: kind ? `Character ${characterId} has no ${kind} errand to go on` : `Character ${characterId} has no errand to go on`,
    };
  }

  return { status: 'applied', ...started };
}

// Runs after movement.
export function updateQuests(world: SimulationWorld, deltaSeconds: number): void {
  settleQuests(world);

  const ticksPerCheck = Math.max(1, Math.round(QUEST_CHECK_SECONDS / deltaSeconds));

  if (world.tick % ticksPerCheck !== 0) return;

  // Expeditions look first, so the small errands never take a slot before one
  // is offered.
  startExpeditions(world);
  startSmallQuests(world);
}
