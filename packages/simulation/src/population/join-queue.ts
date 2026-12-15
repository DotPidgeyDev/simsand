import type { JoinQueueEntry } from '@simsand/shared';

import type { SimulationWorld } from '../core/world.js';

const ROMAN_ONES = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'];
const ROMAN_TENS = ['', 'X', 'XX', 'XXX', 'XL', 'L'];
const TRAILING_ROMAN = /\s+[IVXLCDM]+$/iu;

export function toRoman(value: number): string {
  if (!Number.isInteger(value) || value < 1 || value > 50) {
    return String(value);
  }

  const tens = Math.floor(value / 10);
  const ones = value % 10;

  return `${ROMAN_TENS[tens] ?? ''}${ROMAN_ONES[ones] ?? ''}`;
}

// Strip a trailing Roman suffix so "Ada II" requeues as Ada III, not Ada II II.
export function baseDisplayName(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  const cleaned = trimmed.replace(TRAILING_ROMAN, '').trim();

  return cleaned.length > 0 ? cleaned.slice(0, 48) : 'Viewer';
}

export function sequentialDisplayName(base: string, lifeIndex: number): string {
  const name = baseDisplayName(base);

  if (lifeIndex <= 1) return name;

  return `${name} ${toRoman(lifeIndex)}`;
}

export function queueIndexFor(world: SimulationWorld, viewerId: string): number {
  return world.joinQueue.findIndex((entry) => entry.viewerId === viewerId);
}

export function isQueued(world: SimulationWorld, viewerId: string): boolean {
  return queueIndexFor(world, viewerId) >= 0;
}

export function enqueueViewer(
  world: SimulationWorld,
  viewerId: string,
  displayName: string,
): JoinQueueEntry {
  const lifeIndex = (world.viewerLifeCounts.get(viewerId) ?? 0) + 1;
  const entry: JoinQueueEntry = {
    viewerId,
    displayName: baseDisplayName(displayName),
    lifeIndex,
    enqueuedAt: world.elapsedSeconds,
  };

  world.joinQueue.push(entry);
  return entry;
}

export function leaveQueue(world: SimulationWorld, viewerId: string): boolean {
  const index = queueIndexFor(world, viewerId);

  if (index < 0) return false;

  world.joinQueue.splice(index, 1);
  return true;
}

export function takeNextQueued(world: SimulationWorld): JoinQueueEntry | undefined {
  return world.joinQueue.shift();
}
