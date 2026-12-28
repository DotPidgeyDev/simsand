import { EXPEDITIONS, EXPEDITION_TALE_LINES } from '@simsand/shared';
import type { InventoryStack, LifecycleLogEvent } from '@simsand/shared';

function stackList(stacks: readonly InventoryStack[]): string {
  const parts = stacks.map((stack) => `${stack.quantity} ${stack.item}`);

  if (parts.length <= 1) return parts.join('');

  return `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
}

export function expeditionStarted(event: Extract<LifecycleLogEvent, { type: 'quest.started' }>, sent: string): string {
  const who = event.participants[0];
  const expedition = event.payload.expedition;

  if (expedition) {
    const article = expedition.difficulty === 'easy' ? 'an' : 'a';
    return `${who} left the village on ${article} ${expedition.difficulty} expedition ${EXPEDITIONS[expedition.id].purpose}${sent}`;
  }

  return `${who} left the village on an expedition${sent}`;
}

export function expeditionCompleted(event: Extract<LifecycleLogEvent, { type: 'quest.completed' }>): string {
  const who = event.participants[0];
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

export function expeditionAbandoned(event: Extract<LifecycleLogEvent, { type: 'quest.abandoned' }>, because: string): string {
  const who = event.participants[0];
  const expedition = event.payload.expedition;

  if (expedition) {
    return `${who} did not return from the ${expedition.difficulty} expedition ${EXPEDITIONS[expedition.id].purpose}: ${because}`;
  }

  return `${who} did not return from the expedition: ${because}`;
}
