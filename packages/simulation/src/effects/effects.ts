import type { EffectKind, EffectRecord } from '@simsand/shared';

import type { SimulationWorld } from '../core/world.js';

// While blessed, a need has to climb this high before it interrupts them.
// While burdened, it interrupts this early. The ordinary line is 0.8.
export const BLESSED_URGENT_AT = 0.95;
export const BURDENED_URGENT_AT = 0.6;
// The ordinary line, repeated here so this module does not import the actions.
export const ORDINARY_URGENT_AT = 0.8;

function records(world: SimulationWorld, characterId: string): EffectRecord[] {
  return world.effects.get(characterId) ?? [];
}

export function hasEffect(world: SimulationWorld, characterId: string, kind: EffectKind): boolean {
  return records(world, characterId).some((effect) => effect.kind === kind && effect.until > world.elapsedSeconds);
}

export function effectsFor(world: SimulationWorld, characterId: string): EffectRecord[] {
  return records(world, characterId)
    .filter((effect) => effect.until > world.elapsedSeconds)
    .map((effect) => ({ ...effect }));
}

// Starts an effect, or extends it when the same one is already running. A
// blessing and a burden undo each other, so the newer one replaces the older.
export function applyEffect(world: SimulationWorld, characterId: string, kind: EffectKind, seconds: number): void {
  const opposite: Partial<Record<EffectKind, EffectKind>> = { blessed: 'burdened', burdened: 'blessed' };
  const kept = records(world, characterId).filter((effect) => effect.kind !== kind && effect.kind !== opposite[kind]);
  const until = world.elapsedSeconds + seconds;
  const running = records(world, characterId).find((effect) => effect.kind === kind);

  kept.push({ characterId, kind, until: Math.max(until, running?.until ?? 0) });
  world.effects.set(characterId, kept);
}

// The line at which any need interrupts this character.
export function urgentLineFor(world: SimulationWorld, characterId: string): number {
  if (hasEffect(world, characterId, 'burdened')) return BURDENED_URGENT_AT;
  if (hasEffect(world, characterId, 'blessed')) return BLESSED_URGENT_AT;

  return ORDINARY_URGENT_AT;
}

export function isShunned(world: SimulationWorld, characterId: string): boolean {
  return hasEffect(world, characterId, 'shunned');
}

// Away on an expedition. They are alive but not in the village.
export function isAway(world: SimulationWorld, characterId: string): boolean {
  return world.quests.get(characterId)?.kind === 'expedition';
}

// Drops effects that have run out. Runs once a tick.
export function expireEffects(world: SimulationWorld): void {
  for (const [characterId, list] of world.effects) {
    const kept = list.filter((effect) => effect.until > world.elapsedSeconds);

    if (kept.length === 0) world.effects.delete(characterId);
    else if (kept.length !== list.length) world.effects.set(characterId, kept);
  }
}
