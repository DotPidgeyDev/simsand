// Provisional speeds for the needs and the lifespan. The defaults keep a meal
// visible within a few minutes. A life is 6 hours per constitution point, so
// constitution 1 lives 6 hours and constitution 10 lives 60. Override any of
// them with the matching SIMSAND_ environment variable when starting the server.
export const tuningDefaults = {
  lifespanPerConstitutionSeconds: 6 * 60 * 60,
  // How long a body stays on the map after death before it is removed.
  corpseSeconds: 10 * 60,
  fatigueGainPerSecond: 0.015,
  fatigueRecoveryPerSecond: 0.025,
  // Feedback balance (2026-12-15): 0.004 spent ~48% in need-care; 0.0032
  // frees labour without collapsing quiet. Follow-up A/B (2026-12-17):
  // raising gains crowds care / squeezes labour; lowering frees wander
  // and labour but does not reliably raise social — prefer shelter/linger
  // hubs for meetup density (docs/roadmap/notes/12-from-11.md).
  hungerGainPerSecond: 0.0032,
  hungerRecoveryPerSecond: 0.02,
  thirstGainPerSecond: 0.0032,
  thirstRecoveryPerSecond: 0.02,
  // Hunger and thirst gain while resting, as a share of the daytime rate.
  // Half the daytime rate. Circadian A/B (2026-12-24) kept this default.
  restNeedGainMultiplier: 0.5,
};

export const tuning = { ...tuningDefaults };

const RATE_ENV = {
  lifespanPerConstitutionSeconds: 'SIMSAND_LIFESPAN_PER_CONSTITUTION_SECONDS',
  corpseSeconds: 'SIMSAND_CORPSE_SECONDS',
  fatigueGainPerSecond: 'SIMSAND_FATIGUE_GAIN_PER_SECOND',
  fatigueRecoveryPerSecond: 'SIMSAND_FATIGUE_RECOVERY_PER_SECOND',
  hungerGainPerSecond: 'SIMSAND_HUNGER_GAIN_PER_SECOND',
  hungerRecoveryPerSecond: 'SIMSAND_HUNGER_RECOVERY_PER_SECOND',
  thirstGainPerSecond: 'SIMSAND_THIRST_GAIN_PER_SECOND',
  thirstRecoveryPerSecond: 'SIMSAND_THIRST_RECOVERY_PER_SECOND',
  restNeedGainMultiplier: 'SIMSAND_REST_NEED_GAIN_MULTIPLIER',
} as const;

export function applyTuning(env: Record<string, string | undefined> = process.env): void {
  for (const key of Object.keys(tuningDefaults) as (keyof typeof tuningDefaults)[]) {
    const allowZero = key !== 'lifespanPerConstitutionSeconds';
    tuning[key] = readTuningNumber(RATE_ENV[key], env[RATE_ENV[key]], tuningDefaults[key], allowZero);
  }
}

export function readTuningNumber(
  name: string,
  raw: string | undefined,
  fallback: number,
  allowZero: boolean,
): number {
  if (raw === undefined || raw.trim() === '') return fallback;

  const value = Number(raw);

  if (!Number.isFinite(value) || value < 0 || (!allowZero && value === 0)) {
    const bound = allowZero ? 'zero or more' : 'greater than zero';
    throw new Error(`${name} must be a finite number ${bound}`);
  }

  return value;
}
