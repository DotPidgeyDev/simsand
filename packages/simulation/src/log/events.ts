import type {
  ActionId,
  ActionLogEvent,
  ActionLogType,
  ActionResult,
  CharacterNeeds,
  DeathCause,
  InterventionLogEvent,
  InterventionLogPayloads,
  InterventionLogType,
  LifecycleLogEvent,
  LifecycleLogPayloads,
  LifecycleLogType,
  MemoryKind,
  SimulationLogEvent,
  SimulationLogType,
} from '@simsand/shared';

import { Needs } from '../components/needs.js';
import { HUNGER_RECOVERED_AT } from '../systems/needs.js';
import { Position } from '../components/position.js';
import type { SimulationWorld } from '../core/world.js';
import { haulerOf, startHaul } from '../burial/burial.js';
import { CAMP_YIELD, CAMP_YIELD_QUANTITY, CRAFT_INPUT, CRAFT_OUTPUT, CRAFT_QUANTITY, FOOD_PRICE, MEAL_ITEM, MEAL_QUANTITY, buyFood, grantItem, spendItem, transferItem } from '../economy/inventory.js';
import { firstHeldItem } from '../economy/stacks.js';
import { takeResource } from '../economy/nodes.js';
import { labourYield, practise, practiseOther } from '../economy/skill.js';
import { removeCharacter } from '../entities/remove-character.js';
import { adjacentAttendees, closeGatheringForCorpse } from '../gatherings/gatherings.js';
import { eventsFor, eventsForPair, indexLogEvent, unindexLogEvent } from '../history/records.js';
import { noteLabour, noteMeeting } from '../quests/quests.js';
import { rememberEvent } from '../social/memories.js';
import { rememberBelief } from '../social/beliefs.js';
import { pairKey, rememberMeeting, sortedPair } from '../social/relationships.js';
import type { RelationshipShift } from '../social/relationships.js';

export const LOG_LIMIT = 10_000;

function nextEventId(world: SimulationWorld): string {
  return `log-${world.nextLogId++}`;
}

function append(world: SimulationWorld, event: SimulationLogEvent): SimulationLogEvent {
  world.log.push(event);
  indexLogEvent(world, event);

  const overflow = world.log.length - LOG_LIMIT;

  if (overflow > 0) {
    const removed = world.log.splice(0, overflow);

    for (const old of removed) {
      unindexLogEvent(world, old);
      world.pendingLog.push(old);
    }
  }

  return event;
}

function pairEventThisTick(
  world: SimulationWorld,
  type: SimulationLogType,
  a: string,
  b: string,
): SimulationLogEvent | undefined {
  const list = world.logByPair.get(pairKey(a, b));

  if (!list) return undefined;

  for (let i = list.length - 1; i >= 0; i--) {
    const event = list[i];

    if (event.tick !== world.tick) break;
    if (event.type === type) return event;
  }

  return undefined;
}

function statedNeeds(eid: number, honest: boolean): CharacterNeeds {
  const needs = {
    hunger: Needs.hunger[eid],
    thirst: Needs.thirst[eid],
    fatigue: Needs.fatigue[eid],
  };

  if (honest) return needs;

  const worst = Math.max(needs.hunger, needs.thirst, needs.fatigue);

  return {
    hunger: needs.hunger === worst ? 0 : needs.hunger,
    thirst: needs.thirst === worst ? 0 : needs.thirst,
    fatigue: needs.fatigue === worst ? 0 : needs.fatigue,
  };
}

function recordSocialCompletion(
  world: SimulationWorld,
  initiatorEid: number,
  initiatorId: string,
  otherId: string,
  type: ActionLogType,
  action: RelationshipShift,
  memory: MemoryKind,
  reportedNeeds?: CharacterNeeds,
): SimulationLogEvent {
  const existing = pairEventThisTick(world, type, initiatorId, otherId);

  if (existing) return existing;

  const event: ActionLogEvent = {
    eventId: nextEventId(world),
    type,
    tick: world.tick,
    elapsedSeconds: world.elapsedSeconds,
    participants: sortedPair(initiatorId, otherId),
    location: { x: Position.x[initiatorEid], y: Position.y[initiatorEid] },
    payload: {
      action,
      result: 'completed',
      initiator: initiatorId,
      ...(reportedNeeds ? { reportedNeeds } : {}),
    },
  };

  append(world, event);
  rememberMeeting(world, initiatorId, otherId, event.eventId, world.tick, action);
  rememberEvent(world, memory, event.eventId, initiatorId, otherId);

  if (reportedNeeds && (action === 'confide' || action === 'bluff')) {
    rememberBelief(world, otherId, initiatorId, reportedNeeds, event.eventId, world.tick, action);
  }

  return event;
}

export function recordGreeting(
  world: SimulationWorld,
  initiatorEid: number,
  initiatorId: string,
  otherId: string,
): SimulationLogEvent {
  return recordSocialCompletion(
    world,
    initiatorEid,
    initiatorId,
    otherId,
    'character.greeted',
    'greet',
    'greeting',
  );
}

export function recordComfort(
  world: SimulationWorld,
  initiatorEid: number,
  initiatorId: string,
  otherId: string,
): SimulationLogEvent {
  return recordSocialCompletion(
    world,
    initiatorEid,
    initiatorId,
    otherId,
    'character.comforted',
    'comfort',
    'comforting',
  );
}

export function recordKeeping(
  world: SimulationWorld,
  initiatorEid: number,
  initiatorId: string,
  otherId: string,
): SimulationLogEvent {
  return recordSocialCompletion(
    world,
    initiatorEid,
    initiatorId,
    otherId,
    'character.kept',
    'keep',
    'keeping',
  );
}

export function recordConfiding(
  world: SimulationWorld,
  initiatorEid: number,
  initiatorId: string,
  otherId: string,
): SimulationLogEvent {
  return recordSocialCompletion(
    world,
    initiatorEid,
    initiatorId,
    otherId,
    'character.confided',
    'confide',
    'confiding',
    statedNeeds(initiatorEid, true),
  );
}

export function recordGiving(
  world: SimulationWorld,
  initiatorEid: number,
  initiatorId: string,
  otherId: string,
): SimulationLogEvent | undefined {
  const moved = transferItem(world, initiatorId, otherId, CAMP_YIELD, CAMP_YIELD_QUANTITY);

  if (!moved) return undefined;

  const event: SimulationLogEvent = {
    eventId: nextEventId(world),
    type: 'item.transferred',
    tick: world.tick,
    elapsedSeconds: world.elapsedSeconds,
    participants: sortedPair(initiatorId, otherId),
    location: { x: Position.x[initiatorEid], y: Position.y[initiatorEid] },
    payload: {
      action: 'give',
      result: 'completed',
      initiator: initiatorId,
      item: CAMP_YIELD,
      quantity: CAMP_YIELD_QUANTITY,
    },
  };

  append(world, event);
  rememberMeeting(world, initiatorId, otherId, event.eventId, world.tick, 'give');
  rememberEvent(world, 'giving', event.eventId, initiatorId, otherId);

  return event;
}

// One food handed to someone who wants it. Same event type as a gift, with
// its own memory.
export function recordBringing(
  world: SimulationWorld,
  initiatorEid: number,
  initiatorId: string,
  otherId: string,
): SimulationLogEvent | undefined {
  const moved = transferItem(world, initiatorId, otherId, MEAL_ITEM, MEAL_QUANTITY);

  if (!moved) return undefined;

  const event: SimulationLogEvent = {
    eventId: nextEventId(world),
    type: 'item.transferred',
    tick: world.tick,
    elapsedSeconds: world.elapsedSeconds,
    participants: sortedPair(initiatorId, otherId),
    location: { x: Position.x[initiatorEid], y: Position.y[initiatorEid] },
    payload: {
      action: 'bring',
      result: 'completed',
      initiator: initiatorId,
      item: MEAL_ITEM,
      quantity: MEAL_QUANTITY,
    },
  };

  append(world, event);
  rememberMeeting(world, initiatorId, otherId, event.eventId, world.tick, 'bring');
  rememberEvent(world, 'bringing', event.eventId, initiatorId, otherId);

  return event;
}

export function recordBuying(
  world: SimulationWorld,
  initiatorEid: number,
  initiatorId: string,
  otherId: string,
): SimulationLogEvent | undefined {
  const moved = buyFood(world, initiatorId, otherId);

  if (!moved) return undefined;

  const event: SimulationLogEvent = {
    eventId: nextEventId(world),
    type: 'item.traded',
    tick: world.tick,
    elapsedSeconds: world.elapsedSeconds,
    participants: sortedPair(initiatorId, otherId),
    location: { x: Position.x[initiatorEid], y: Position.y[initiatorEid] },
    payload: {
      action: 'buy',
      result: 'completed',
      initiator: initiatorId,
      item: MEAL_ITEM,
      quantity: MEAL_QUANTITY,
      price: FOOD_PRICE,
    },
  };

  append(world, event);
  rememberMeeting(world, initiatorId, otherId, event.eventId, world.tick, 'buy');
  rememberEvent(world, 'trading', event.eventId, initiatorId, otherId);

  return event;
}

// One unit taken from a body. Same event type as a gift, with no meeting:
// the dead are not a trading partner.
export function recordLooting(
  world: SimulationWorld,
  initiatorEid: number,
  initiatorId: string,
  corpseId: string,
): SimulationLogEvent | undefined {
  const item = firstHeldItem(world, corpseId);

  if (!item || haulerOf(world, corpseId)) return undefined;
  if (!transferItem(world, corpseId, initiatorId, item, 1)) return undefined;

  const event: SimulationLogEvent = {
    eventId: nextEventId(world),
    type: 'item.transferred',
    tick: world.tick,
    elapsedSeconds: world.elapsedSeconds,
    participants: sortedPair(initiatorId, corpseId),
    location: { x: Position.x[initiatorEid], y: Position.y[initiatorEid] },
    payload: {
      action: 'loot',
      result: 'completed',
      initiator: initiatorId,
      item,
      quantity: 1,
    },
  };

  append(world, event);

  return event;
}

export function recordBluff(
  world: SimulationWorld,
  initiatorEid: number,
  initiatorId: string,
  otherId: string,
): SimulationLogEvent {
  return recordSocialCompletion(
    world,
    initiatorEid,
    initiatorId,
    otherId,
    'character.bluffed',
    'bluff',
    'bluffing',
    statedNeeds(initiatorEid, false),
  );
}

// The actions that are a meeting: each one is a fact between two people and
// counts toward their relationship.
const MEETING_ACTIONS: readonly ActionId[] = ['greet', 'comfort', 'keep', 'confide', 'bluff'];

// Labour that happens at a camp or a pile, and so makes the site theirs.
const SITE_LABOUR: readonly ActionId[] = ['work', 'gather', 'craft'];

export function recordActionEnding(
  world: SimulationWorld,
  eid: number,
  actorId: string,
  action: ActionId,
  result: ActionResult,
  otherId?: string,
): SimulationLogEvent | undefined {
  // A site is read before the labour changes it: the last unit of a pile
  // removes the pile.
  if (result === 'completed' && SITE_LABOUR.includes(action)) noteLabour(world, eid, actorId);

  const event = endAction(world, eid, actorId, action, result, otherId);

  if (event && result === 'completed' && otherId && MEETING_ACTIONS.includes(action)) {
    noteMeeting(world, actorId, otherId);
  }

  return event;
}

function endAction(
  world: SimulationWorld,
  eid: number,
  actorId: string,
  action: ActionId,
  result: ActionResult,
  otherId?: string,
): SimulationLogEvent | undefined {
  if (action === 'greet' && result === 'completed') {
    if (!otherId) return undefined;

    return recordGreeting(world, eid, actorId, otherId);
  }

  if (action === 'comfort' && result === 'completed') {
    if (!otherId) return undefined;

    return recordComfort(world, eid, actorId, otherId);
  }

  if (action === 'keep' && result === 'completed') {
    if (!otherId) return undefined;

    return recordKeeping(world, eid, actorId, otherId);
  }

  if (action === 'confide' && result === 'completed') {
    if (!otherId) return undefined;

    return recordConfiding(world, eid, actorId, otherId);
  }

  if (action === 'bluff' && result === 'completed') {
    if (!otherId) return undefined;

    return recordBluff(world, eid, actorId, otherId);
  }

  if (action === 'give' && result === 'completed') {
    if (!otherId) return undefined;

    return recordGiving(world, eid, actorId, otherId);
  }

  if (action === 'buy' && result === 'completed') {
    if (!otherId) return undefined;

    return recordBuying(world, eid, actorId, otherId);
  }

  if (action === 'bring' && result === 'completed') {
    if (!otherId) return undefined;

    return recordBringing(world, eid, actorId, otherId);
  }

  if (action === 'loot' && result === 'completed') {
    if (!otherId) return undefined;

    return recordLooting(world, eid, actorId, otherId);
  }

  if (action === 'burn' && result === 'completed') {
    if (!otherId) return undefined;

    return recordBurning(world, eid, actorId, otherId);
  }

  if (action === 'haul' && result === 'completed') {
    if (!otherId) return undefined;

    return recordHauling(world, eid, actorId, otherId);
  }

  if (action === 'bury' && result === 'completed') {
    if (!otherId) return undefined;

    return recordBurial(world, eid, actorId, otherId);
  }

  let produced = false;

  if (action === 'work' && result === 'completed') {
    grantItem(world, actorId, CAMP_YIELD, CAMP_YIELD_QUANTITY * labourYield(eid, action));
    produced = true;
  }

  if (action === 'gather' && result === 'completed') {
    // A skilled gatherer takes a second unit when the pile still has one.
    for (let i = 0; i < labourYield(eid, action); i++) {
      const taken = takeResource(world, Position.x[eid], Position.y[eid]);

      if (!taken) break;

      grantItem(world, actorId, taken.item, taken.quantity);
      produced = true;
    }
  }

  if (action === 'craft' && result === 'completed') {
    if (spendItem(world, actorId, CRAFT_INPUT, CRAFT_QUANTITY)) {
      grantItem(world, actorId, CRAFT_OUTPUT, CRAFT_QUANTITY * labourYield(eid, action));
      produced = true;
    }
  }

  if (result === 'completed') practise(eid, action);

  if (action === 'dine' && result === 'completed') {
    if (spendItem(world, actorId, MEAL_ITEM, MEAL_QUANTITY)) {
      Needs.hunger[eid] = Math.min(Needs.hunger[eid], HUNGER_RECOVERED_AT);
    }
  }

  if (result === 'completed' && (action === 'idle' || action === 'move')) {
    return undefined;
  }

  const ended = append(world, {
    eventId: nextEventId(world),
    type: 'action.ended',
    tick: world.tick,
    elapsedSeconds: world.elapsedSeconds,
    participants: otherId ? sortedPair(actorId, otherId) : [actorId],
    location: { x: Position.x[eid], y: Position.y[eid] },
    payload: { action, result, initiator: actorId },
  });

  if (produced) {
    const change = practiseOther(world, eid, actorId, action);
    if (change) {
      append(world, {
        eventId: nextEventId(world),
        type: 'character.professionChanged',
        tick: world.tick,
        elapsedSeconds: world.elapsedSeconds,
        participants: [actorId],
        location: { x: Position.x[eid], y: Position.y[eid] },
        payload: change,
      });
    }
  }

  return ended;
}

// One fact per intervention. It names the characters it touched, or
// nobody when it changed a place.
export function recordIntervention<TType extends InterventionLogType>(
  world: SimulationWorld,
  type: TType,
  participants: string[],
  location: { x: number; y: number },
  payload: InterventionLogPayloads[TType],
): InterventionLogEvent {
  const event = {
    eventId: nextEventId(world),
    type,
    tick: world.tick,
    elapsedSeconds: world.elapsedSeconds,
    participants,
    location,
    payload,
  } as InterventionLogEvent;

  append(world, event);
  return event;
}

// One fact about one character outside any action or command. The payload
// can read the event's own id, which is how a quest takes its id.
export function recordLifecycleEvent<TType extends LifecycleLogType>(
  world: SimulationWorld,
  type: TType,
  characterId: string,
  location: { x: number; y: number },
  payload: (eventId: string) => LifecycleLogPayloads[TType],
): LifecycleLogEvent {
  const eventId = nextEventId(world);
  const event = {
    eventId,
    type,
    tick: world.tick,
    elapsedSeconds: world.elapsedSeconds,
    participants: [characterId],
    location,
    payload: payload(eventId),
  } as LifecycleLogEvent;

  append(world, event);
  return event;
}

// World-level fact: who changed the running director, and to what.
export function recordDirectorConfigured(
  world: SimulationWorld,
  payload: LifecycleLogPayloads['director.configured'],
): LifecycleLogEvent {
  return append(world, {
    eventId: nextEventId(world),
    type: 'director.configured',
    tick: world.tick,
    elapsedSeconds: world.elapsedSeconds,
    participants: [],
    location: { x: 0, y: 0 },
    payload,
  }) as LifecycleLogEvent;
}

export function recordDeath(
  world: SimulationWorld,
  eid: number,
  characterId: string,
  cause: DeathCause,
  ageSeconds: number,
): SimulationLogEvent {
  return append(world, {
    eventId: nextEventId(world),
    type: 'character.died',
    tick: world.tick,
    elapsedSeconds: world.elapsedSeconds,
    participants: [characterId],
    location: { x: Position.x[eid], y: Position.y[eid] },
    payload: { cause, ageSeconds },
  });
}

export function recordDecay(
  world: SimulationWorld,
  eid: number,
  characterId: string,
  ageSeconds: number,
  diedAt: number,
): SimulationLogEvent {
  return append(world, {
    eventId: nextEventId(world),
    type: 'character.decayed',
    tick: world.tick,
    elapsedSeconds: world.elapsedSeconds,
    participants: [characterId],
    location: { x: Position.x[eid], y: Position.y[eid] },
    payload: { cause: 'decay', ageSeconds, diedAt },
  });
}

// Burn a body in place. Any stacks still on it vanish with it, the same
// rule as decay. Adjacent living attendees share a meeting bump.
export function recordBurning(
  world: SimulationWorld,
  initiatorEid: number,
  initiatorId: string,
  corpseId: string,
): SimulationLogEvent | undefined {
  const corpseEid = world.entityIds.get(corpseId);

  if (corpseEid === undefined || haulerOf(world, corpseId) !== undefined) return undefined;

  const attendees = adjacentAttendees(world, initiatorId, corpseId);
  const participants = [...new Set([...attendees, corpseId])].sort((left, right) => (
    left < right ? -1 : left > right ? 1 : 0
  ));

  const event: ActionLogEvent = {
    eventId: nextEventId(world),
    type: 'character.burned',
    tick: world.tick,
    elapsedSeconds: world.elapsedSeconds,
    participants,
    location: { x: Position.x[initiatorEid], y: Position.y[initiatorEid] },
    payload: {
      action: 'burn',
      result: 'completed',
      initiator: initiatorId,
      attendees,
    },
  };

  append(world, event);

  for (let i = 0; i < attendees.length; i++) {
    for (let j = i + 1; j < attendees.length; j++) {
      rememberMeeting(world, attendees[i]!, attendees[j]!, event.eventId, world.tick, 'burn');
    }
  }

  closeGatheringForCorpse(world, corpseId);
  // Leftover stacks vanish with the body, the same rule as decay.
  removeCharacter(world, corpseId);

  return event;
}

// Take the body. Stacks stay on it until burial, burn, or decay.
export function recordHauling(
  world: SimulationWorld,
  initiatorEid: number,
  initiatorId: string,
  corpseId: string,
): SimulationLogEvent | undefined {
  if (!startHaul(world, initiatorId, corpseId)) return undefined;

  const event: ActionLogEvent = {
    eventId: nextEventId(world),
    type: 'character.hauled',
    tick: world.tick,
    elapsedSeconds: world.elapsedSeconds,
    participants: sortedPair(initiatorId, corpseId),
    location: { x: Position.x[initiatorEid], y: Position.y[initiatorEid] },
    payload: {
      action: 'haul',
      result: 'completed',
      initiator: initiatorId,
    },
  };

  append(world, event);
  return event;
}

// Bury a hauled body on the burial ground. Leftover stacks vanish with it.
export function recordBurial(
  world: SimulationWorld,
  initiatorEid: number,
  initiatorId: string,
  corpseId: string,
): SimulationLogEvent | undefined {
  const corpseEid = world.entityIds.get(corpseId);

  if (corpseEid === undefined) return undefined;

  const event: ActionLogEvent = {
    eventId: nextEventId(world),
    type: 'character.buried',
    tick: world.tick,
    elapsedSeconds: world.elapsedSeconds,
    participants: sortedPair(initiatorId, corpseId),
    location: { x: Position.x[initiatorEid], y: Position.y[initiatorEid] },
    payload: {
      action: 'bury',
      result: 'completed',
      initiator: initiatorId,
    },
  };

  append(world, event);
  closeGatheringForCorpse(world, corpseId);
  removeCharacter(world, corpseId);

  return event;
}

export function historyFor(world: SimulationWorld, id: string): SimulationLogEvent[] {
  return eventsFor(world, id);
}

export function historyForPair(
  world: SimulationWorld,
  a: string,
  b: string,
): SimulationLogEvent[] {
  return eventsForPair(world, a, b);
}
