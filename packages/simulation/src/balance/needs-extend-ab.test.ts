import { afterEach, describe, it } from 'vitest';

import { applyTuning, tuning, tuningDefaults } from '../tuning.js';
import { formatBalanceReport, runBalanceReport } from './report.js';

const SEEDS = [12345, 7, 99];

afterEach(() => {
  Object.assign(tuning, tuningDefaults);
});

// Manual A/B — not a CI gate. Run with:
// pnpm --filter @simsand/simulation exec vitest run src/balance/needs-extend-ab.test.ts --reporter=verbose
describe('vital needs drain A/B', () => {
  it('compares baseline vs raised hunger/thirst/fatigue gains', () => {
    const arms: Array<{ label: string; env: Record<string, string> }> = [
      { label: 'baseline', env: {} },
      {
        label: '+20% all',
        env: {
          SIMSAND_HUNGER_GAIN_PER_SECOND: '0.00384',
          SIMSAND_THIRST_GAIN_PER_SECOND: '0.00384',
          SIMSAND_FATIGUE_GAIN_PER_SECOND: '0.018',
        },
      },
      {
        label: '+35% all',
        env: {
          SIMSAND_HUNGER_GAIN_PER_SECOND: '0.00432',
          SIMSAND_THIRST_GAIN_PER_SECOND: '0.00432',
          SIMSAND_FATIGUE_GAIN_PER_SECOND: '0.02025',
        },
      },
    ];

    const rows: Array<{
      seed: number;
      label: string;
      needCare: number;
      labour: number;
      social: number;
      wander: number;
      quiet: number;
      urgent: number;
      labourDone: number;
      socialDone: number;
      questsDone: number;
      deaths: number;
    }> = [];

    for (const seed of SEEDS) {
      for (const arm of arms) {
        Object.assign(tuning, tuningDefaults);
        applyTuning(arm.env);
        const report = runBalanceReport({ seed, population: 20, minutes: 10 });
        console.log(`--- seed ${seed} ${arm.label}`);
        console.log(formatBalanceReport(report));
        rows.push({
          seed,
          label: arm.label,
          needCare: report.actionShares.needCare,
          labour: report.actionShares.labour,
          social: report.actionShares.social,
          wander: report.actionShares.wander,
          quiet: report.quietShare,
          urgent: report.urgentShare,
          labourDone: report.completions.labour,
          socialDone: report.completions.social,
          questsDone: report.completions.questCompleted,
          deaths: report.completions.deaths,
        });
      }
    }

    console.log('--- summary');
    for (const seed of SEEDS) {
      const base = rows.find((row) => row.seed === seed && row.label === 'baseline')!;
      const plus20 = rows.find((row) => row.seed === seed && row.label === '+20% all')!;
      const plus35 = rows.find((row) => row.seed === seed && row.label === '+35% all')!;
      console.log(
        `seed ${seed}: needCare ${(base.needCare * 100).toFixed(1)}%`
        + ` → ${(plus20.needCare * 100).toFixed(1)}%`
        + ` → ${(plus35.needCare * 100).toFixed(1)}%; `
        + `quiet ${(base.quiet * 100).toFixed(0)}%/${(plus20.quiet * 100).toFixed(0)}%/${(plus35.quiet * 100).toFixed(0)}%; `
        + `urgent ${(base.urgent * 100).toFixed(1)}%/${(plus20.urgent * 100).toFixed(1)}%/${(plus35.urgent * 100).toFixed(1)}%; `
        + `labour ${base.labourDone}→${plus20.labourDone}→${plus35.labourDone}, `
        + `social ${base.socialDone}→${plus20.socialDone}→${plus35.socialDone}, `
        + `quests ${base.questsDone}→${plus20.questsDone}→${plus35.questsDone}`,
      );
    }
  }, 300_000);

  it('compares baseline vs lowered hunger/thirst/fatigue gains', () => {
    const arms: Array<{ label: string; env: Record<string, string> }> = [
      { label: 'baseline', env: {} },
      {
        label: '-20% all',
        env: {
          SIMSAND_HUNGER_GAIN_PER_SECOND: '0.00256',
          SIMSAND_THIRST_GAIN_PER_SECOND: '0.00256',
          SIMSAND_FATIGUE_GAIN_PER_SECOND: '0.012',
        },
      },
      {
        label: '-35% all',
        env: {
          SIMSAND_HUNGER_GAIN_PER_SECOND: '0.00208',
          SIMSAND_THIRST_GAIN_PER_SECOND: '0.00208',
          SIMSAND_FATIGUE_GAIN_PER_SECOND: '0.00975',
        },
      },
    ];

    const rows: Array<{
      seed: number;
      label: string;
      needCare: number;
      labour: number;
      social: number;
      wander: number;
      quiet: number;
      urgent: number;
      labourDone: number;
      socialDone: number;
      socialShare: number;
    }> = [];

    for (const seed of SEEDS) {
      for (const arm of arms) {
        Object.assign(tuning, tuningDefaults);
        applyTuning(arm.env);
        const report = runBalanceReport({ seed, population: 20, minutes: 10 });
        console.log(`--- seed ${seed} ${arm.label}`);
        console.log(formatBalanceReport(report));
        rows.push({
          seed,
          label: arm.label,
          needCare: report.actionShares.needCare,
          labour: report.actionShares.labour,
          social: report.actionShares.social,
          wander: report.actionShares.wander,
          quiet: report.quietShare,
          urgent: report.urgentShare,
          labourDone: report.completions.labour,
          socialDone: report.completions.social,
          socialShare: report.actionShares.social,
        });
      }
    }

    console.log('--- summary (lower)');
    for (const seed of SEEDS) {
      const base = rows.find((row) => row.seed === seed && row.label === 'baseline')!;
      const minus20 = rows.find((row) => row.seed === seed && row.label === '-20% all')!;
      const minus35 = rows.find((row) => row.seed === seed && row.label === '-35% all')!;
      console.log(
        `seed ${seed}: social ${base.socialDone}→${minus20.socialDone}→${minus35.socialDone}`
        + ` (${(base.socialShare * 100).toFixed(1)}%→${(minus20.socialShare * 100).toFixed(1)}%→${(minus35.socialShare * 100).toFixed(1)}%); `
        + `needCare ${(base.needCare * 100).toFixed(1)}%→${(minus20.needCare * 100).toFixed(1)}%→${(minus35.needCare * 100).toFixed(1)}%; `
        + `quiet ${(base.quiet * 100).toFixed(0)}%/${(minus20.quiet * 100).toFixed(0)}%/${(minus35.quiet * 100).toFixed(0)}%; `
        + `labour ${base.labourDone}→${minus20.labourDone}→${minus35.labourDone}`,
      );
    }
  }, 300_000);
});
