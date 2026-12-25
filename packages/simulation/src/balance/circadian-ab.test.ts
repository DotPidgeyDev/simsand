import { afterEach, describe, it } from 'vitest';

import { applyTuning, tuning, tuningDefaults } from '../tuning.js';
import { formatBalanceReport, runBalanceReport } from './report.js';

const SEEDS = [12345, 7, 99];
const ARMS = [
  { label: 'full', multiplier: 1 },
  { label: 'half', multiplier: 0.5 },
  { label: 'quarter', multiplier: 0.25 },
  { label: 'zero', multiplier: 0 },
];

afterEach(() => {
  Object.assign(tuning, tuningDefaults);
});

// Manual A/B — not a CI gate. Run with:
// pnpm --filter @simsand/simulation exec vitest run src/balance/circadian-ab.test.ts
describe('circadian rest-rate A/B', () => {
  it('compares hunger and thirst gain while resting', () => {
    const rows: Array<{
      seed: number;
      label: string;
      social: number;
      labour: number;
      needCare: number;
      nightShelter: number;
      dayShelter: number;
    }> = [];

    for (const seed of SEEDS) {
      for (const arm of ARMS) {
        applyTuning({});
        tuning.restNeedGainMultiplier = arm.multiplier;
        const report = runBalanceReport({
          seed,
          population: 20,
          minutes: 40,
        });
        console.log(`--- seed ${seed} ${arm.label}`);
        console.log(formatBalanceReport(report));
        rows.push({
          seed,
          label: arm.label,
          social: report.completions.social,
          labour: report.completions.labour,
          needCare: report.actionShares.needCare,
          nightShelter: report.nightShelterShare,
          dayShelter: report.dayShelterShare,
        });
      }
    }

    console.log('--- summary');
    for (const seed of SEEDS) {
      const line = ARMS.map((arm) => {
        const row = rows.find((candidate) => candidate.seed === seed && candidate.label === arm.label)!;
        return `${arm.label} social ${row.social} labour ${row.labour} care ${(row.needCare * 100).toFixed(0)}% night ${(row.nightShelter * 100).toFixed(0)}% day ${(row.dayShelter * 100).toFixed(0)}%`;
      }).join(' | ');
      console.log(`seed ${seed}: ${line}`);
    }
  }, 600_000);
});
