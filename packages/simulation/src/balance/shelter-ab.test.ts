import { describe, it } from 'vitest';

import { formatBalanceReport, runBalanceReport } from './report.js';

const SEEDS = [12345, 7, 99];

// Manual A/B — not a CI gate. Run with:
// pnpm --filter @simsand/simulation exec vitest run src/balance/shelter-ab.test.ts
describe('shelter social A/B', () => {
  it('compares no shelter, shelter, and post-wake linger', () => {
    const rows: Array<{
      seed: number;
      label: string;
      shelter: boolean;
      linger: boolean;
      social: number;
      socialShare: number;
      needCare: number;
      quiet: number;
      urgent: number;
    }> = [];

    for (const seed of SEEDS) {
      const arms: Array<{ label: string; shelter: boolean; linger: boolean }> = [
        { label: 'no-shelter', shelter: false, linger: false },
        { label: 'shelter', shelter: true, linger: false },
        { label: 'shelter+linger', shelter: true, linger: true },
      ];

      for (const arm of arms) {
        const report = runBalanceReport({
          seed,
          population: 20,
          minutes: 10,
          shelter: arm.shelter,
          linger: arm.linger,
        });
        console.log(`--- seed ${seed} ${arm.label}`);
        console.log(formatBalanceReport(report));
        rows.push({
          seed,
          label: arm.label,
          shelter: arm.shelter,
          linger: arm.linger,
          social: report.completions.social,
          socialShare: report.actionShares.social,
          needCare: report.actionShares.needCare,
          quiet: report.quietShare,
          urgent: report.urgentShare,
        });
      }
    }

    console.log('--- summary');
    for (const seed of SEEDS) {
      const none = rows.find((row) => row.seed === seed && row.label === 'no-shelter')!;
      const hub = rows.find((row) => row.seed === seed && row.label === 'shelter')!;
      const linger = rows.find((row) => row.seed === seed && row.label === 'shelter+linger')!;
      const hubDelta = hub.social - none.social;
      const lingerDelta = linger.social - hub.social;
      console.log(
        `seed ${seed}: social ${none.social} → ${hub.social} (${hubDelta >= 0 ? '+' : ''}${hubDelta})`
        + ` → linger ${linger.social} (${lingerDelta >= 0 ? '+' : ''}${lingerDelta}); `
        + `quiet ${(none.quiet * 100).toFixed(0)}%/${(hub.quiet * 100).toFixed(0)}%/${(linger.quiet * 100).toFixed(0)}%`,
      );
    }
  }, 300_000);
});
