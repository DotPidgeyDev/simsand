import { describe, expect, it } from 'vitest';

import { formatBalanceReport, runBalanceReport } from './report.js';

// Soft floors from the Milestone 09 “healthy loop” ranges (20 characters,
// 10 simulated minutes). Daytime quiet now includes fatigue up to 0.8, so
// the quiet ceiling is higher than the old 0.3-line band.
const SEEDS = [12345, 7, 99] as const;

describe('needs balance report', () => {
  it('keeps quiet time and labour/social completions in a healthy band', () => {
    const reports = SEEDS.map((seed) => runBalanceReport({ seed, population: 20, minutes: 10 }));

    for (const report of reports) {
      console.log(formatBalanceReport(report));

      expect(report.quietShare).toBeGreaterThanOrEqual(0.2);
      expect(report.quietShare).toBeLessThanOrEqual(0.85);
      expect(report.completions.labour).toBeGreaterThanOrEqual(5);
      expect(report.completions.social).toBeGreaterThanOrEqual(10);
      expect(report.completions.questStarted).toBeGreaterThanOrEqual(3);
      expect(report.completions.questCompleted).toBeGreaterThanOrEqual(2);
      expect(report.actionShares.needCare).toBeLessThan(0.55);
      expect(report.livingAtEnd).toBeGreaterThan(0);
    }
  }, 120_000);
});
