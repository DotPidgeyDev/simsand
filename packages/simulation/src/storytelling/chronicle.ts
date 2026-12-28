import { EXPEDITIONS, EXPEDITION_TALE_LINES, isActionLogEvent, isInterventionLogEvent, isLifecycleLogEvent } from '@simsand/shared';
import type {
  InventoryStack,
  ActionId,
  ActionLogEvent,
  ChronicleEntry,
  ChronicleTier,
  DeathCause,
  DirectorReason,
  InterventionLogEvent,
  LifecycleLogEvent,
  QuestAbandonReason,
  SimulationLogEvent,
  SimulationLogType,
} from '@simsand/shared';

// Labour completions stay on `action.ended` (no second event model). They
// score as minor so the stream feed stays quiet while expression can still
// offer a rare bubble.
const LABOUR_ACTIONS = ['work', 'gather', 'craft', 'dine'] as const satisfies readonly ActionId[];

type LabourAction = (typeof LABOUR_ACTIONS)[number];

function isLabourAction(action: ActionId): action is LabourAction {
  return (LABOUR_ACTIONS as readonly string[]).includes(action);
}

import type { SimulationWorld } from '../core/world.js';
import { pairKey } from '../social/relationships.js';

// Consequential log types for stream presentation. Ordinary action.ended
// noise stays out. Scores choose a tier; they do not change simulation.
const SIGNIFICANCE: Partial<Record<SimulationLogType, { score: number; tier: ChronicleTier }>> = {
  'character.greeted': { score: 0.35, tier: 'notable' },
  'character.comforted': { score: 0.45, tier: 'notable' },
  'character.kept': { score: 0.4, tier: 'notable' },
  'character.confided': { score: 0.55, tier: 'significant' },
  'character.bluffed': { score: 0.5, tier: 'notable' },
  'item.transferred': { score: 0.5, tier: 'notable' },
  'item.traded': { score: 0.55, tier: 'significant' },
  // Burning rite: camera zooms. Decay stays notable without a pulse.
  'character.burned': { score: 0.85, tier: 'dramatic' },
  'character.hauled': { score: 0.45, tier: 'notable' },
  'character.professionChanged': { score: 0.45, tier: 'notable' },
  'character.buried': { score: 0.8, tier: 'dramatic' },
  'intervention.blessed': { score: 0.85, tier: 'dramatic' },
  'intervention.cursed': { score: 0.85, tier: 'dramatic' },
  'intervention.bounty': { score: 0.6, tier: 'significant' },
  'intervention.gifted': { score: 0.6, tier: 'significant' },
  'character.died': { score: 0.9, tier: 'dramatic' },
  // Feed only: decay clears clutter without another camera pulse.
  'character.decayed': { score: 0.35, tier: 'notable' },
  // Setting out is feed-worthy; giving up stays quiet. Arrival notifies;
  // the encounter is the spotlight payoff.
  'quest.started': { score: 0.4, tier: 'notable' },
  'quest.abandoned': { score: 0.3, tier: 'minor' },
  'quest.completed': { score: 0.6, tier: 'significant' },
  'character.encountered': { score: 0.85, tier: 'dramatic' },
  // Arrival tiers are chosen in arrivalSignificance (first refill notable;
  // later refills and viewer join-queue intros dramatic).
  'character.arrived': { score: 0.4, tier: 'notable' },
  // Admin/system spawn and explicit remove — feed only.
  'character.created': { score: 0.35, tier: 'notable' },
  'character.removed': { score: 0.35, tier: 'notable' },
  // Operator audit; stays out of the stream feed.
  'director.configured': { score: 0.2, tier: 'minor' },
};

function arrivalSignificance(
  event: Extract<SimulationLogEvent, { type: 'character.arrived' }>,
  // How many character.arrived facts already exist before this one.
  priorArrivals: number,
): { score: number; tier: ChronicleTier } {
  if (event.payload.reason === 'join_queue' || priorArrivals > 0) {
    return { score: 0.85, tier: 'dramatic' };
  }

  // First refill after world start stays feed-only.
  return { score: 0.4, tier: 'notable' };
}

// A journey keeps its tiers. A small errand is a quiet moment: setting out and
// giving up stay out of the feed, finishing is feed-worthy, and none of them
// move the camera.
function questSignificance(
  event: Extract<LifecycleLogEvent, { type: 'quest.started' | 'quest.completed' | 'quest.abandoned' }>,
): { score: number; tier: ChronicleTier } | undefined {
  if (event.payload.kind === 'journey' || event.payload.kind === 'expedition') return undefined;

  if (event.type === 'quest.completed') return { score: 0.5, tier: 'notable' };

  return { score: 0.2, tier: 'minor' };
}

function pairIds(event: ActionLogEvent): { initiator: string; other: string } | undefined {
  const initiator = event.payload.initiator ?? event.participants[0];
  const other = event.participants.find((id) => id !== initiator) ?? event.participants[1];

  if (!initiator || !other) return undefined;

  return { initiator, other };
}

function summaryFor(event: SimulationLogEvent): string | undefined {
  if (isInterventionLogEvent(event)) return interventionSummary(event);
  if (isLifecycleLogEvent(event)) return lifecycleSummary(event);

  return actionSummary(event);
}

const DIED_OF: Record<DeathCause, string> = {
  old_age: 'old age',
};

const ABANDONED_BECAUSE: Record<QuestAbandonReason, string> = {
  expired: 'ran out of time',
  died: 'died on the way',
  target_lost: 'lost track of where they were going',
};

// Small quests name who they are about, and who sent them when an admin did.
function sentBy(event: Extract<LifecycleLogEvent, { type: 'quest.started' }>): string {
  const issuer = event.payload.assignedBy;

  return issuer ? `, sent by ${issuer.source} ${issuer.id}` : '';
}

function questStarted(event: Extract<LifecycleLogEvent, { type: 'quest.started' }>): string {
  const who = event.participants[0];
  const { kind, target, destination } = event.payload;

  if (kind === 'greet') return `${who} set out to meet ${target}${sentBy(event)}`;
  if (kind === 'visit') return `${who} set out to visit ${target}${sentBy(event)}`;
  if (kind === 'explore') return `${who} set out to explore (${destination.x}, ${destination.y})${sentBy(event)}`;
  if (kind === 'expedition') {
    const expedition = event.payload.expedition;

    if (expedition) {
      const article = expedition.difficulty === 'easy' ? 'an' : 'a';
      return `${who} left the village on ${article} ${expedition.difficulty} expedition ${EXPEDITIONS[expedition.id].purpose}${sentBy(event)}`;
    }

    return `${who} left the village on an expedition${sentBy(event)}`;
  }

  return `${who} set out on a journey to (${destination.x}, ${destination.y})`;
}

function stackList(stacks: readonly InventoryStack[]): string {
  const parts = stacks.map((stack) => `${stack.quantity} ${stack.item}`);

  if (parts.length <= 1) return parts.join('');

  return `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
}

// What the quest paid, so the feed shows why it mattered.
function questPayout(event: Extract<LifecycleLogEvent, { type: 'quest.completed' }>): string {
  const parts: string[] = [];

  if (event.payload.renown !== undefined) parts.push(`renown ${event.payload.renown}`);
  if (event.payload.reward) parts.push(`received ${event.payload.reward.quantity} ${event.payload.reward.item}`);

  return parts.length > 0 ? ` (${parts.join(', ')})` : '';
}

function questCompleted(event: Extract<LifecycleLogEvent, { type: 'quest.completed' }>): string {
  const who = event.participants[0];
  const { kind, target, destination } = event.payload;

  if (kind === 'greet') return `${who} greeted ${target} for the first time${questPayout(event)}`;
  if (kind === 'visit') return `${who} paid ${target} a visit${questPayout(event)}`;
  if (kind === 'explore') return `${who} explored (${destination.x}, ${destination.y}) for the first time${questPayout(event)}`;
  if (kind === 'expedition') {
    const { expedition, expeditionResult } = event.payload;

    if (expedition && expeditionResult) {
      const tale = event.payload.tale === undefined ? undefined : EXPEDITION_TALE_LINES[event.payload.tale];
      const after = tale ? `after ${tale}` : 'from the expedition';
      let ending: string;

      if (event.payload.outcome === 'success') {
        ending = expeditionResult.rewards.length > 0
          ? `with ${stackList(expeditionResult.rewards)}, and is blessed`
          : 'with no items, and is blessed';
      } else {
        ending = expeditionResult.lost.length > 0
          ? `lost ${stackList(expeditionResult.lost)}, and is burdened and shunned`
          : 'lost nothing, and is burdened and shunned';
      }

      return `${who} returned ${after}, ${ending} (${expedition.difficulty} expedition, renown ${event.payload.renown})`;
    }

    const ending = event.payload.outcome === 'success'
      ? 'with a haul, and is blessed'
      : 'empty-handed, burdened and shunned';
    const tale = event.payload.tale === undefined ? undefined : EXPEDITION_TALE_LINES[event.payload.tale];

    if (tale) return `${who} returned after ${tale}, ${ending} (renown ${event.payload.renown})`;

    return `${who} returned from the expedition ${ending} (renown ${event.payload.renown})`;
  }

  return `${who} reached the end of their journey`;
}

function questAbandoned(event: Extract<LifecycleLogEvent, { type: 'quest.abandoned' }>): string {
  const who = event.participants[0];
  const { kind, target, destination, reason } = event.payload;
  const because = ABANDONED_BECAUSE[reason];

  if (kind === 'greet') return `${who} gave up on meeting ${target}: ${because}`;
  if (kind === 'visit') return `${who} gave up on visiting ${target}: ${because}`;
  if (kind === 'explore') return `${who} gave up on exploring (${destination.x}, ${destination.y}): ${because}`;
  if (kind === 'expedition') {
    const expedition = event.payload.expedition;

    if (expedition) {
      return `${who} did not return from the ${expedition.difficulty} expedition ${EXPEDITIONS[expedition.id].purpose}: ${because}`;
    }

    return `${who} did not return from the expedition: ${because}`;
  }

  return `${who} gave up their journey: ${because}`;
}

function lifecycleSummary(event: LifecycleLogEvent): string {
  const who = event.participants[0];

  switch (event.type) {
    case 'character.died':
      return `${who} died of ${DIED_OF[event.payload.cause]}`;
    case 'character.decayed':
      return `${who}'s body faded away`;
    case 'character.professionChanged':
      return `${who} changed profession from ${event.payload.from} to ${event.payload.to}`;
    case 'quest.started':
      return questStarted(event);
    case 'quest.completed':
      return questCompleted(event);
    case 'quest.abandoned':
      return questAbandoned(event);
    case 'character.encountered':
      if (event.payload.encounter === 'traveller') return `${who} met a traveller who shared a meal`;

      return `${who} found a cache of ${event.payload.quantity} ${event.payload.item}`;
    case 'character.arrived':
      return `${who} arrived in the world`;
    case 'character.created':
      return `${who} was created`;
    case 'character.removed':
      return `${who} was removed`;
    case 'director.configured': {
      const { config, issuer } = event.payload;

      return config.enabled
        ? `${issuer.source} ${issuer.id} set the director (${enabledRules(config.rules)})`
        : `${issuer.source} ${issuer.id} turned the director off`;
    }
  }
}

function enabledRules(rules: Record<string, boolean>): string {
  const on = Object.entries(rules).filter(([, value]) => value).map(([rule]) => rule);

  return on.length > 0 ? on.join(', ') : 'no rules';
}

// Why the world director acted, appended to what it did.
const BECAUSE: Record<DirectorReason, string> = {
  mercy: ' in their hunger',
  scarcity: ' as piles ran low',
  kindness: ' for their kindness',
  hubris: ' for hoarding',
};

function interventionSummary(event: InterventionLogEvent): string {
  const reason = event.payload.reason;

  return interventionAct(event) + (reason ? BECAUSE[reason] : '');
}

function interventionAct(event: InterventionLogEvent): string {
  switch (event.type) {
    case 'intervention.blessed':
      return `${event.payload.target} was blessed`;
    case 'intervention.cursed':
      return `${event.payload.target} was cursed with ${event.payload.need}`;
    case 'intervention.bounty': {
      const x = Math.floor(event.location.x);
      const y = Math.floor(event.location.y);

      return `A bounty of ${event.payload.quantity} ${event.payload.item} appeared at (${x}, ${y})`;
    }
    case 'intervention.gifted':
      return `${event.payload.target} received ${event.payload.quantity} ${event.payload.item}`;
  }
}

function labourSummary(event: ActionLogEvent): string | undefined {
  if (event.payload.result !== 'completed' || !isLabourAction(event.payload.action)) {
    return undefined;
  }

  const who = event.payload.initiator ?? event.participants[0];

  if (!who) return undefined;

  switch (event.payload.action) {
    case 'work':
      return `${who} finished camp work`;
    case 'gather':
      return `${who} gathered from a pile`;
    case 'craft':
      return `${who} finished crafting`;
    case 'dine':
      return `${who} finished a meal`;
  }
}

function actionSummary(event: ActionLogEvent): string | undefined {
  if (event.payload.result !== 'completed') return undefined;

  if (event.type === 'action.ended') {
    return labourSummary(event);
  }

  const pair = pairIds(event);

  if (!pair) return undefined;

  const { initiator, other } = pair;

  switch (event.type) {
    case 'character.greeted':
      return `${initiator} met ${other}`;
    case 'character.comforted':
      return `${initiator} comforted ${other}`;
    case 'character.kept':
      return `${initiator} stayed with ${other}`;
    case 'character.confided':
      return `${initiator} confided in ${other}`;
    case 'character.bluffed':
      return `${initiator} bluffed ${other}`;
    case 'item.transferred': {
      const quantity = event.payload.quantity ?? 1;
      const item = event.payload.item ?? 'goods';

      if (event.payload.action === 'bring') return `${initiator} brought ${quantity} ${item} to ${other}`;
      if (event.payload.action === 'loot') return `${initiator} took ${quantity} ${item} from ${other}`;

      return `${initiator} gave ${quantity} ${item} to ${other}`;
    }
    case 'item.traded': {
      const quantity = event.payload.quantity ?? 1;
      const item = event.payload.item ?? 'food';
      const price = event.payload.price;

      if (price === undefined) {
        return `${initiator} bought ${quantity} ${item} from ${other}`;
      }

      return `${initiator} bought ${quantity} ${item} from ${other} for ${price} goods`;
    }
    case 'character.burned': {
      const attendees = event.payload.attendees ?? [initiator];
      const corpse = event.participants.find((id) => !attendees.includes(id)) ?? other;
      const guests = attendees.filter((id) => id !== initiator);

      if (guests.length === 0) return `${initiator} burned ${corpse}`;

      return `${initiator} burned ${corpse} with ${guests.length === 1 ? guests[0] : `${guests.length} others`} attending`;
    }
    case 'character.hauled':
      return `${initiator} hauled ${other}`;
    case 'character.buried':
      return `${initiator} buried ${other}`;
    default:
      return undefined;
  }
}

function speakerIdFor(event: SimulationLogEvent): string | null {
  if (isActionLogEvent(event)) {
    return event.payload.initiator ?? event.participants[0] ?? null;
  }

  if (isInterventionLogEvent(event)) {
    if (event.type === 'intervention.bounty') return null;

    return event.payload.target;
  }

  return event.participants[0] ?? null;
}

function labourSignificance(
  event: ActionLogEvent,
): { score: number; tier: ChronicleTier } | undefined {
  if (event.type !== 'action.ended' || event.payload.result !== 'completed') {
    return undefined;
  }

  if (!isLabourAction(event.payload.action)) return undefined;

  // Minor: expression may surface a bubble; the HTML feed stays quiet.
  return { score: 0.25, tier: 'minor' };
}

/** Score one log event into a chronicle entry, or skip it. */
function tintFor(world: SimulationWorld | undefined, event: SimulationLogEvent): ChronicleEntry['tint'] {
  if (!world || event.participants.length < 2) return undefined;

  const record = world.relationships.get(pairKey(event.participants[0]!, event.participants[1]!));
  if (!record) return undefined;
  if (record.valence < 0) return 'cool';
  if (record.valence >= 0.12 || record.meetings >= 4) return 'warm';
  return undefined;
}

export function chronicleEntryFromEvent(
  event: SimulationLogEvent,
  context: { priorArrivals?: number; world?: SimulationWorld } = {},
): ChronicleEntry | undefined {
  const significance = event.type === 'character.arrived'
    ? arrivalSignificance(event, context.priorArrivals ?? 0)
    : event.type === 'quest.started' || event.type === 'quest.completed' || event.type === 'quest.abandoned'
      ? (questSignificance(event) ?? SIGNIFICANCE[event.type])
      : isActionLogEvent(event)
        ? (SIGNIFICANCE[event.type] ?? labourSignificance(event))
        : SIGNIFICANCE[event.type];
  const summary = summaryFor(event);

  if (!significance || !summary) return undefined;

  const entry: ChronicleEntry = {
    eventId: event.eventId,
    type: event.type,
    tick: event.tick,
    elapsedSeconds: event.elapsedSeconds,
    participants: [...event.participants],
    speakerId: speakerIdFor(event),
    location: { ...event.location },
    score: significance.score,
    tier: significance.tier,
    summary,
  };
  const tint = tintFor(context.world, event);
  if (tint) entry.tint = tint;

  if (
    event.type === 'quest.completed'
    && event.payload.kind === 'expedition'
    && event.payload.outcome !== undefined
  ) {
    entry.expeditionOutcome = event.payload.outcome;
  }

  if (
    isActionLogEvent(event)
    && event.type === 'action.ended'
    && event.payload.result === 'completed'
    && isLabourAction(event.payload.action)
  ) {
    entry.action = event.payload.action;
  }

  return entry;
}

/** Filter and score a log window. Order matches the input (usually tick order). */
export function chronicleFromEvents(
  events: readonly SimulationLogEvent[],
  options: { priorArrivals?: number; world?: SimulationWorld } = {},
): ChronicleEntry[] {
  const entries: ChronicleEntry[] = [];
  let priorArrivals = options.priorArrivals ?? 0;

  for (const event of events) {
    const entry = chronicleEntryFromEvent(event, { priorArrivals, world: options.world });

    if (entry) entries.push(entry);
    if (event.type === 'character.arrived') priorArrivals += 1;
  }

  return entries;
}

function logSequence(event: SimulationLogEvent): number {
  return Number(event.eventId.slice('log-'.length));
}

// Scores the live-log events written since `cursor`, a previous
// `world.nextLogId`. Pass the returned cursor to the next call. Reads the
// tail of the log only, so the cost follows what is new, not the log size.
export function chronicleSince(
  world: SimulationWorld,
  cursor: number,
): { entries: ChronicleEntry[]; cursor: number } {
  let start = world.log.length;

  while (start > 0 && logSequence(world.log[start - 1]!) >= cursor) start--;

  let priorArrivals = 0;

  for (let i = 0; i < start; i++) {
    if (world.log[i]?.type === 'character.arrived') priorArrivals += 1;
  }

  return {
    entries: chronicleFromEvents(world.log.slice(start), { priorArrivals, world }),
    cursor: world.nextLogId,
  };
}
