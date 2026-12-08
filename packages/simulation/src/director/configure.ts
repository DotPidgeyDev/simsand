import { DIRECTOR_REASONS, DOMAIN_EVENT_VERSION } from '@simsand/shared';
import type {
  CommandResult,
  DirectorConfig,
  DirectorConfigureParams,
  DirectorReason,
  SimulationCommand,
} from '@simsand/shared';

import type { SimulationRunner } from '../core/runner.js';
import { recordDirectorConfigured } from '../log/events.js';

import { directorDefaults } from './settings.js';
import type { DirectorSettings } from './settings.js';

type NumericSetting = Exclude<keyof DirectorSettings, 'rules'>;

const NUMERIC_RULES: Record<NumericSetting, { allowZero: boolean; integer?: boolean }> = {
  checkSeconds: { allowZero: false },
  actSeconds: { allowZero: true },
  targetSeconds: { allowZero: true },
  mercyAfterSeconds: { allowZero: true },
  mercyRadius: { allowZero: true },
  kindnessWindowSeconds: { allowZero: false },
  kindnessActs: { allowZero: false, integer: true },
  hoardMinItems: { allowZero: false, integer: true },
  hoardFactor: { allowZero: false },
  scarcityBounty: { allowZero: false, integer: true },
};

export function directorConfigOf(runner: SimulationRunner): DirectorConfig {
  const settings = runner.director ?? directorDefaults;

  return {
    enabled: runner.director !== null,
    rules: { ...settings.rules },
    checkSeconds: settings.checkSeconds,
    actSeconds: settings.actSeconds,
    targetSeconds: settings.targetSeconds,
    mercyAfterSeconds: settings.mercyAfterSeconds,
    mercyRadius: settings.mercyRadius,
    kindnessWindowSeconds: settings.kindnessWindowSeconds,
    kindnessActs: settings.kindnessActs,
    hoardMinItems: settings.hoardMinItems,
    hoardFactor: settings.hoardFactor,
    scarcityBounty: settings.scarcityBounty,
  };
}

// Applies a patch to the running director. Startup env is unchanged.
export function configureDirector(
  runner: SimulationRunner,
  command: Extract<SimulationCommand, { type: 'director.configure' }>,
): CommandResult {
  const patch = command.params;

  try {
    const next = mergeDirector(runner.director, patch);
    runner.director = next;
  } catch (error) {
    return {
      commandId: command.commandId,
      status: 'rejected',
      reason: 'invalid_command',
      message: error instanceof Error ? error.message : String(error),
    };
  }

  const config = directorConfigOf(runner);
  const logEvent = recordDirectorConfigured(runner.world, {
    commandId: command.commandId,
    issuer: command.issuer,
    config,
  });

  return {
    commandId: command.commandId,
    status: 'applied',
    tick: runner.clock.tick,
    events: [{
      eventId: crypto.randomUUID(),
      type: 'director.configured',
      version: DOMAIN_EVENT_VERSION,
      tick: runner.clock.tick,
      elapsedSeconds: runner.clock.elapsedSeconds,
      causedByCommandId: command.commandId,
      payload: { logEventId: logEvent.eventId, config },
    }],
  };
}

function mergeDirector(
  current: Readonly<DirectorSettings> | null,
  patch: DirectorConfigureParams,
): DirectorSettings | null {
  const enabled = patch.enabled ?? current !== null;

  if (!enabled) return null;

  const base: DirectorSettings = {
    ...(current ?? directorDefaults),
    rules: { ...(current ?? directorDefaults).rules },
  };

  if (patch.rules) {
    for (const [rule, on] of Object.entries(patch.rules) as Array<[DirectorReason, boolean | undefined]>) {
      if (on === undefined) continue;
      if (!(DIRECTOR_REASONS as readonly string[]).includes(rule)) {
        throw new Error(`Unknown director rule: ${rule}`);
      }
      if (typeof on !== 'boolean') throw new Error(`Director rule ${rule} must be true or false`);
      base.rules[rule] = on;
    }
  }

  for (const key of Object.keys(NUMERIC_RULES) as NumericSetting[]) {
    const value = patch[key];
    if (value === undefined) continue;
    base[key] = validatedNumber(key, value);
  }

  return base;
}

function validatedNumber(key: NumericSetting, value: number): number {
  const { allowZero, integer } = NUMERIC_RULES[key];

  if (!Number.isFinite(value)) throw new Error(`${key} must be a finite number`);
  if (integer && !Number.isInteger(value)) throw new Error(`${key} must be a whole number`);
  if (allowZero ? value < 0 : value <= 0) {
    throw new Error(`${key} must be ${allowZero ? 'zero or more' : 'greater than zero'}`);
  }

  return value;
}
