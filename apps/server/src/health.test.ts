import { describe, expect, it } from 'vitest';

import type { SimulationStatus } from '@simsand/shared';

import { assessHealth, renderMetrics } from './health.js';
import type { ServerInfo } from './health.js';

const NOW = Date.parse('2026-12-07T12:00:00.000Z');

const running: SimulationStatus = {
  tick: 500,
  elapsedSeconds: 50,
  paused: false,
  population: 22,
  living: 20,
  director: {
    enabled: true,
    rules: { mercy: true, scarcity: true, kindness: true, hubris: true },
    checkSeconds: 5,
    actSeconds: 60,
    targetSeconds: 300,
    mercyAfterSeconds: 60,
    mercyRadius: 8,
    kindnessWindowSeconds: 300,
    kindnessActs: 3,
    hoardMinItems: 12,
    hoardFactor: 3,
    scarcityBounty: 3,
  },
  ticksRun: 500,
  ticksDropped: 0,
  recentTicks: 500,
  meanTickMs: 0.2,
  maxTickMs: 1.5,
};

function info(overrides: Partial<ServerInfo> = {}): ServerInfo {
  return {
    startedAt: new Date(NOW - 10 * 60_000),
    browserClients: 1,
    lastSave: { tick: 480, savedAt: new Date(NOW - 20_000).toISOString() },
    lastBackup: { path: '/b/simsand.sqlite', at: new Date(NOW - 60 * 60_000).toISOString() },
    worker: { restarts: 0, lastCrashAt: null, gaveUp: false },
    saveIntervalMs: 30_000,
    backupIntervalMs: 6 * 60 * 60_000,
    ...overrides,
  };
}

describe('assessHealth', () => {
  it('is ok while the world runs, saves, backs up and has someone alive', () => {
    expect(assessHealth(info(), running, NOW)).toEqual({
      status: 'ok',
      checks: [
        { name: 'simulation', state: 'ok', detail: 'tick 500' },
        { name: 'save', state: 'ok', detail: 'last save 20 s ago' },
        { name: 'backup', state: 'ok', detail: 'last backup 3600 s ago' },
        { name: 'population', state: 'ok', detail: '20 living of 22' },
      ],
    });
  });

  it('fails when the simulation does not answer, and says when it gave up', () => {
    expect(assessHealth(info(), new Error('timed out'), NOW).status).toBe('failing');
    expect(assessHealth(info({ worker: { restarts: 5, lastCrashAt: null, gaveUp: true } }), new Error('not running'), NOW).checks[0])
      .toEqual({ name: 'simulation', state: 'failing', detail: 'stopped after repeated crashes' });
  });

  it('fails when saves stop, after a grace of three intervals', () => {
    const stale = info({ lastSave: { tick: 1, savedAt: new Date(NOW - 91_000).toISOString() } });
    const starting = info({ startedAt: new Date(NOW - 5_000), lastSave: undefined });

    expect(assessHealth(stale, running, NOW).status).toBe('failing');
    expect(assessHealth(starting, running, NOW).status).toBe('ok');
    expect(assessHealth(info({ lastSave: undefined }), running, NOW).status).toBe('failing');
  });

  it('is degraded when backups fall behind or nobody is alive', () => {
    const late = info({ lastBackup: { path: '/b', at: new Date(NOW - 13 * 60 * 60_000).toISOString() } });

    expect(assessHealth(late, running, NOW).status).toBe('degraded');
    expect(assessHealth(info(), { ...running, living: 0 }, NOW).status).toBe('degraded');
    expect(assessHealth(info({ backupIntervalMs: null, lastBackup: undefined }), running, NOW).checks.map((check) => check.name))
      .not.toContain('backup');
  });
});

describe('renderMetrics', () => {
  it('exposes server and simulation gauges in Prometheus text', () => {
    const body = renderMetrics(info({ worker: { restarts: 2, lastCrashAt: null, gaveUp: false } }), running, NOW);

    expect(body).toContain('# TYPE simsand_up gauge\nsimsand_up 1\n');
    expect(body).toContain('simsand_living 20\n');
    expect(body).toContain('simsand_population 22\n');
    expect(body).toContain('simsand_worker_restarts_total 2\n');
    expect(body).toContain('simsand_last_save_age_seconds 20\n');
    expect(body).toContain('simsand_last_backup_age_seconds 3600\n');
    expect(body.endsWith('\n')).toBe(true);
  });

  it('reports the simulation down and leaves out its gauges', () => {
    const body = renderMetrics(info(), new Error('down'), NOW);

    expect(body).toContain('simsand_up 0\n');
    expect(body).not.toContain('simsand_tick ');
  });
});
