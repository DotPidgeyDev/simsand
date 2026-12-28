import { ACTION_IDS, LIFECYCLE_STATES, ageBandFor, copyExpeditionPlan, requiredExpedition } from '@simsand/shared';
import { expeditionWeights } from '../quests/expeditions/choice.js';
import { SKILLED_AT } from '../economy/skill.js';
import { ownedShelterTile } from '../shelter/shelter.js';
import { copyExpeditionHistory } from '../quests/expeditions/choice.js';
import type { CharacterInspectionDetails, ChronicleEntry, DeathCause, EntityInspection, SimulationLogEvent } from '@simsand/shared';

import { readCharacterProfile } from '../characters/profile.js';
import { Action } from '../components/action.js';
import { Condition } from '../components/condition.js';
import { Personality } from '../components/personality.js';
import { Lifecycle } from '../components/lifecycle.js';
import { Needs } from '../components/needs.js';
import { Attributes } from '../components/attributes.js';
import { actionAvailability, actionBias, actionUtilities, biasedUtilities, readActionOutcome, readCooldowns, standingOnCamp, standingOnWater } from '../systems/actions.js';
import { isSkilled, otherPracticeRecords } from '../economy/skill.js';
import { expeditionSuccessChance, questFor, questMeetingTarget, questRoute, questSiteAt } from '../quests/quests.js';
import { careDistress } from '../social/beliefs.js';
import { knownRecipientId, recipientRoute } from '../social/provision.js';
import { derivedStats } from '../systems/needs.js';
import { getTile, nearestTerrainTile } from '../core/map.js';
import { CAMP_YIELD, CRAFT_INPUT, FOOD_PRICE, MEAL_ITEM, heldQuantity, inventoryFor } from '../economy/inventory.js';
import { burialRoute, carriedCorpseId, hasBurialSite, haulerOf, standingOnBurial } from '../burial/burial.js';
import { firstHeldItem, knownHolderId, lootRoute, lootableCorpseId, stackRoute } from '../economy/stacks.js';
import { nearestNodeTile, nodeAt } from '../economy/nodes.js';
import { historyFor } from '../log/events.js';
import { adjacentCorpseId, adjacentLivingId, buildCorpseOccupancy, buildOccupancy, deadNeighbors, livingNeighbors, mostDistressedNeighbor, sociableNeighbors } from '../social/presence.js';
import { corpseRoute } from '../social/corpses.js';
import { effectsFor, isAway, urgentLineFor } from '../effects/effects.js';
import { companionRoute } from '../social/companion.js';
import { memoriesFor } from '../social/memories.js';
import { beliefsFor } from '../social/beliefs.js';
import { knownNeighborId, relationshipsFor } from '../social/relationships.js';
import { chronicleFromEvents } from '../storytelling/chronicle.js';
import type { SimulationWorld } from '../core/world.js';

import { Appearance } from '../components/appearance.js';
import { Position } from '../components/position.js';
import { Profession } from '../components/profession.js';
import { Velocity } from '../components/velocity.js';

export function inspectCharacter(
  world: SimulationWorld,
  id: string,
): EntityInspection | undefined {
  const eid = world.entityIds.get(id);

  if (eid === undefined) {
    return undefined;
  }

  const x = Position.x[eid];
  const y = Position.y[eid];
  const tileX = Math.min(world.map.width - 1, Math.max(0, Math.floor(x)));
  const tileY = Math.min(world.map.height - 1, Math.max(0, Math.floor(y)));
  const waterRoute = nearestTerrainTile(world.map, x, y, 'water');
  const landRoute = nearestTerrainTile(world.map, x, y, 'land');
  const campRoute = nearestTerrainTile(world.map, x, y, 'camp');
  const nodeRoute = nearestNodeTile(world, x, y);
  const pile = nodeAt(world, x, y);
  const nearby = sociableNeighbors(world, id, livingNeighbors(world, eid, buildOccupancy(world)));
  const neighborId = adjacentLivingId(nearby);
  const knownId = knownNeighborId(world, id, nearby);
  const caring = nearby.map((neighbor) => ({
    ...neighbor,
    distress: careDistress(world, id, neighbor.id),
  }));
  const distressed = mostDistressedNeighbor(caring);
  const cooldowns = readCooldowns(eid);
  const quest = questFor(world, id);
  const questTargetId = questMeetingTarget(world, id);
  const corpses = buildCorpseOccupancy(world);
  const corpseId = corpses.size > 0 ? adjacentCorpseId(world, eid, corpses) : undefined;
  const lootId = corpses.size > 0 ? lootableCorpseId(world, deadNeighbors(world, eid, corpses)) : undefined;
  const targetId = Action.target[eid];

  return {
    id,
    x,
    y,
    velocityX: Velocity.x[eid],
    velocityY: Velocity.y[eid],
    color: Appearance.color[eid],
    sprite: Appearance.sprite[eid],
    profession: Profession.id[eid],
    practice: Profession.practice[eid],
    otherPractice: otherPracticeRecords(world, id).map(({ profession, count }) => ({ profession, count })),
    skilled: isSkilled(eid),
    quest: quest
      ? { ...quest, ...(quest.expedition ? { expedition: copyExpeditionPlan(quest.expedition) } : {}) }
      : null,
    expeditionHistory: world.expeditionHistory.has(id) ? copyExpeditionHistory(world.expeditionHistory.get(id)!) : null,
    renown: world.renown.get(id) ?? 0,
    away: isAway(world, id),
    effects: effectsFor(world, id),
    ...readCharacterProfile(eid),
    resting: Condition.resting[eid] === 1,
    eating: Condition.eating[eid] === 1,
    drinking: Condition.drinking[eid] === 1,
    working: Condition.working[eid] === 1,
    ageSeconds: Lifecycle.ageSeconds[eid],
    action: ACTION_IDS[Action.kind[eid]] ?? 'move',
    utilities: biasedUtilities(
      actionUtilities({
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
        questMeeting: questTargetId !== undefined && nearby.some((neighbor) => neighbor.id === questTargetId),
        questSite: questSiteAt(world, eid, id),
        neighborRenown: nearby.reduce((best, neighbor) => Math.max(best, world.renown.get(neighbor.id) ?? 0), 0),
      }),
      actionBias(world.seed, id),
    ),
    cooldowns,
    available: actionAvailability({
      alive: Lifecycle.state[eid] !== LIFECYCLE_STATES.indexOf('dead'),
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
      onWater: standingOnWater(world, x, y),
      canReachWater: waterRoute !== undefined,
      canReachLand: landRoute !== undefined && landRoute.distance > 0,
      onCamp: standingOnCamp(world, x, y),
      canReachCamp: campRoute !== undefined && campRoute.distance > 0,
      canReachNode: nodeRoute !== undefined && nodeRoute.distance > 0,
      canReachCompanion: companionRoute(world, eid, id) !== undefined,
      hasRecipientNeighbor: knownRecipientId(world, id, nearby) !== undefined,
      canReachRecipient: recipientRoute(world, eid, id) !== undefined,
      canReachSeller: stackRoute(world, eid, id, MEAL_ITEM, { knownOnly: true, livingOnly: true }) !== undefined,
      hasCorpseNeighbor: corpseId !== undefined,
      canReachCorpse: corpseRoute(world, eid) !== undefined,
      hasLootNeighbor: lootId !== undefined,
      canReachLoot: lootRoute(world, eid, id) !== undefined,
      lootAdjacent: Boolean(targetId) && firstHeldItem(world, targetId) !== undefined,
      carrying: carriedCorpseId(world, id) !== undefined,
      canReachBurial: hasBurialSite(world) && (standingOnBurial(world, x, y) || burialRoute(world, eid) !== undefined),
      onBurial: standingOnBurial(world, x, y),
      hasBurial: hasBurialSite(world),
      canReachQuest: questRoute(world, eid, id) !== undefined,
      questMeeting: questTargetId !== undefined && nearby.some((neighbor) => neighbor.id === questTargetId),
      questSite: questSiteAt(world, eid, id),
      urgentAt: urgentLineFor(world, id),
      hasNeighbor: neighborId !== undefined,
      hasKnownNeighbor: knownId !== undefined,
      canGive: heldQuantity(world, id, CAMP_YIELD) >= 1,
      canPay: heldQuantity(world, id, CAMP_YIELD) >= FOOD_PRICE,
      neighborFood: knownHolderId(world, id, nearby, MEAL_ITEM) === undefined ? 0 : 1,
      heldMaterial: heldQuantity(world, id, CRAFT_INPUT),
      heldFood: heldQuantity(world, id, MEAL_ITEM),
      nodeStock: pile?.quantity ?? 0,
      neighborDistress: distressed?.distress ?? 0,
      bias: actionBias(world.seed, id),
      profession: Profession.id[eid],
      cooldowns,
    }),
    outcome: readActionOutcome(eid),
    actionTarget: Action.target[eid] || null,
    relationships: relationshipsFor(world, id),
    beliefs: beliefsFor(world, id),
    memories: memoriesFor(world, id),
    inventory: inventoryFor(world, id),
    node: pile ? { item: pile.item, quantity: pile.quantity } : null,
    derived: derivedStats(Attributes.constitution[eid]),
    viewerId: world.viewerByCharacter.get(id) ?? null,
    tile: { x: tileX, y: tileY, terrain: getTile(world.map, tileX, tileY)! },
    details: characterDetails(world, id, eid),
  };
}

function characterDetails(world: SimulationWorld, id: string, eid: number): CharacterInspectionDetails {
  const quest = questFor(world, id);
  const walk = world.walkTargets.get(id);
  const dead = Lifecycle.state[eid] === LIFECYCLE_STATES.indexOf('dead');
  let deathCause: DeathCause | null = null;

  if (dead) {
    for (const event of historyFor(world, id)) {
      if (event.type === 'character.died' && event.participants[0] === id) deathCause = event.payload.cause;
    }
  }

  return {
    elapsedSeconds: world.elapsedSeconds,
    ageBand: ageBandFor(Lifecycle.ageSeconds[eid], derivedStats(Attributes.constitution[eid]).lifespanSeconds),
    diedAt: Lifecycle.diedAt[eid] >= 0 ? Lifecycle.diedAt[eid] : null,
    deathCause,
    actionSeconds: Action.elapsed[eid] ?? 0,
    skilledAt: SKILLED_AT,
    urgentAt: urgentLineFor(world, id),
    questRestSeconds: Math.max(0, (world.questCooldowns.get(id) ?? 0) - world.elapsedSeconds),
    expeditionSuccessChance: quest?.kind === 'expedition'
      ? (quest.expedition ? expeditionSuccessChance(eid, quest.expedition) : 0.5)
      : null,
    walkTarget: walk ? { x: walk.x, y: walk.y } : null,
    shelter: ownedShelterTile(world, id) ?? null,
    shelterLingerSeconds: Math.max(0, (world.shelterLingerUntil.get(id) ?? 0) - world.elapsedSeconds),
    carrying: carriedCorpseId(world, id) ?? null,
    carriedBy: haulerOf(world, id) ?? null,
    gatherings: [...world.gatherings.values()]
      .filter((gathering) => gathering.focusId === id || gathering.hostId === id)
      .map((gathering) => ({ ...gathering })),
    usedSites: [...(world.usedSites.get(id) ?? [])]
      .sort((left, right) => left - right)
      .map((key) => ({ x: key % world.map.width, y: Math.floor(key / world.map.width) })),
    beliefsAbout: [...world.beliefs.values()]
      .filter((record) => record.speakerId === id)
      .map((record) => ({ ...record, needs: { ...record.needs } }))
      .sort((left, right) => left.listenerId.localeCompare(right.listenerId)),
    actionBias: { ...actionBias(world.seed, id) },
    expeditionWeights: expeditionWeights(world.renown.get(id) ?? 0),
    requiredExpedition: requiredExpedition(world.expeditionHistory.get(id)?.completed ?? []) ?? null,
    director: {
      targetedAt: world.director.targeted.get(id) ?? null,
      hungrySince: world.director.hungrySince.get(id) ?? null,
      cursedHoldings: world.director.cursedHoldings.get(id) ?? null,
    },
  };
}

export function inspectCharacterHistory(
  world: SimulationWorld,
  id: string,
): SimulationLogEvent[] | undefined {
  if (!world.entityIds.has(id)) return undefined;

  return historyFor(world, id);
}

// Scored presentation window over the same participant log. Does not
// invent events or change how characters choose actions.
export function inspectCharacterChronicle(
  world: SimulationWorld,
  id: string,
): ChronicleEntry[] | undefined {
  const history = inspectCharacterHistory(world, id);

  if (!history) return undefined;

  return chronicleFromEvents(history, { world });
}
