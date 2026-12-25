import { describe, expect, it } from 'vitest';

import {
  CYCLE_SECONDS,
  DAWN_SECONDS,
  DAY_SECONDS,
  DUSK_SECONDS,
  circadianAt,
  cycleSecondsAt,
  dayPhaseLabel,
  dayWashStrength,
} from './circadian.js';

describe('circadianAt', () => {
  it('starts a new world in the morning and wraps a full cycle', () => {
    expect(circadianAt(0)).toMatchObject({
      phase: 'dawn',
      restAt: 0.8,
      fatigueQuietAt: 0.8,
      bedtime: false,
    });
    expect(circadianAt(DAWN_SECONDS).phase).toBe('day');
    expect(cycleSecondsAt(CYCLE_SECONDS)).toBe(0);
    expect(circadianAt(CYCLE_SECONDS).phase).toBe('dawn');
  });

  it('ramps the rest line through dusk and holds the night line', () => {
    const dusk = circadianAt(DAY_SECONDS - DUSK_SECONDS / 2);
    const night = circadianAt(DAY_SECONDS);

    expect(dusk.phase).toBe('dusk');
    expect(dusk.bedtime).toBe(true);
    expect(dusk.restAt).toBeGreaterThan(0.3);
    expect(dusk.restAt).toBeLessThan(0.8);
    expect(night).toMatchObject({
      phase: 'night',
      restAt: 0.3,
      fatigueQuietAt: 0.3,
      bedtime: true,
    });
  });

  it('eases the stream wash through dawn and dusk, and holds day and night', () => {
    expect(dayWashStrength(0)).toBe(1);
    expect(dayPhaseLabel(circadianAt(0).phase)).toBe('Dawn');
    expect(dayWashStrength(DAWN_SECONDS / 2)).toBeCloseTo(0.5);
    expect(dayWashStrength(DAWN_SECONDS)).toBe(0);
    expect(dayPhaseLabel(circadianAt(DAWN_SECONDS).phase)).toBe('Day');

    const duskStart = DAY_SECONDS - DUSK_SECONDS;
    expect(dayWashStrength(duskStart)).toBe(0);
    expect(dayWashStrength(duskStart + DUSK_SECONDS / 2)).toBeCloseTo(0.5);
    expect(dayPhaseLabel(circadianAt(duskStart).phase)).toBe('Dusk');
    expect(dayWashStrength(DAY_SECONDS)).toBe(1);
    expect(dayPhaseLabel(circadianAt(DAY_SECONDS).phase)).toBe('Night');
    expect(dayWashStrength(CYCLE_SECONDS - 0.1)).toBe(1);
  });
});
