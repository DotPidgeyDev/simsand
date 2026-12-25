// Match the fatigue lines in needs.ts. Kept here so the clock does not
// import the needs system.
const DAY_REST_AT = 0.8;
const NIGHT_REST_AT = 0.3;

// One stream day. New worlds start at morning; a restore resumes from
// elapsedSeconds, which is already saved.
export const DAY_SECONDS = 15 * 60;
export const NIGHT_SECONDS = 5 * 60;
export const CYCLE_SECONDS = DAY_SECONDS + NIGHT_SECONDS;
// Last stretch of day: the rest line falls from the daytime high line
// toward the night line, so bedtime is a walk rather than a single cut.
export const DUSK_SECONDS = 90;
// Visual band only. Dawn lifts the night lines at once.
export const DAWN_SECONDS = 90;

export type DayPhase = 'dawn' | 'day' | 'dusk' | 'night';

export interface CircadianState {
  phase: DayPhase;
  // Seconds into the current cycle. Zero is morning.
  cycleSeconds: number;
  // Fatigue above this seeks and starts rest.
  restAt: number;
  // Fatigue at or below this counts as quiet for labour, social, and quests.
  fatigueQuietAt: number;
  // Dusk and night. New quests wait, and a sleeper holds the bed until dawn.
  bedtime: boolean;
}

export function cycleSecondsAt(elapsedSeconds: number): number {
  const wrapped = elapsedSeconds % CYCLE_SECONDS;

  return wrapped < 0 ? wrapped + CYCLE_SECONDS : wrapped;
}

export function circadianAt(elapsedSeconds: number): CircadianState {
  const cycleSeconds = cycleSecondsAt(elapsedSeconds);
  const duskStart = DAY_SECONDS - DUSK_SECONDS;

  if (cycleSeconds >= DAY_SECONDS) {
    return {
      phase: 'night',
      cycleSeconds,
      restAt: NIGHT_REST_AT,
      fatigueQuietAt: NIGHT_REST_AT,
      bedtime: true,
    };
  }

  if (cycleSeconds >= duskStart) {
    const t = (cycleSeconds - duskStart) / DUSK_SECONDS;
    const restAt = DAY_REST_AT + (NIGHT_REST_AT - DAY_REST_AT) * t;

    return {
      phase: 'dusk',
      cycleSeconds,
      restAt,
      fatigueQuietAt: restAt,
      bedtime: true,
    };
  }

  return {
    phase: cycleSeconds < DAWN_SECONDS ? 'dawn' : 'day',
    cycleSeconds,
    restAt: DAY_REST_AT,
    fatigueQuietAt: DAY_REST_AT,
    bedtime: false,
  };
}

// 0 in full day, 1 at full night. Dawn and dusk ease between those ends
// over their 90-second bands. The client turns this into a cool wash.
export function dayWashStrength(elapsedSeconds: number): number {
  const { phase, cycleSeconds } = circadianAt(elapsedSeconds);

  if (phase === 'night') return 1;
  if (phase === 'day') return 0;

  if (phase === 'dawn') {
    return 1 - cycleSeconds / DAWN_SECONDS;
  }

  const duskStart = DAY_SECONDS - DUSK_SECONDS;
  return (cycleSeconds - duskStart) / DUSK_SECONDS;
}

export function dayPhaseLabel(phase: DayPhase): string {
  return phase[0]!.toUpperCase() + phase.slice(1);
}
