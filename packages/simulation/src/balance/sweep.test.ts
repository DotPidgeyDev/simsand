import { afterEach, describe, it } from 'vitest';

import { applyTuning, tuning, tuningDefaults } from '../tuning.js';
import { formatBalanceReport, runBalanceReport } from './report.js';

afterEach(() => {
  Object.assign(tuning, tuningDefaults);
});

// Manual Feedback sweep — not a CI gate. Run with:
// pnpm --filter @simsand/simulation exec vitest run src/balance/sweep.test.ts
describe('needs balance sweep', () => {
  it('prints seed 12345 under a few gain-rate candidates', () => {
    const sweeps: Array<{ label: string; env: Record<string, string> }> = [
      { label: 'defaults', env: {} },
      {
        label: 'hunger/thirst -20%',
        env: {
          SIMSAND_HUNGER_GAIN_PER_SECOND: '0.0032',
          SIMSAND_THIRST_GAIN_PER_SECOND: '0.0032',
        },
      },
      {
        label: 'hunger/thirst -35%',
        env: {
          SIMSAND_HUNGER_GAIN_PER_SECOND: '0.0026',
          SIMSAND_THIRST_GAIN_PER_SECOND: '0.0026',
        },
      },
      {
        label: 'all gains -20%',
        env: {
          SIMSAND_HUNGER_GAIN_PER_SECOND: '0.0032',
          SIMSAND_THIRST_GAIN_PER_SECOND: '0.0032',
          SIMSAND_FATIGUE_GAIN_PER_SECOND: '0.012',
        },
      },
    ];

    for (const sweep of sweeps) {
      Object.assign(tuning, tuningDefaults);
      applyTuning(sweep.env);
      const report = runBalanceReport({ seed: 12345, population: 20, minutes: 10 });
      console.log(`--- ${sweep.label}`);
      console.log(formatBalanceReport(report));
    }
  }, 120_000);
});
