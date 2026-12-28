import { query } from 'bitecs';

import { ACTION_IDS, ACTION_OUTCOMES, LIFECYCLE_STATES } from '@simsand/shared';
import type { ActionCooldowns, ActionEnding, ActionId, ActionResult, ProfessionId } from '@simsand/shared';

import type { SimulationWorld } from '../core/world.js';

import { Identity } from '../components/identity.js';
import { Action } from '../components/action.js';
import { Condition } from '../components/condition.js';
import { Lifecycle } from '../components/lifecycle.js';
import { Needs } from '../components/needs.js';
import { Personality } from '../components/personality.js';
import { Position } from '../components/position.js';
import { Profession } from '../components/profession.js';
import { burialRoute, carriedCorpseId, hasBurialSite, haulerOf, standingOnBurial } from '../burial/burial.js';
import { getTile, nearestTerrainTile, routeToTile } from '../core/map.js';
import { CAMP_YIELD, CRAFT_INPUT, FOOD_PRICE, MEAL_ITEM, heldQuantity } from '../economy/inventory.js';
import { firstHeldItem, knownHolderId, lootRoute, lootableCorpseId, stackRoute } from '../economy/stacks.js';
import { nearestNodeTile, nodeAt } from '../economy/nodes.js';
import { recordActionEnding } from '../log/events.js';
import { adjacentCorpseId, adjacentLivingId, buildCorpseOccupancy, buildOccupancy, deadNeighbors, isAdjacentDead, isAdjacentLiving, livingNeighbors, mostDistressedNeighbor, sociableNeighbors } from '../social/presence.js';
import { circadianAt } from '../circadian/circadian.js';
import { isAway, urgentLineFor } from '../effects/effects.js';
import { companionRoute, companyRoute } from '../social/companion.js';
import { corpseRoute } from '../social/corpses.js';
import { gatheringRoute, hasOpenGathering, openPyre } from '../gatherings/gatherings.js';
import {
  claimShelter,
  nearestFreeShelterTile,
  ownedShelterTile,
  ownsShelter,
  releaseShelter,
  usableShelterAt,
} from '../shelter/shelter.js';
import { careDistress } from '../social/beliefs.js';
import { knownRecipientId, recipientRoute } from '../social/provision.js';
import { knownNeighborId, trustedNeighborId } from '../social/relationships.js';
import { questMeetingTarget, questRoute, questSiteAt } from '../quests/quests.js';
import type { TerrainRoute } from '../core/map.js';
import { steerAlong, steerToward } from './movement.js';
import { createRandom } from '../core/random.js';
import {
  FATIGUE_RECOVERED_AT,
  FATIGUE_REST_AT,
  HUNGER_RECOVERED_AT,
  HUNGER_RESUME_AT,
  THIRST_RECOVERED_AT,
  THIRST_RESUME_AT,
} from './needs.js';

const DEAD = LIFECYCLE_STATES.indexOf('dead');

// Long enough that a character does not flicker between idle and move,
// short enough that the choice is visible.
export const MIN_ACTION_SECONDS = 5;

// An interrupted action sits out about as long as a recovery takes to matter,
// so thirst cannot yank someone off a meal and straight back again.
export const ACTION_COOLDOWN_SECONDS = 20;

// Everything done with someone beside them. Finishing any of these sets
// all of them aside for a while, so two people who know each other do not
// cycle through greet, confide, bluff and keep and go back to their day.
export const SOCIAL_ACTIONS: readonly ActionId[] = ['greet', 'comfort', 'keep', 'confide', 'bluff', 'give', 'buy', 'bring'];
export const SOCIAL_COOLDOWN_SECONDS = 30;

// Burning a body. Completing sets a short cooldown so one host does not
// immediately chain the next pyre.
export const RITE_COOLDOWN_SECONDS = 30;

// How much an adjacent corpse dampens idle, social and labour scores. Not a
// fourth need: comfortable() still ignores it so rites can start.
export const CORPSE_DISCOMFORT = 0.5;

// Small enough that a pressing need still wins, large enough to break a tie
// between two characters who otherwise want the same thing. Stable per
// character, from its own salt, so it never shifts the profile.
export const ACTION_BIAS = 0.05;
const ACTION_BIAS_SALT = 0x27d4eb2f;

// Jobs that share a score. When more than one can start, the earlier one
// runs, whatever the bias. The group still competes with other actions
// at the score and bias of the job it picked. Work, gather and craft also
// share a score; a profession orders those. Food in hand for someone hungry
// is preferred to comforting them.
export const ACTION_PREFERENCES: readonly (readonly ActionId[])[] = [
  ['dine', 'eat'],
  ['bring', 'comfort'],
];

// The order in which each profession takes up labour. A worker stays at a
// camp. A gatherer stays with the piles. A crafter gathers material and
// carries it to a camp.
export const PROFESSION_LABOUR: Readonly<Record<ProfessionId, readonly ActionId[]>> = {
  worker: ['work', 'craft', 'gather'],
  gatherer: ['gather', 'craft', 'work'],
  crafter: ['craft', 'gather', 'work'],
};

// Everyone has some drive to labour, and industriousness adds the rest.
export const LABOUR_BASE = 0.5;

// Added to the one action a small quest is waiting on, so that action beats
// every other at its score once the character is where it can happen: a greet
// beside the person they set out to meet, or labour at the site they came to
// explore. Needs still win, because a quest action is not ready until they
// are quiet.
export const QUEST_FOCUS_BOOST = 1;

// Idle and move fill time nothing else wants. Weighted down so a job or
// company scores above them unless the character is lazy, or unsociable,
// and strongly curious or incurious.
export const WANDER_WEIGHT = 0.75;

export function emptyCooldowns(): ActionCooldowns {
  const cooldowns = {} as ActionCooldowns;

  for (const id of ACTION_IDS) {
    cooldowns[id] = 0;
  }

  return cooldowns;
}

function emptyAvailability(): Record<ActionId, boolean> {
  const available = {} as Record<ActionId, boolean>;

  for (const id of ACTION_IDS) {
    available[id] = false;
  }

  return available;
}

interface NeedState {
  hunger: number;
  thirst: number;
  fatigue: number;
  curiosity: number;
  industriousness: number;
  sociability: number;
  empathy: number;
  loyalty: number;
  honesty: number;
  greed: number;
  ambition: number;
  alive: boolean;
  onWater: boolean;
  onCamp: boolean;
  // Standing on a free shelter spot, or one this sleeper already claimed.
  onShelter: boolean;
  // This character currently claims a shelter tile.
  ownsShelter: boolean;
  // Post-wake linger in the building: stay put for local social.
  lingering: boolean;
  // False when the shared route has no tile of that kind to walk to.
  canReachWater: boolean;
  canReachLand: boolean;
  canReachCamp: boolean;
  canReachNode: boolean;
  // An unoccupied shelter spot with a route to it, or the bed this sleeper still holds.
  canReachShelter: boolean;
  // Fatigue above this seeks and starts rest. Day uses the high line; night the old resume line.
  restAt: number;
  // Fatigue at or below this is quiet enough for labour, social actions, and quests.
  fatigueQuietAt: number;
  // Dusk or night: sleep holds until dawn, and a claimed bed stays held across a need trip.
  bedtime: boolean;
  // Someone they have met, alive and elsewhere, with a route to them.
  canReachCompanion: boolean;
  // Anyone living they can walk to. Loneliness uses this when nobody is beside them.
  canReachCompany: boolean;
  // Highest renown among sociable neighbours. Zero when nobody renowned is beside them.
  neighborRenown: number;
  // Someone they have met who wants food, beside them or elsewhere with a route.
  hasRecipientNeighbor: boolean;
  canReachRecipient: boolean;
  // A quest under way, with a route to where it leads.
  canReachQuest: boolean;
  // A greet or visit's person is beside them.
  questMeeting: boolean;
  // They stand at the site an exploration is about, and which labour it wants.
  questSite: 'camp' | 'node' | undefined;
  hasNeighbor: boolean;
  hasKnownNeighbor: boolean;
  // A dead body on the same or neighbouring tile.
  hasCorpseNeighbor: boolean;
  // A dead body elsewhere with a route to it.
  canReachCorpse: boolean;
  // An open gathering (pyre) elsewhere with a route to its focus.
  canReachGathering: boolean;
  // True when they are holding something they can hand over.
  canGive: boolean;
  canPay: boolean;
  // Food held by the known neighbour they would buy from. Zero when there is none.
  neighborFood: number;
  // A known living holder of food elsewhere, with a route to that stack.
  canReachSeller: boolean;
  // A body beside them that still holds a stack.
  hasLootNeighbor: boolean;
  // A body elsewhere that still holds a stack, with a route to it.
  canReachLoot: boolean;
  // The loot target is still a body beside them with a stack.
  lootAdjacent: boolean;
  // Carrying a body toward the burial ground.
  carrying: boolean;
  // A burial ground exists and can be reached.
  canReachBurial: boolean;
  // Standing on the burial ground.
  onBurial: boolean;
  // A burial ground exists on this map.
  hasBurial: boolean;
  // The body beside them is already being carried by someone else.
  corpseHauled: boolean;
  heldMaterial: number;
  heldFood: number;
  // Quantity of the pile on the tile under them. Zero when there is none.
  nodeStock: number;
  targetAdjacent: boolean;
  // The bury/burn target is still a body beside them.
  corpseAdjacent: boolean;
  // Highest need of a living neighbour, or of the character already chosen.
  neighborDistress: number;
  targetDistress: number;
  // 0 elsewhere; CORPSE_DISCOMFORT when a body is beside them.
  corpseDiscomfort: number;
  // The character's seeded bias, read when deciding a walk.
  bias: Record<ActionId, number>;
  // Their profession's order for work, gather and craft.
  labour: readonly ActionId[];
  // The need level at which a need interrupts them. An effect moves it.
  urgentAt: number;
}

function labourPreference(state: NeedState): number {
  return LABOUR_BASE + (1 - LABOUR_BASE) * state.industriousness;
}

function movePreference(state: NeedState): number {
  return WANDER_WEIGHT * state.curiosity;
}

function idlePreference(state: NeedState): number {
  return WANDER_WEIGHT * (1 - state.curiosity);
}

function comfort(state: NeedState): number {
  return 1 - Math.max(state.hunger, state.thirst, state.fatigue);
}

// Idle, social and labour read this so a nearby body pulls scores down.
// Rites use empathy alone and are not dampened by the corpse they clear.
// A small pull toward a renowned neighbour. Personality still decides the verb.
function renownPull(state: NeedState): number {
  return Math.min(0.05, Math.max(0, state.neighborRenown) * 0.01);
}

function socialScore(state: NeedState, preference: number): number {
  return preference * ambient(state) + renownPull(state);
}

function ambient(state: NeedState): number {
  return comfort(state) * (1 - state.corpseDiscomfort);
}

function comfortable(state: NeedState): boolean {
  return state.hunger <= HUNGER_RESUME_AT
    && state.thirst <= THIRST_RESUME_AT
    && state.fatigue <= state.fatigueQuietAt;
}

function stands(state: NeedState): boolean {
  if (state.onWater) return !state.canReachLand && state.thirst <= THIRST_RESUME_AT;
  if (state.thirst > THIRST_RESUME_AT && state.canReachWater) return false;
  if (seeksShelter(state)) return false;
  if (journeying(state)) return false;
  // Freshly awake in the building: hold still so neighbours can socialise.
  if (state.lingering) return true;
  if (seeksRecipient(state)) return false;
  if (seeksSeller(state)) return false;
  if (seeksGathering(state)) return false;
  if (seeksCorpse(state)) return false;
  if (seeksLoot(state)) return false;
  if (seeksHaul(state)) return false;
  if (seeksBurial(state)) return false;
  if (labourTarget(state) !== undefined) return false;
  if (seeksCompanion(state)) return false;
  if (seeksCompany(state)) return false;

  return true;
}

// Fatigue wants rest and a free shelter spot is elsewhere. Outdoor fallback
// applies only when no free spot can be reached.
function seeksShelter(state: NeedState): boolean {
  if (state.onShelter || !state.canReachShelter) return false;
  // A held bed is walked back to after a night meal or drink, even if fatigue already recovered.
  if (state.ownsShelter && state.bedtime) return true;
  if (state.fatigue <= state.restAt) return false;

  return true;
}

// Night rest has to beat wander once the other needs are quiet, otherwise a
// sleeper with fatigue just over the night line idles in the building.
const NIGHT_REST_SCORE = 0.76;

function restScore(state: NeedState): number {
  const quietOthers = state.hunger <= HUNGER_RESUME_AT && state.thirst <= THIRST_RESUME_AT;

  if (state.bedtime && quietOthers && (state.fatigue > state.restAt || state.ownsShelter)) {
    return Math.max(state.fatigue, NIGHT_REST_SCORE);
  }

  return state.fatigue;
}

// Ambition already chose to set out. While their needs are quiet they walk
// on, and do not settle into labour or company along the way.
function journeying(state: NeedState): boolean {
  return comfortable(state) && state.canReachQuest && !(state.carrying && state.canReachBurial);
}

// A carrier finishes the burial before returning to labour, company or a quest.
// Needs and the rest that follows them still come first.
function deliveringBody(state: NeedState): boolean {
  return state.alive && state.carrying && comfortable(state) && state.canReachBurial
    && !state.lingering && !seeksShelter(state);
}

// A walk is decided with the seeded bias, the same way the choice on arrival
// is, so a character only walks somewhere to do what they would then choose.
function biasedScore(state: NeedState, action: ActionId, preference: number): number {
  return preference * comfort(state) + state.bias[action];
}

function outranksWander(state: NeedState, action: ActionId, preference: number): boolean {
  const score = biasedScore(state, action, preference);

  return score >= biasedScore(state, 'move', movePreference(state))
    && score >= biasedScore(state, 'idle', idlePreference(state));
}

interface LabourPlan {
  job: ActionId;
  here: boolean;
}

// The first job in their profession's order that can happen where they
// stand, or at a camp or pile they can reach. Distance does not decide it.
// Craft needs material in hand. Missing when no job can happen anywhere.
function labourPlan(state: NeedState): LabourPlan | undefined {
  // An exploration is about this site, so the job done here is the one the
  // site allows, whatever the profession would rather do.
  if (state.questSite) return { job: state.questSite === 'node' ? 'gather' : 'work', here: true };

  for (const job of state.labour) {
    if (job === 'gather') {
      if (state.nodeStock > 0) return { job, here: true };
      if (state.canReachNode) return { job, here: false };
      continue;
    }

    if (job === 'craft' && state.heldMaterial < 1) continue;
    if (state.onCamp) return { job, here: true };
    if (state.canReachCamp) return { job, here: false };
  }

  return undefined;
}

// Only the planned job can start, so a gatherer passing a camp keeps
// walking to the pile.
function plannedHere(state: NeedState, job: ActionId): boolean {
  if (journeying(state) || deliveringBody(state)) return false;

  const plan = labourPlan(state);

  return plan !== undefined && plan.here && plan.job === job;
}

function labouringHere(state: NeedState): boolean {
  if (!comfortable(state) || journeying(state) || deliveringBody(state)) return false;

  const plan = labourPlan(state);

  return plan !== undefined && plan.here && outranksWander(state, plan.job, labourPreference(state));
}

// Beside someone they know, with company preferred to wandering. The walk
// that brought them here ends.
function keepingHere(state: NeedState): boolean {
  return comfortable(state) && !journeying(state) && !deliveringBody(state) && state.hasKnownNeighbor && outranksWander(state, 'keep', state.loyalty);
}

// Beside someone they know who wants food, with food in hand and bringing it
// preferred to wandering. The walk that brought them here ends.
function bringingHere(state: NeedState): boolean {
  return comfortable(state) && !deliveringBody(state) && state.heldFood >= 1 && state.hasRecipientNeighbor
    && outranksWander(state, 'bring', state.empathy);
}

// Beside a body, with a burn preferred to wandering. The walk that brought
// them here ends.
function burningHere(state: NeedState): boolean {
  return comfortable(state) && !state.carrying && state.hasCorpseNeighbor && outranksWander(state, 'burn', state.empathy);
}

// Beside a body that still holds something, with loot preferred to wandering.
function lootingHere(state: NeedState): boolean {
  return comfortable(state) && !state.carrying && state.hasLootNeighbor && outranksWander(state, 'loot', state.greed);
}

function haulingHere(state: NeedState): boolean {
  return comfortable(state) && state.hasCorpseNeighbor && state.hasBurial && !state.carrying
    && !state.corpseHauled && outranksWander(state, 'haul', state.industriousness)
    && biasedScore(state, 'haul', state.industriousness) > biasedScore(state, 'burn', state.empathy);
}

function buryingHere(state: NeedState): boolean {
  return comfortable(state) && state.carrying && state.onBurial;
}

// Goods enough to pay, nobody beside them selling food, and a known holder
// elsewhere. Labour that scores at least as high takes the walk.
function seeksSeller(state: NeedState): boolean {
  if (state.lingering) return false;
  if (!comfortable(state) || !state.canPay || state.neighborFood >= 1 || !state.canReachSeller) return false;
  if (journeying(state) || seeksRecipient(state)) return false;
  if (!outranksWander(state, 'buy', state.greed)) return false;

  if (labourTarget(state) === undefined) return true;

  return biasedScore(state, 'buy', state.greed) > biasedScore(state, labourPlan(state)!.job, labourPreference(state));
}

// Food in hand, nobody beside them who wants it, and someone they know
// elsewhere who does. Labour that scores at least as high takes the walk.
function seeksRecipient(state: NeedState): boolean {
  if (state.lingering) return false;
  if (!comfortable(state) || state.heldFood < 1 || state.hasRecipientNeighbor || !state.canReachRecipient) return false;
  if (!outranksWander(state, 'bring', state.empathy)) return false;

  if (labourTarget(state) === undefined) return true;

  return biasedScore(state, 'bring', state.empathy) > biasedScore(state, labourPlan(state)!.job, labourPreference(state));
}

// An open pyre elsewhere. Every quiet villager walks toward it; need care and
// journeys still win. Beats labour and companion so funerals gather.
function seeksGathering(state: NeedState): boolean {
  if (state.lingering) return false;
  if (!comfortable(state) || !state.canReachGathering) return false;
  if (journeying(state) || seeksRecipient(state)) return false;

  return true;
}

// No open pyre: an empathetic character walks to a body to start one.
// A journey or food to bring comes first; labour that scores higher wins.
function seeksCorpse(state: NeedState): boolean {
  if (state.lingering) return false;
  if (!comfortable(state) || state.hasCorpseNeighbor || !state.canReachCorpse) return false;
  if (journeying(state) || seeksRecipient(state) || seeksGathering(state)) return false;
  if (!outranksWander(state, 'burn', state.empathy)) return false;

  if (labourTarget(state) === undefined) return true;

  return biasedScore(state, 'burn', state.empathy) > biasedScore(state, labourPlan(state)!.job, labourPreference(state));
}

// A greedy character walks to a body that still holds a stack. A pyre comes
// first, so an empathetic villager still burns rather than loots.
function seeksLoot(state: NeedState): boolean {
  if (state.lingering) return false;
  if (!comfortable(state) || state.carrying || state.hasLootNeighbor || !state.canReachLoot) return false;
  if (journeying(state) || seeksRecipient(state) || seeksGathering(state) || seeksCorpse(state)) return false;
  if (!outranksWander(state, 'loot', state.greed)) return false;

  if (labourTarget(state) === undefined) return true;

  return biasedScore(state, 'loot', state.greed) > biasedScore(state, labourPlan(state)!.job, labourPreference(state));
}

// An industrious character walks to a body to carry it to burial, when that
// beats burning it in place. A pyre or loot walk comes first only when those
// already won.
function seeksHaul(state: NeedState): boolean {
  if (state.lingering) return false;
  if (!comfortable(state) || state.carrying || state.hasCorpseNeighbor || !state.canReachCorpse) return false;
  if (!state.hasBurial || !state.canReachBurial) return false;
  if (journeying(state) || seeksRecipient(state) || seeksGathering(state) || seeksCorpse(state) || seeksLoot(state)) return false;
  if (!outranksWander(state, 'haul', state.industriousness)) return false;
  if (biasedScore(state, 'haul', state.industriousness) <= biasedScore(state, 'burn', state.empathy)) return false;

  if (labourTarget(state) === undefined) return true;

  return biasedScore(state, 'haul', state.industriousness) > biasedScore(state, labourPlan(state)!.job, labourPreference(state));
}

// Carrying a body: walk to the burial ground. Needs still win.
function seeksBurial(state: NeedState): boolean {
  if (state.lingering) return false;
  if (!comfortable(state) || !state.carrying || state.onBurial || !state.canReachBurial) return false;
  if (journeying(state)) return false;

  return true;
}

// Nobody they know is beside them, and company outranks wandering. Labour
// that scores at least as high takes the walk instead, and a journey, food
// to bring, or a pyre comes first.
function seeksCompanion(state: NeedState): boolean {
  if (state.lingering) return false;
  if (!comfortable(state) || state.hasKnownNeighbor || !state.canReachCompanion) return false;
  if (journeying(state) || seeksRecipient(state) || seeksGathering(state) || seeksCorpse(state) || seeksLoot(state) || seeksHaul(state) || seeksBurial(state)) return false;
  if (!outranksWander(state, 'keep', state.loyalty)) return false;

  if (labourTarget(state) === undefined) return true;

  return biasedScore(state, 'keep', state.loyalty) > biasedScore(state, labourPlan(state)!.job, labourPreference(state));
}

// Quiet and alone. Sociability walks them toward the nearest person, known or
// not. A known companion, food to bring, a journey, or a pyre comes first.
function seeksCompany(state: NeedState): boolean {
  if (state.lingering) return false;
  if (!comfortable(state) || state.hasNeighbor || !state.canReachCompany) return false;
  if (journeying(state) || seeksRecipient(state) || seeksGathering(state) || seeksCorpse(state) || seeksLoot(state) || seeksHaul(state) || seeksBurial(state) || seeksCompanion(state)) {
    return false;
  }
  if (!outranksWander(state, 'greet', state.sociability)) return false;

  if (labourTarget(state) === undefined) return true;

  return biasedScore(state, 'greet', state.sociability) > biasedScore(state, labourPlan(state)!.job, labourPreference(state));
}

// Where the planned job happens, when it is elsewhere and outranks wandering.
function labourTarget(state: NeedState): 'camp' | 'node' | undefined {
  if (state.lingering || !comfortable(state) || journeying(state)) return undefined;

  const plan = labourPlan(state);

  if (!plan || plan.here || !outranksWander(state, plan.job, labourPreference(state))) return undefined;

  return plan.job === 'gather' ? 'node' : 'camp';
}

interface ActionDefinition {
  id: ActionId;
  score: (state: NeedState) => number;
  // Idle stays available after death. Every other action requires a living
  // character whose cooldown for it has elapsed.
  requiresLife: boolean;
  ready: (state: NeedState) => boolean;
  // False ends the current commitment immediately. The minimum time does not
  // keep them in a place where the action cannot happen.
  holds: (state: NeedState) => boolean;
  // After the minimum commitment, keep going while this is true.
  sustain: (state: NeedState) => boolean;
  // At the urgent line, this need cuts off whatever else they are doing.
  urgent: (state: NeedState) => boolean;
  resting: boolean;
  eating: boolean;
  drinking: boolean;
  working: boolean;
  // Losing the other character ends the action as a failure, not a completion.
  losesTarget: boolean;
}

// Order is the tie break between different jobs: eat, then dine, then drink,
// then rest, then work, then gather, then craft, then burn, then loot, then haul, then bury, then bring, then
// comfort, then keep, then confide, then bluff, then greet, then give, then
// buy, then move, then idle. Jobs that share a score follow
// ACTION_PREFERENCES instead.
export const actionDefinitions: readonly ActionDefinition[] = [
  {
    id: 'eat',
    score: (state) => state.hunger,
    requiresLife: true,
    ready: (state) => !state.onWater && state.hunger > HUNGER_RESUME_AT,
    holds: (state) => !state.onWater,
    sustain: (state) => state.hunger > HUNGER_RECOVERED_AT,
    // A held meal is the urgent one while food is in hand.
    urgent: (state) => !state.onWater && state.hunger >= state.urgentAt && state.heldFood < 1,
    resting: false,
    eating: true,
    drinking: false,
    working: false,
    losesTarget: false,
  },
  {
    id: 'dine',
    // One food, then hunger is quiet. Preferred over the free meal.
    score: (state) => state.hunger,
    requiresLife: true,
    ready: (state) => !state.onWater && state.hunger > HUNGER_RESUME_AT && state.heldFood >= 1,
    holds: (state) => !state.onWater && state.heldFood >= 1,
    sustain: () => false,
    urgent: (state) => !state.onWater && state.hunger >= state.urgentAt && state.heldFood >= 1,
    resting: false,
    eating: true,
    drinking: false,
    working: false,
    losesTarget: false,
  },
  {
    id: 'drink',
    score: (state) => state.thirst,
    requiresLife: true,
    // Water is the only source on the map. A drink anywhere else cannot happen.
    ready: (state) => state.onWater && state.thirst > THIRST_RESUME_AT,
    holds: (state) => state.onWater,
    sustain: (state) => state.thirst > THIRST_RECOVERED_AT,
    urgent: (state) => state.onWater && state.thirst >= state.urgentAt,
    resting: false,
    eating: false,
    drinking: true,
    working: false,
    losesTarget: false,
  },
  {
    id: 'rest',
    score: (state) => restScore(state),
    requiresLife: true,
    // Prefer a free shelter spot. If none are reachable, rest on any land
    // (no outdoor penalty yet). A held night bed can be resumed after a need trip.
    ready: (state) => !state.onWater
      && (state.fatigue > state.restAt || (state.bedtime && state.ownsShelter))
      && (state.onShelter || !state.canReachShelter),
    // A claimed spot must stay underfoot; outdoor fallback only needs land.
    holds: (state) => !state.onWater && (state.ownsShelter ? state.onShelter : true),
    // Day naps end when fatigue recovers. Night sleep holds until dawn.
    sustain: (state) => state.fatigue > FATIGUE_RECOVERED_AT || state.bedtime,
    // Only urgent where rest can start. Otherwise an exhausted walk to shelter
    // is interrupted forever and move cools down without arriving.
    urgent: (state) => !state.onWater && state.fatigue >= state.urgentAt
      && (state.onShelter || !state.canReachShelter),
    resting: true,
    eating: false,
    drinking: false,
    working: false,
    losesTarget: false,
  },
  {
    id: 'work',
    score: (state) => labourPreference(state) * ambient(state) + (state.questSite ? QUEST_FOCUS_BOOST : 0),
    requiresLife: true,
    // A camp is the only workplace. The visit happens while every need is quiet.
    ready: (state) => state.onCamp && comfortable(state) && plannedHere(state, 'work'),
    holds: (state) => state.onCamp && comfortable(state),
    // An exploration needs one finished visit, not a long shift.
    sustain: (state) => state.onCamp && comfortable(state) && !state.questSite,
    urgent: () => false,
    resting: false,
    eating: false,
    drinking: false,
    working: true,
    losesTarget: false,
  },
  {
    id: 'gather',
    // Same preference as work. The pile has to be underfoot.
    score: (state) => labourPreference(state) * ambient(state) + (state.questSite ? QUEST_FOCUS_BOOST : 0),
    requiresLife: true,
    ready: (state) => state.nodeStock > 0 && comfortable(state) && plannedHere(state, 'gather'),
    holds: (state) => state.nodeStock > 0 && comfortable(state),
    sustain: (state) => state.nodeStock > 0 && comfortable(state) && !state.questSite,
    urgent: () => false,
    resting: false,
    eating: false,
    drinking: false,
    working: false,
    losesTarget: false,
  },
  {
    id: 'craft',
    // Same preference as work. The input has to already be in hand, at a camp.
    score: (state) => labourPreference(state) * ambient(state),
    requiresLife: true,
    ready: (state) => state.onCamp && comfortable(state) && state.heldMaterial >= 1 && plannedHere(state, 'craft'),
    holds: (state) => state.onCamp && comfortable(state) && state.heldMaterial >= 1,
    sustain: (state) => state.onCamp && comfortable(state) && state.heldMaterial >= 1,
    urgent: () => false,
    resting: false,
    eating: false,
    drinking: false,
    working: false,
    losesTarget: false,
  },
  {
    id: 'burn',
    // Empathy starts the pyre. Not dampened by the discomfort it removes.
    score: (state) => state.empathy,
    requiresLife: true,
    ready: (state) => comfortable(state) && state.hasCorpseNeighbor && !state.carrying,
    holds: (state) => state.corpseAdjacent && !state.carrying,
    sustain: () => false,
    urgent: () => false,
    resting: false,
    eating: false,
    drinking: false,
    working: false,
    losesTarget: true,
  },
  {
    id: 'loot',
    // Greed starts the taking. One unit of the first catalog item still held.
    // A body already being carried is not a loot target.
    score: (state) => state.greed,
    requiresLife: true,
    ready: (state) => comfortable(state) && state.hasLootNeighbor && !state.carrying,
    holds: (state) => state.lootAdjacent && !state.carrying,
    sustain: () => false,
    urgent: () => false,
    resting: false,
    eating: false,
    drinking: false,
    working: false,
    losesTarget: true,
  },
  {
    id: 'haul',
    // Industriousness starts the carry, read through comfort so a pressing need
    // still wins. Empathy still burns when it scores higher.
    score: (state) => state.industriousness * comfort(state),
    requiresLife: true,
    ready: (state) => comfortable(state) && state.hasCorpseNeighbor && state.hasBurial
      && !state.carrying && !state.corpseHauled && state.canReachBurial,
    holds: (state) => state.corpseAdjacent && !state.carrying,
    sustain: () => false,
    urgent: () => false,
    resting: false,
    eating: false,
    drinking: false,
    working: false,
    losesTarget: true,
  },
  {
    id: 'bury',
    score: (state) => state.industriousness * comfort(state),
    requiresLife: true,
    ready: (state) => comfortable(state) && state.carrying && state.onBurial,
    holds: (state) => state.carrying && state.onBurial,
    sustain: () => false,
    urgent: () => false,
    resting: false,
    eating: false,
    drinking: false,
    working: false,
    losesTarget: true,
  },
  {
    id: 'bring',
    // Same preference as comfort. One food for someone they know who wants it.
    score: (state) => socialScore(state, state.empathy),
    requiresLife: true,
    ready: (state) => comfortable(state) && state.heldFood >= 1 && state.hasRecipientNeighbor,
    holds: (state) => state.targetAdjacent && state.heldFood >= 1,
    sustain: () => false,
    urgent: () => false,
    resting: false,
    eating: false,
    drinking: false,
    working: false,
    losesTarget: true,
  },
  {
    id: 'comfort',
    score: (state) => socialScore(state, state.empathy),
    requiresLife: true,
    // Someone beside them is still past the point where a meal, drink or rest
    // would keep going. Their own needs have to be quiet first.
    ready: (state) => comfortable(state) && state.neighborDistress > HUNGER_RESUME_AT,
    holds: (state) => state.targetAdjacent,
    sustain: (state) => comfortable(state) && state.targetDistress > HUNGER_RESUME_AT,
    urgent: () => false,
    resting: false,
    eating: false,
    drinking: false,
    working: false,
    losesTarget: true,
  },
  {
    id: 'keep',
    score: (state) => socialScore(state, state.loyalty),
    requiresLife: true,
    // Only someone they have already met. The first meeting is still a greeting.
    ready: (state) => comfortable(state) && !journeying(state) && state.hasKnownNeighbor,
    holds: (state) => state.targetAdjacent,
    sustain: (state) => comfortable(state) && state.targetAdjacent,
    urgent: () => false,
    resting: false,
    eating: false,
    drinking: false,
    working: false,
    losesTarget: true,
  },
  {
    id: 'confide',
    score: (state) => socialScore(state, state.honesty),
    requiresLife: true,
    ready: (state) => comfortable(state) && state.hasKnownNeighbor,
    holds: (state) => state.targetAdjacent,
    sustain: () => false,
    urgent: () => false,
    resting: false,
    eating: false,
    drinking: false,
    working: false,
    losesTarget: true,
  },
  {
    id: 'bluff',
    score: (state) => socialScore(state, 1 - state.honesty),
    requiresLife: true,
    ready: (state) => comfortable(state) && state.hasKnownNeighbor,
    holds: (state) => state.targetAdjacent,
    sustain: () => false,
    urgent: () => false,
    resting: false,
    eating: false,
    drinking: false,
    working: false,
    losesTarget: true,
  },
  {
    id: 'greet',
    score: (state) => socialScore(state, state.sociability) + (state.questMeeting ? QUEST_FOCUS_BOOST : 0),
    requiresLife: true,
    ready: (state) => comfortable(state) && state.hasNeighbor,
    holds: (state) => state.targetAdjacent,
    sustain: () => false,
    urgent: () => false,
    resting: false,
    eating: false,
    drinking: false,
    working: false,
    losesTarget: true,
  },
  {
    id: 'give',
    // A greedy character keeps the stack. Giving scores what greed does not.
    score: (state) => socialScore(state, 1 - state.greed),
    requiresLife: true,
    ready: (state) => comfortable(state) && state.hasKnownNeighbor && state.canGive,
    holds: (state) => state.targetAdjacent && state.canGive,
    sustain: () => false,
    urgent: () => false,
    resting: false,
    eating: false,
    drinking: false,
    working: false,
    losesTarget: true,
  },
  {
    id: 'buy',
    // A greedy character pays for food. Giving scores what greed does not.
    score: (state) => socialScore(state, state.greed),
    requiresLife: true,
    ready: (state) => comfortable(state) && state.canPay && state.neighborFood >= 1,
    holds: (state) => state.targetAdjacent && state.canPay && state.neighborFood >= 1,
    sustain: () => false,
    urgent: () => false,
    resting: false,
    eating: false,
    drinking: false,
    working: false,
    losesTarget: true,
  },
  {
    id: 'move',
    score: (state) => movePreference(state) * ambient(state),
    requiresLife: true,
    // In the water with a thirst to deal with, walking would carry them off
    // the only place they can drink. Post-wake linger stays put for greetings.
    ready: (state) => !state.lingering && !(state.onWater && state.thirst > THIRST_RESUME_AT) && !labouringHere(state) && !keepingHere(state) && !bringingHere(state) && !burningHere(state) && !lootingHere(state) && !haulingHere(state) && !buryingHere(state),
    holds: (state) => !state.lingering && !(state.onWater && state.thirst > THIRST_RESUME_AT) && !labouringHere(state) && !keepingHere(state) && !bringingHere(state) && !burningHere(state) && !lootingHere(state) && !haulingHere(state) && !buryingHere(state),
    sustain: () => false,
    urgent: () => false,
    resting: false,
    eating: false,
    drinking: false,
    working: false,
    losesTarget: false,
  },
  {
    id: 'idle',
    score: (state) => idlePreference(state) * ambient(state),
    requiresLife: false,
    // A living character stands on land when they are not thirsty, and when
    // thirst has nowhere to lead. They do not stand in water they can leave.
    ready: (state) => !state.alive || stands(state),
    holds: (state) => stands(state),
    sustain: () => false,
    urgent: () => false,
    resting: false,
    eating: false,
    drinking: false,
    working: false,
    losesTarget: false,
  },
];

function definitionFor(id: ActionId): ActionDefinition {
  const definition = actionDefinitions.find((candidate) => candidate.id === id);

  if (!definition) throw new Error(`Unknown action: ${id}`);

  return definition;
}

function needState(input: {
  hunger: number;
  thirst: number;
  fatigue: number;
  curiosity?: number;
  industriousness?: number;
  sociability?: number;
  empathy?: number;
  loyalty?: number;
  honesty?: number;
  greed?: number;
  ambition?: number;
  alive?: boolean;
  onWater?: boolean;
  onCamp?: boolean;
  onShelter?: boolean;
  ownsShelter?: boolean;
  lingering?: boolean;
  canReachWater?: boolean;
  canReachLand?: boolean;
  canReachCamp?: boolean;
  canReachNode?: boolean;
  canReachShelter?: boolean;
  restAt?: number;
  fatigueQuietAt?: number;
  bedtime?: boolean;
  canReachCompanion?: boolean;
  canReachCompany?: boolean;
  neighborRenown?: number;
  hasRecipientNeighbor?: boolean;
  canReachRecipient?: boolean;
  canReachQuest?: boolean;
  questMeeting?: boolean;
  questSite?: 'camp' | 'node';
  hasNeighbor?: boolean;
  hasKnownNeighbor?: boolean;
  hasCorpseNeighbor?: boolean;
  canReachCorpse?: boolean;
  canReachGathering?: boolean;
  canGive?: boolean;
  canPay?: boolean;
  neighborFood?: number;
  canReachSeller?: boolean;
  hasLootNeighbor?: boolean;
  canReachLoot?: boolean;
  lootAdjacent?: boolean;
  carrying?: boolean;
  canReachBurial?: boolean;
  onBurial?: boolean;
  hasBurial?: boolean;
  corpseHauled?: boolean;
  heldMaterial?: number;
  heldFood?: number;
  nodeStock?: number;
  targetAdjacent?: boolean;
  corpseAdjacent?: boolean;
  neighborDistress?: number;
  targetDistress?: number;
  corpseDiscomfort?: number;
  bias?: Record<ActionId, number>;
  profession?: ProfessionId;
  urgentAt?: number;
}): NeedState {
  const hasCorpseNeighbor = input.hasCorpseNeighbor ?? false;

  return {
    hunger: input.hunger,
    thirst: input.thirst,
    fatigue: input.fatigue,
    curiosity: Math.min(1, Math.max(0, input.curiosity ?? 0)),
    industriousness: Math.min(1, Math.max(0, input.industriousness ?? 1)),
    sociability: Math.min(1, Math.max(0, input.sociability ?? 0)),
    empathy: Math.min(1, Math.max(0, input.empathy ?? 0)),
    loyalty: Math.min(1, Math.max(0, input.loyalty ?? 0)),
    honesty: Math.min(1, Math.max(0, input.honesty ?? 0)),
    greed: Math.min(1, Math.max(0, input.greed ?? 0)),
    ambition: Math.min(1, Math.max(0, input.ambition ?? 0)),
    alive: input.alive ?? true,
    onWater: input.onWater ?? false,
    onCamp: input.onCamp ?? false,
    onShelter: input.onShelter ?? false,
    ownsShelter: input.ownsShelter ?? false,
    lingering: input.lingering ?? false,
    canReachWater: input.canReachWater ?? true,
    canReachLand: input.canReachLand ?? true,
    canReachCamp: input.canReachCamp ?? false,
    canReachNode: input.canReachNode ?? false,
    // Default false so rest stays available on land when no shelter route is
    // supplied (tests and outdoor fallback). The live loop sets this from the
    // free-spot field.
    canReachShelter: input.canReachShelter ?? false,
    restAt: input.restAt ?? FATIGUE_REST_AT,
    fatigueQuietAt: input.fatigueQuietAt ?? FATIGUE_REST_AT,
    bedtime: input.bedtime ?? false,
    canReachCompanion: input.canReachCompanion ?? false,
    canReachCompany: input.canReachCompany ?? false,
    neighborRenown: Math.max(0, input.neighborRenown ?? 0),
    hasRecipientNeighbor: input.hasRecipientNeighbor ?? false,
    canReachRecipient: input.canReachRecipient ?? false,
    canReachQuest: input.canReachQuest ?? false,
    questMeeting: input.questMeeting ?? false,
    questSite: input.questSite,
    hasNeighbor: input.hasNeighbor ?? false,
    hasKnownNeighbor: input.hasKnownNeighbor ?? false,
    hasCorpseNeighbor,
    canReachCorpse: input.canReachCorpse ?? false,
    canReachGathering: input.canReachGathering ?? false,
    canGive: input.canGive ?? false,
    canPay: input.canPay ?? false,
    neighborFood: Math.max(0, input.neighborFood ?? 0),
    canReachSeller: input.canReachSeller ?? false,
    hasLootNeighbor: input.hasLootNeighbor ?? false,
    canReachLoot: input.canReachLoot ?? false,
    lootAdjacent: input.lootAdjacent ?? false,
    carrying: input.carrying ?? false,
    canReachBurial: input.canReachBurial ?? false,
    onBurial: input.onBurial ?? false,
    hasBurial: input.hasBurial ?? false,
    corpseHauled: input.corpseHauled ?? false,
    heldMaterial: Math.max(0, input.heldMaterial ?? 0),
    heldFood: Math.max(0, input.heldFood ?? 0),
    nodeStock: Math.max(0, input.nodeStock ?? 0),
    targetAdjacent: input.targetAdjacent ?? false,
    corpseAdjacent: input.corpseAdjacent ?? false,
    neighborDistress: Math.min(1, Math.max(0, input.neighborDistress ?? 0)),
    targetDistress: Math.min(1, Math.max(0, input.targetDistress ?? 0)),
    corpseDiscomfort: Math.min(1, Math.max(0, input.corpseDiscomfort ?? (hasCorpseNeighbor ? CORPSE_DISCOMFORT : 0))),
    bias: input.bias ?? emptyCooldowns(),
    labour: PROFESSION_LABOUR[input.profession ?? 'crafter'],
    urgentAt: input.urgentAt ?? 0.8,
  };
}

export function standingOnWater(world: SimulationWorld, x: number, y: number): boolean {
  const tileX = Math.min(world.map.width - 1, Math.max(0, Math.floor(x)));
  const tileY = Math.min(world.map.height - 1, Math.max(0, Math.floor(y)));

  return getTile(world.map, tileX, tileY) === 'water';
}

export function standingOnCamp(world: SimulationWorld, x: number, y: number): boolean {
  const tileX = Math.min(world.map.width - 1, Math.max(0, Math.floor(x)));
  const tileY = Math.min(world.map.height - 1, Math.max(0, Math.floor(y)));

  return getTile(world.map, tileX, tileY) === 'camp';
}

export function actionUtilities(input: {
  hunger: number;
  thirst: number;
  fatigue: number;
  curiosity: number;
  industriousness?: number;
  sociability?: number;
  empathy?: number;
  loyalty?: number;
  honesty?: number;
  greed?: number;
  questMeeting?: boolean;
  questSite?: 'camp' | 'node';
  restAt?: number;
  fatigueQuietAt?: number;
  bedtime?: boolean;
  ownsShelter?: boolean;
  neighborRenown?: number;
}): Record<ActionId, number> {
  const state = needState(input);
  const utilities = emptyCooldowns();

  for (const definition of actionDefinitions) {
    utilities[definition.id] = definition.score(state);
  }

  return utilities;
}

export function actionBias(worldSeed: number, characterId: string): Record<ActionId, number> {
  let hash = (worldSeed ^ ACTION_BIAS_SALT) | 0;

  for (let i = 0; i < characterId.length; i++) {
    hash = Math.imul(hash ^ characterId.charCodeAt(i), 0x5bd1e995);
  }

  const random = createRandom(hash >>> 0);
  const bias = emptyCooldowns();

  for (const id of ACTION_IDS) {
    bias[id] = (random() * 2 - 1) * ACTION_BIAS;
  }

  return bias;
}

const biasCache = new WeakMap<SimulationWorld, { seed: number; byId: Map<string, Record<ActionId, number>> }>();

// The bias never changes for a character in a world, so it is hashed once.
function cachedBias(world: SimulationWorld, characterId: string): Record<ActionId, number> {
  let cache = biasCache.get(world);

  if (!cache || cache.seed !== world.seed) {
    cache = { seed: world.seed, byId: new Map() };
    biasCache.set(world, cache);
  }

  let bias = cache.byId.get(characterId);

  if (!bias) {
    bias = actionBias(world.seed, characterId);
    cache.byId.set(characterId, bias);
  }

  return bias;
}

export function biasedUtilities(
  utilities: Record<ActionId, number>,
  bias: Record<ActionId, number>,
): Record<ActionId, number> {
  const result = {} as Record<ActionId, number>;

  for (const id of ACTION_IDS) {
    result[id] = utilities[id] + bias[id];
  }

  return result;
}

// Idle is always available to the dead, and to the living when they are not
// thirsty. A meal or rest is available once that need is past its resume
// line, and keeps going to its recovered line. A drink also requires water underfoot,
// so a small bias cannot start a recovery the character would not keep.
export function actionAvailability(input: {
  alive: boolean;
  hunger: number;
  thirst: number;
  fatigue: number;
  curiosity?: number;
  industriousness?: number;
  sociability?: number;
  empathy?: number;
  loyalty?: number;
  honesty?: number;
  greed?: number;
  ambition?: number;
  onWater?: boolean;
  onCamp?: boolean;
  onShelter?: boolean;
  ownsShelter?: boolean;
  lingering?: boolean;
  canReachWater?: boolean;
  canReachLand?: boolean;
  canReachCamp?: boolean;
  canReachNode?: boolean;
  canReachShelter?: boolean;
  restAt?: number;
  fatigueQuietAt?: number;
  bedtime?: boolean;
  canReachCompanion?: boolean;
  canReachCompany?: boolean;
  neighborRenown?: number;
  hasRecipientNeighbor?: boolean;
  canReachRecipient?: boolean;
  canReachQuest?: boolean;
  questMeeting?: boolean;
  questSite?: 'camp' | 'node';
  hasNeighbor?: boolean;
  hasKnownNeighbor?: boolean;
  hasCorpseNeighbor?: boolean;
  canReachCorpse?: boolean;
  canReachGathering?: boolean;
  canGive?: boolean;
  canPay?: boolean;
  neighborFood?: number;
  canReachSeller?: boolean;
  hasLootNeighbor?: boolean;
  canReachLoot?: boolean;
  lootAdjacent?: boolean;
  carrying?: boolean;
  canReachBurial?: boolean;
  onBurial?: boolean;
  hasBurial?: boolean;
  corpseHauled?: boolean;
  heldMaterial?: number;
  heldFood?: number;
  nodeStock?: number;
  targetAdjacent?: boolean;
  corpseAdjacent?: boolean;
  neighborDistress?: number;
  targetDistress?: number;
  corpseDiscomfort?: number;
  bias?: Record<ActionId, number>;
  profession?: ProfessionId;
  urgentAt?: number;
  cooldowns?: ActionCooldowns;
}): Record<ActionId, boolean> {
  const cooldowns = input.cooldowns ?? emptyCooldowns();
  const state = needState(input);
  const available = emptyAvailability();

  for (const definition of actionDefinitions) {
    available[definition.id] = isOpen(definition, input.alive, cooldowns) && definition.ready(state);
  }

  if (deliveringBody(state)) {
    const delivery = state.onBurial ? 'bury' : 'move';

    if (available[delivery]) {
      for (const id of ACTION_IDS) {
        if (id !== delivery) available[id] = false;
      }
    }
  }

  return available;
}

export function chooseAction(
  utilities: Record<ActionId, number>,
  available: Record<ActionId, boolean> = actionAvailability({
    alive: true,
    hunger: 1,
    thirst: 1,
    fatigue: 1,
  }),
): ActionId {
  const candidates = actionDefinitions.filter((definition) => (
    available[definition.id] && !outranked(definition.id, available)
  ));

  if (candidates.length === 0) return 'idle';

  return candidates.reduce((best, definition) => (
    utilities[definition.id] > utilities[best.id] ? definition : best
  )).id;
}

function preferenceGroup(id: ActionId): readonly ActionId[] | undefined {
  return ACTION_PREFERENCES.find((members) => members.includes(id));
}

// An earlier job in the same group can also run.
function outranked(id: ActionId, available: Record<ActionId, boolean>): boolean {
  const group = preferenceGroup(id);

  if (!group) return false;

  return group.slice(0, group.indexOf(id)).some((member) => available[member]);
}

export function assertActionId(value: unknown): ActionId {
  if (!(ACTION_IDS as readonly string[]).includes(String(value))) {
    throw new Error(`Unknown action: ${String(value)}`);
  }

  return value as ActionId;
}

function isUrgent(action: ActionId, state: NeedState): boolean {
  return actionDefinitions.some((definition) => definition.id !== action && definition.urgent(state));
}

function isOpen(
  definition: ActionDefinition,
  alive: boolean,
  cooldowns: ActionCooldowns,
): boolean {
  return !definition.requiresLife || (alive && cooldowns[definition.id] <= 0);
}

// Highest scoring action whose cooldown has elapsed, including ones that
// cannot start here. Those are a failure when there is also no route to a
// place where they could. A group that cannot start here is represented by
// its last job, so a swimmer holding food is judged as wanting the free meal.
function preferredAction(
  utilities: Record<ActionId, number>,
  alive: boolean,
  cooldowns: ActionCooldowns,
  state: NeedState,
): ActionId {
  const open = emptyAvailability();

  for (const definition of actionDefinitions) {
    const group = preferenceGroup(definition.id);
    const fallback = !group || group[group.length - 1] === definition.id;

    open[definition.id] = isOpen(definition, alive, cooldowns) && (fallback || definition.ready(state));
  }

  return chooseAction(utilities, open);
}

function canApproach(action: ActionId, state: NeedState): boolean {
  if (action === 'drink') return !state.onWater && state.canReachWater;
  if (action === 'eat') return state.onWater && state.canReachLand;
  if (action === 'rest') {
    if (state.onWater) return state.canReachLand || state.canReachShelter;
    return !state.onShelter && state.canReachShelter;
  }

  return false;
}

function selectionFailed(action: ActionId, available: Record<ActionId, boolean>, state: NeedState): boolean {
  if (action !== 'eat' && action !== 'drink' && action !== 'rest') return false;

  return !available[action] && !canApproach(action, state);
}

function endingResult(action: ActionId, state: NeedState, elapsed: number): ActionResult {
  if (isUrgent(action, state)) return 'interrupted';

  // Leaving the pile, or finding it empty, is not a finished gathering.
  if (action === 'gather' && state.nodeStock <= 0) return 'failed';

  // Leaving the camp, or no longer holding the input, is not a finished craft.
  if (action === 'craft' && (!state.onCamp || state.heldMaterial < 1)) return 'failed';

  // In the water, or with the food already gone, the held meal did not finish.
  if (action === 'dine' && (state.onWater || state.heldFood < 1)) return 'failed';

  const definition = definitionFor(action);

  // Company that already lasted still counts when the partner walks off.
  if (action === 'keep' && !definition.holds(state) && elapsed >= MIN_ACTION_SECONDS) {
    return 'completed';
  }

  if (definition.losesTarget && !definition.holds(state)) return 'failed';
  if (!definition.holds(state) && definition.sustain(state)) return 'failed';

  return 'completed';
}

function continueAction(action: ActionId, elapsed: number, state: NeedState): boolean {
  if (isUrgent(action, state)) return false;
  if (!definitionFor(action).holds(state)) return false;

  if (deliveringBody(state)) {
    const delivery = state.onBurial ? 'bury' : 'move';

    if (action === delivery && delivery === 'move') return true;
    if (action !== delivery && action !== 'eat' && action !== 'dine' && action !== 'drink' && action !== 'rest') {
      return false;
    }
  }

  if (elapsed < MIN_ACTION_SECONDS) return true;

  return definitionFor(action).sustain(state);
}

export function readCooldowns(eid: number): ActionCooldowns {
  const cooldowns = emptyCooldowns();

  for (const id of ACTION_IDS) {
    cooldowns[id] = Action.cooldown[id][eid];
  }

  return cooldowns;
}

function writeCooldowns(eid: number, cooldowns: ActionCooldowns): void {
  for (const id of ACTION_IDS) {
    Action.cooldown[id][eid] = cooldowns[id];
  }
}

function tickCooldowns(eid: number, deltaSeconds: number): void {
  for (const id of ACTION_IDS) {
    Action.cooldown[id][eid] = Math.max(0, Action.cooldown[id][eid] - deltaSeconds);
  }
}

export function readActionOutcome(eid: number): ActionEnding | null {
  const action = ACTION_IDS[Action.outcomeAction[eid]];
  const result = ACTION_OUTCOMES[Action.outcomeResult[eid]];

  if (action === undefined || Action.outcomeAction[eid] < 0) return null;

  return { action, result };
}

function writeActionOutcome(eid: number, action: ActionId, result: ActionResult): void {
  Action.outcomeAction[eid] = ACTION_IDS.indexOf(action);
  Action.outcomeResult[eid] = ACTION_OUTCOMES.indexOf(result);
}

function clearActionOutcome(eid: number): void {
  Action.outcomeAction[eid] = -1;
  Action.outcomeResult[eid] = 0;
}

function applyAction(eid: number, action: ActionId): void {
  const definition = definitionFor(action);
  Condition.resting[eid] = definition.resting ? 1 : 0;
  Condition.eating[eid] = definition.eating ? 1 : 0;
  Condition.drinking[eid] = definition.drinking ? 1 : 0;
  Condition.working[eid] = definition.working ? 1 : 0;
}

// Runs after lifecycle and before needs. One action at a time. A need at
// 0.8 interrupts, and the action it cuts off cannot be chosen again until
// its cooldown elapses. Finishing a meal, drink, rest or visit does not
// cool it. An action that cannot continue where they stand, or that they
// would take but have no way to start, is recorded as failed.
export function updateActions(world: SimulationWorld, deltaSeconds: number): void {
  const entities = query(world.ecs, [Action, Needs, Personality, Condition, Lifecycle, Identity]);
  const occupancy = buildOccupancy(world);
  const corpses = buildCorpseOccupancy(world);
  const hasCorpses = corpses.size > 0;
  const clock = circadianAt(world.elapsedSeconds);

  // Dawn ends a held bed for anyone who is not still asleep.
  if (!clock.bedtime) {
    for (const owner of [...world.shelterOccupancy.values()]) {
      const eid = world.entityIds.get(owner);
      // A claim whose character is gone is left for removal to clear. A living
      // sleeper keeps the bed until rest ends.
      if (eid !== undefined && Condition.resting[eid] !== 1) releaseShelter(world, owner);
    }
  }

  for (const eid of entities) {
    tickCooldowns(eid, deltaSeconds);

    if (Lifecycle.state[eid] === DEAD) {
      Action.kind[eid] = ACTION_IDS.indexOf('idle');
      Action.elapsed[eid] = 0;
      Action.target[eid] = '';
      writeCooldowns(eid, emptyCooldowns());
      clearActionOutcome(eid);
      applyAction(eid, 'idle');
      world.walkTargets.delete(Identity.id[eid]);
      continue;
    }

    // Away on an expedition: nothing to decide until they return.
    if (isAway(world, Identity.id[eid])) {
      world.walkTargets.delete(Identity.id[eid]);
      continue;
    }

    const held = ACTION_IDS[Action.kind[eid]] ?? 'move';

    if (Action.elapsed[eid] > 0 && COMMITTED_ACTIONS.has(held)
      && continueAction(held, Action.elapsed[eid], committedState(world, eid))) {
      Action.elapsed[eid] += deltaSeconds;
      applyAction(eid, held);
      continue;
    }

    // Company is only with those who are not shunned, and a shunned character
    // has none. A body is still a body whoever lies there.
    const nearby = sociableNeighbors(world, Identity.id[eid], livingNeighbors(world, eid, occupancy));
    const neighborId = adjacentLivingId(nearby);
    const knownId = knownNeighborId(world, Identity.id[eid], nearby);
    const trustedId = trustedNeighborId(world, Identity.id[eid], nearby);
    const recipientId = knownRecipientId(world, Identity.id[eid], nearby);
    const sellerId = knownHolderId(world, Identity.id[eid], nearby, MEAL_ITEM);
    const caring = nearby.map((neighbor) => ({
      ...neighbor,
      distress: careDistress(world, Identity.id[eid], neighbor.id),
    }));
    const distressed = mostDistressedNeighbor(caring);
    const corpseId = hasCorpses ? adjacentCorpseId(world, eid, corpses) : undefined;
    const lootId = hasCorpses ? lootableCorpseId(world, deadNeighbors(world, eid, corpses)) : undefined;
    const characterId = Identity.id[eid];
    const carriedId = carriedCorpseId(world, characterId);
    const burialHere = standingOnBurial(world, Position.x[eid], Position.y[eid]);
    const burialWalk = burialRoute(world, eid);
    const burialSite = hasBurialSite(world);
    const targetId = Action.target[eid];
    const onWater = standingOnWater(world, Position.x[eid], Position.y[eid]);
    const onCamp = standingOnCamp(world, Position.x[eid], Position.y[eid]);
    const onShelter = usableShelterAt(world, Position.x[eid], Position.y[eid], characterId);
    const shelterOwned = ownsShelter(world, characterId);
    const lingerUntil = world.shelterLingerUntil.get(characterId);
    if (!onShelter || (lingerUntil !== undefined && world.elapsedSeconds >= lingerUntil)) {
      world.shelterLingerUntil.delete(characterId);
    }
    const lingering = onShelter
      && (world.shelterLingerUntil.get(characterId) ?? 0) > world.elapsedSeconds;
    const waterRoute = nearestTerrainTile(world.map, Position.x[eid], Position.y[eid], 'water');
    const landRoute = nearestTerrainTile(world.map, Position.x[eid], Position.y[eid], 'land');
    const campRoute = nearestTerrainTile(world.map, Position.x[eid], Position.y[eid], 'camp');
    const nodeRoute = nearestNodeTile(world, Position.x[eid], Position.y[eid]);
    const questTargetId = questMeetingTarget(world, characterId);
    const ownedBed = ownedShelterTile(world, characterId);
    const shelterRoute = ownedBed
      ? routeToTile(world.map, Position.x[eid], Position.y[eid], ownedBed.x, ownedBed.y)
      : nearestFreeShelterTile(world, Position.x[eid], Position.y[eid]);
    const bias = cachedBias(world, characterId);
    const state = needState({
      hunger: Needs.hunger[eid],
      thirst: Needs.thirst[eid],
      fatigue: Needs.fatigue[eid],
      curiosity: Personality.curiosity[eid],
      industriousness: Personality.industriousness[eid],
      sociability: Personality.sociability[eid],
      empathy: Personality.empathy[eid],
      loyalty: Personality.loyalty[eid],
      honesty: Personality.honesty[eid],
      greed: Personality.greed[eid],
      ambition: Personality.ambition[eid],
      alive: true,
      onWater,
      onCamp,
      onShelter,
      ownsShelter: shelterOwned,
      lingering,
      canReachWater: waterRoute !== undefined,
      canReachLand: landRoute !== undefined && landRoute.distance > 0,
      canReachCamp: campRoute !== undefined && campRoute.distance > 0,
      canReachNode: nodeRoute !== undefined && nodeRoute.distance > 0,
      canReachShelter: shelterRoute !== undefined,
      restAt: clock.restAt,
      fatigueQuietAt: clock.fatigueQuietAt,
      bedtime: clock.bedtime,
      hasRecipientNeighbor: recipientId !== undefined,
      hasNeighbor: neighborId !== undefined,
      hasKnownNeighbor: knownId !== undefined,
      questMeeting: questTargetId !== undefined && nearby.some((neighbor) => neighbor.id === questTargetId),
      questSite: questSiteAt(world, eid, characterId),
      hasCorpseNeighbor: corpseId !== undefined,
      hasLootNeighbor: lootId !== undefined,
      canGive: heldQuantity(world, Identity.id[eid], CAMP_YIELD) >= 1,
      canPay: heldQuantity(world, Identity.id[eid], CAMP_YIELD) >= FOOD_PRICE,
      neighborFood: sellerId === undefined ? 0 : heldQuantity(world, sellerId, MEAL_ITEM),
      heldMaterial: heldQuantity(world, Identity.id[eid], CRAFT_INPUT),
      heldFood: heldQuantity(world, Identity.id[eid], MEAL_ITEM),
      nodeStock: nodeAt(world, Position.x[eid], Position.y[eid])?.quantity ?? 0,
      targetAdjacent: Boolean(targetId) && isAdjacentLiving(world, eid, targetId),
      corpseAdjacent: Boolean(targetId) && isAdjacentDead(world, eid, targetId) && haulerOf(world, targetId) === undefined,
      lootAdjacent: Boolean(targetId) && isAdjacentDead(world, eid, targetId) && firstHeldItem(world, targetId) !== undefined,
      carrying: carriedId !== undefined,
      canReachBurial: burialSite && (burialHere || burialWalk !== undefined),
      onBurial: burialHere,
      hasBurial: burialSite,
      corpseHauled: Boolean(corpseId) && haulerOf(world, corpseId!) !== undefined && haulerOf(world, corpseId!) !== characterId,
      neighborDistress: distressed?.distress ?? 0,
      targetDistress: targetId ? careDistress(world, Identity.id[eid], targetId) : 0,
      neighborRenown: nearby.reduce((best, neighbor) => Math.max(best, world.renown.get(neighbor.id) ?? 0), 0),
      bias,
      profession: Profession.id[eid],
      urgentAt: urgentLineFor(world, characterId),
    });
    // Searched only when it could set the walk, so a crowd of the restless
    // or the busy builds no routes. The journey comes first because it
    // decides whether the other walks are wanted.
    const walks: Walks = {
      quest: world.quests.has(characterId) ? questRoute(world, eid, characterId) : undefined,
      recipient: undefined,
      gathering: undefined,
      corpse: undefined,
      loot: undefined,
      burial: undefined,
      companion: undefined,
      company: undefined,
      seller: undefined,
      shelter: seeksShelter(state) ? shelterRoute : undefined,
    };
    state.canReachQuest = walks.quest !== undefined;
    walks.recipient = seeksRecipient({ ...state, canReachRecipient: true })
      ? recipientRoute(world, eid, characterId)?.route
      : undefined;
    state.canReachRecipient = walks.recipient !== undefined;
    walks.seller = seeksSeller({ ...state, canReachSeller: true })
      ? stackRoute(world, eid, characterId, MEAL_ITEM, { knownOnly: true, livingOnly: true })?.route
      : undefined;
    state.canReachSeller = walks.seller !== undefined;
    walks.gathering = hasOpenGathering(world) && seeksGathering({ ...state, canReachGathering: true })
      ? gatheringRoute(world, eid, characterId)
      : undefined;
    state.canReachGathering = walks.gathering !== undefined;
    walks.corpse = hasCorpses && seeksCorpse({ ...state, canReachCorpse: true })
      ? corpseRoute(world, eid)?.route
      : undefined;
    state.canReachCorpse = walks.corpse !== undefined;
    walks.loot = hasCorpses && seeksLoot({ ...state, canReachLoot: true })
      ? lootRoute(world, eid, characterId)?.route
      : undefined;
    state.canReachLoot = walks.loot !== undefined;
    walks.corpse = hasCorpses && seeksHaul({ ...state, canReachCorpse: true, canReachBurial: true })
      ? corpseRoute(world, eid)?.route
      : walks.corpse;
    walks.burial = seeksBurial({ ...state, canReachBurial: true })
      ? burialWalk
      : undefined;
    walks.companion = seeksCompanion({ ...state, canReachCompanion: true })
      ? companionRoute(world, eid, characterId)?.route
      : undefined;
    state.canReachCompanion = walks.companion !== undefined;
    walks.company = seeksCompany({ ...state, canReachCompany: true })
      ? companyRoute(world, eid, characterId)?.route
      : undefined;
    state.canReachCompany = walks.company !== undefined;
    const utilities = biasedUtilities(actionUtilities(state), bias);
    const current = ACTION_IDS[Action.kind[eid]] ?? 'move';

    if (Action.elapsed[eid] > 0 && continueAction(current, Action.elapsed[eid], state)) {
      Action.elapsed[eid] += deltaSeconds;
      applyAction(eid, current);
      directMove(world, eid, current, state, walks);
      continue;
    }

    if (Action.elapsed[eid] > 0) {
      const result = endingResult(current, state, Action.elapsed[eid]);

      if (result === 'interrupted') {
        Action.cooldown[current][eid] = ACTION_COOLDOWN_SECONDS;
      }

      if (result === 'completed' && SOCIAL_ACTIONS.includes(current)) {
        for (const id of SOCIAL_ACTIONS) {
          Action.cooldown[id][eid] = Math.max(Action.cooldown[id][eid], SOCIAL_COOLDOWN_SECONDS);
        }
      }

      if (result === 'completed' && current === 'burn') {
        Action.cooldown.burn[eid] = Math.max(Action.cooldown.burn[eid], RITE_COOLDOWN_SECONDS);
      }

      noteEnding(world, eid, current, result);
      if (current === 'work' || current === 'gather' || current === 'craft') {
        const labour = PROFESSION_LABOUR[Profession.id[eid] ?? 'crafter'];
        if (labour !== state.labour) {
          state.labour = labour;
        }
      }
      // Picking up or burying a body changes what this character can do next.
      if (current === 'haul' || current === 'bury') {
        const nowCarried = carriedCorpseId(world, characterId);
        state.carrying = nowCarried !== undefined;
        const availableCorpse = hasCorpses ? adjacentCorpseId(world, eid, corpses) : undefined;
        state.hasCorpseNeighbor = availableCorpse !== undefined;
        state.corpseHauled = false;
        if (state.carrying) {
          walks.corpse = undefined;
          walks.loot = undefined;
          state.canReachCorpse = false;
          state.canReachLoot = false;
          state.hasLootNeighbor = false;
          walks.burial = seeksBurial({ ...state, canReachBurial: true }) ? burialWalk : undefined;
        }
      }
      // Rest may have just armed a linger window; refresh so this pick stays put.
      state.lingering = onShelter
        && (world.shelterLingerUntil.get(characterId) ?? 0) > world.elapsedSeconds;
      if (state.lingering) {
        walks.recipient = undefined;
        walks.seller = undefined;
        walks.gathering = undefined;
        walks.corpse = undefined;
        walks.loot = undefined;
        walks.burial = undefined;
        walks.companion = undefined;
        walks.company = undefined;
        walks.shelter = undefined;
        state.canReachRecipient = false;
        state.canReachSeller = false;
        state.canReachGathering = false;
        state.canReachCorpse = false;
        state.canReachLoot = false;
        state.canReachCompanion = false;
        state.canReachCompany = false;
      }
    }

    const cooldowns = readCooldowns(eid);
    const available = actionAvailability({
      ...state,
      profession: Profession.id[eid],
      cooldowns,
    });
    const preferred = preferredAction(utilities, state.alive, cooldowns, state);

    if (selectionFailed(preferred, available, state)) {
      noteEnding(world, eid, preferred, 'failed');
    }

    const next = chooseAction(utilities, available);
    Action.kind[eid] = ACTION_IDS.indexOf(next);
    Action.elapsed[eid] = deltaSeconds;
    const nextCorpseId = (next === 'burn' || next === 'haul') && hasCorpses
      ? adjacentCorpseId(world, eid, corpses)
      : corpseId;
    Action.target[eid] = socialTarget(next, state.questMeeting ? questTargetId : neighborId, distressed?.id, knownId, trustedId, recipientId, nextCorpseId, sellerId, lootId, carriedCorpseId(world, characterId));
    applyAction(eid, next);

    if (next === 'rest' && onShelter) {
      claimShelter(world, characterId, Position.x[eid], Position.y[eid]);
    }

    if (next === 'burn' && corpseId) {
      openPyre(world, characterId, corpseId);
    }

    directMove(world, eid, next, state, walks);
  }
}

// Actions whose urgency, holds and sustain read only the character's needs,
// what they hold, the tile under them and their target. While one of these
// continues, nothing else about the neighbourhood or the routes can change
// the outcome, so neither is built. Move and idle read every walk, and buy
// reads whichever known neighbour is beside them. A new action joins this
// list only if `committedState` covers everything it reads.
const COMMITTED_ACTIONS: ReadonlySet<ActionId> = new Set<ActionId>([
  'eat', 'dine', 'drink', 'rest', 'work', 'gather', 'craft',
  'burn', 'loot', 'haul', 'bury',
  'bring', 'comfort', 'keep', 'confide', 'bluff', 'greet', 'give',
]);

function committedState(world: SimulationWorld, eid: number): NeedState {
  const id = Identity.id[eid];
  const targetId = Action.target[eid];
  const corpseAdjacent = Boolean(targetId) && isAdjacentDead(world, eid, targetId) && haulerOf(world, targetId) === undefined;

  return needState({
    hunger: Needs.hunger[eid],
    thirst: Needs.thirst[eid],
    fatigue: Needs.fatigue[eid],
    onWater: standingOnWater(world, Position.x[eid], Position.y[eid]),
    onCamp: standingOnCamp(world, Position.x[eid], Position.y[eid]),
    onShelter: usableShelterAt(world, Position.x[eid], Position.y[eid], id),
    ownsShelter: ownsShelter(world, id),
    lingering: usableShelterAt(world, Position.x[eid], Position.y[eid], id)
      && (world.shelterLingerUntil.get(id) ?? 0) > world.elapsedSeconds,
    canReachShelter: ownedShelterTile(world, id) !== undefined
      || nearestFreeShelterTile(world, Position.x[eid], Position.y[eid]) !== undefined,
    restAt: circadianAt(world.elapsedSeconds).restAt,
    fatigueQuietAt: circadianAt(world.elapsedSeconds).fatigueQuietAt,
    bedtime: circadianAt(world.elapsedSeconds).bedtime,
    canGive: heldQuantity(world, id, CAMP_YIELD) >= 1,
    urgentAt: urgentLineFor(world, id),
    heldMaterial: heldQuantity(world, id, CRAFT_INPUT),
    heldFood: heldQuantity(world, id, MEAL_ITEM),
    nodeStock: nodeAt(world, Position.x[eid], Position.y[eid])?.quantity ?? 0,
    targetAdjacent: Boolean(targetId) && isAdjacentLiving(world, eid, targetId),
    corpseAdjacent,
    hasCorpseNeighbor: corpseAdjacent,
    lootAdjacent: corpseAdjacent && Boolean(targetId) && firstHeldItem(world, targetId) !== undefined,
    hasLootNeighbor: corpseAdjacent && Boolean(targetId) && firstHeldItem(world, targetId) !== undefined,
    carrying: carriedCorpseId(world, id) !== undefined,
    onBurial: standingOnBurial(world, Position.x[eid], Position.y[eid]),
    hasBurial: hasBurialSite(world),
    canReachBurial: hasBurialSite(world),
    corpseHauled: Boolean(targetId) && haulerOf(world, targetId) !== undefined && haulerOf(world, targetId) !== id,
    targetDistress: targetId ? careDistress(world, id, targetId) : 0,
    questSite: questSiteAt(world, eid, id),
  });
}

// Next steps for the walks that could steer this tick. Missing when that
// walk is not wanted or has no way through.
interface Walks {
  quest: TerrainRoute | undefined;
  recipient: TerrainRoute | undefined;
  gathering: TerrainRoute | undefined;
  corpse: TerrainRoute | undefined;
  loot: TerrainRoute | undefined;
  burial: TerrainRoute | undefined;
  companion: TerrainRoute | undefined;
  company: TerrainRoute | undefined;
  seller: TerrainRoute | undefined;
  shelter: TerrainRoute | undefined;
}

function socialTarget(
  action: ActionId,
  neighborId: string | undefined,
  distressedId: string | undefined,
  knownId: string | undefined,
  trustedId: string | undefined,
  recipientId: string | undefined,
  corpseId: string | undefined,
  sellerId: string | undefined,
  lootId: string | undefined,
  carriedId: string | undefined,
): string {
  if (action === 'greet') return neighborId ?? '';
  if (action === 'comfort') return distressedId ?? '';
  if (action === 'bring') return recipientId ?? '';
  if (action === 'burn' || action === 'haul') return corpseId ?? '';
  if (action === 'bury') return carriedId ?? '';
  if (action === 'loot') return lootId ?? '';
  if (action === 'keep' || action === 'confide' || action === 'give') return trustedId ?? '';
  if (action === 'buy') return sellerId ?? '';
  if (action === 'bluff') return knownId ?? '';

  return '';
}

function noteEnding(
  world: SimulationWorld,
  eid: number,
  action: ActionId,
  result: ActionResult,
): void {
  if (action === 'rest') {
    const id = Identity.id[eid];
    if (
      result === 'completed'
      && world.shelterLingerSeconds > 0
      && usableShelterAt(world, Position.x[eid], Position.y[eid], id)
    ) {
      world.shelterLingerUntil.set(
        id,
        world.elapsedSeconds + world.shelterLingerSeconds,
      );
    }
    const holdBed = result === 'interrupted'
      && circadianAt(world.elapsedSeconds).bedtime
      && ownsShelter(world, id);

    if (!holdBed) releaseShelter(world, id);
  }

  writeActionOutcome(eid, action, result);
  recordActionEnding(
    world,
    eid,
    Identity.id[eid],
    action,
    result,
    definitionFor(action).losesTarget ? Action.target[eid] || undefined : undefined,
  );
}

function directMove(
  world: SimulationWorld,
  eid: number,
  action: ActionId,
  state: NeedState,
  walks: Walks,
): void {
  world.walkTargets.delete(Identity.id[eid]);

  if (action !== 'move') return;

  const id = Identity.id[eid];
  const aim = (route: TerrainRoute | undefined) => {
    if (route && route.distance > 0) world.walkTargets.set(id, { x: route.x, y: route.y });
  };
  const aimKind = (kind: 'water' | 'land' | 'camp') => aim(nearestTerrainTile(world.map, Position.x[eid], Position.y[eid], kind));

  // Thirst aims at water. Fatigue aims at a free shelter spot. A quiet need
  // aims at someone who wants the food in hand, then the journey's camp,
  // then an open pyre, then a body to start one, then someone they know,
  // then the place their profession puts first. Those routes may cross
  // water. Otherwise leaving the water aims at land. Any other walk keeps
  // its direction.
  if (state.thirst > THIRST_RESUME_AT && !state.onWater) {
    if (!state.canReachWater) return;

    steerToward(world, eid, 'water');
    aimKind('water');
  } else if (seeksShelter(state)) {
    steerAlong(world, eid, walks.shelter);
    aim(walks.shelter);
  } else if (seeksBurial(state)) {
    steerAlong(world, eid, walks.burial);
    aim(walks.burial);
  } else if (seeksRecipient(state)) {
    steerAlong(world, eid, walks.recipient);
    aim(walks.recipient);
  } else if (seeksSeller(state)) {
    steerAlong(world, eid, walks.seller);
    aim(walks.seller);
  } else if (journeying(state)) {
    steerAlong(world, eid, walks.quest);
    aim(walks.quest);
  } else if (seeksGathering(state)) {
    steerAlong(world, eid, walks.gathering);
    aim(walks.gathering);
  } else if (seeksCorpse(state)) {
    steerAlong(world, eid, walks.corpse);
    aim(walks.corpse);
  } else if (seeksLoot(state)) {
    steerAlong(world, eid, walks.loot);
    aim(walks.loot);
  } else if (seeksHaul(state)) {
    steerAlong(world, eid, walks.corpse);
    aim(walks.corpse);
  } else if (seeksCompanion(state)) {
    steerAlong(world, eid, walks.companion);
    aim(walks.companion);
  } else if (seeksCompany(state)) {
    steerAlong(world, eid, walks.company);
    aim(walks.company);
  } else if (labourTarget(state) === 'camp') {
    steerToward(world, eid, 'camp');
    aimKind('camp');
  } else if (labourTarget(state) === 'node') {
    const route = nearestNodeTile(world, Position.x[eid], Position.y[eid]);
    steerAlong(world, eid, route);
    aim(route);
  } else if (state.onWater && state.canReachLand) {
    steerToward(world, eid, 'land');
    aimKind('land');
  }
}
