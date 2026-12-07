import type { SimulationStatus } from '@simsand/shared';

import type { SupervisorState } from './supervisor.js';

export interface ServerInfo {
  startedAt: Date;
  browserClients: number;
  lastSave: { tick: number; savedAt: string } | undefined;
  lastBackup: { path: string; at: string } | undefined;
  worker: Readonly<SupervisorState>;
  saveIntervalMs: number;
  // Null when scheduled backups are off.
  backupIntervalMs: number | null;
}

export type HealthState = 'ok' | 'degraded' | 'failing';

export interface HealthCheck {
  name: 'simulation' | 'save' | 'backup' | 'population';
  state: HealthState;
  detail: string;
}

export interface HealthReport {
  status: HealthState;
  checks: HealthCheck[];
}

// A save or backup counts as late after this many of its intervals.
const SAVE_GRACE = 3;
const BACKUP_GRACE = 2;

function ageMs(at: string | undefined, now: number): number | undefined {
  return at === undefined ? undefined : now - Date.parse(at);
}

// Failing means the world is not running or not being saved; degraded means
// it runs but needs attention. Only failing should take the server out of rotation.
export function assessHealth(
  info: ServerInfo,
  simulation: SimulationStatus | Error,
  now = Date.now(),
): HealthReport {
  const uptimeMs = now - info.startedAt.getTime();
  const checks: HealthCheck[] = [];

  if (simulation instanceof Error) {
    const detail = info.worker.gaveUp ? 'stopped after repeated crashes' : simulation.message;
    checks.push({ name: 'simulation', state: 'failing', detail });
  } else {
    checks.push({ name: 'simulation', state: 'ok', detail: `tick ${simulation.tick}${simulation.paused ? ', paused' : ''}` });
  }

  const saveAge = ageMs(info.lastSave?.savedAt, now);
  const saveLimit = SAVE_GRACE * info.saveIntervalMs;

  if (saveAge === undefined) {
    checks.push({ name: 'save', state: uptimeMs > saveLimit ? 'failing' : 'ok', detail: 'no save yet' });
  } else {
    const late = saveAge > saveLimit;
    checks.push({ name: 'save', state: late ? 'failing' : 'ok', detail: `last save ${Math.round(saveAge / 1000)} s ago` });
  }

  if (info.backupIntervalMs !== null) {
    const backupAge = ageMs(info.lastBackup?.at, now);
    const limit = BACKUP_GRACE * info.backupIntervalMs;
    const late = backupAge === undefined ? uptimeMs > limit : backupAge > limit;
    const detail = backupAge === undefined ? 'no backup yet' : `last backup ${Math.round(backupAge / 1000)} s ago`;
    checks.push({ name: 'backup', state: late ? 'degraded' : 'ok', detail });
  }

  if (!(simulation instanceof Error)) {
    const empty = simulation.living === 0;
    checks.push({ name: 'population', state: empty ? 'degraded' : 'ok', detail: `${simulation.living} living of ${simulation.population}` });
  }

  const status: HealthState = checks.some((check) => check.state === 'failing')
    ? 'failing'
    : checks.some((check) => check.state === 'degraded') ? 'degraded' : 'ok';

  return { status, checks };
}

// Prometheus text exposition. Simulation gauges are left out while it is down.
export function renderMetrics(info: ServerInfo, simulation: SimulationStatus | Error, now = Date.now()): string {
  const lines: string[] = [];
  const metric = (name: string, type: 'gauge' | 'counter', help: string, value: number) => {
    lines.push(`# HELP ${name} ${help}`, `# TYPE ${name} ${type}`, `${name} ${value}`);
  };

  metric('simsand_up', 'gauge', 'Whether the simulation answered its status request.', simulation instanceof Error ? 0 : 1);
  metric('simsand_uptime_seconds', 'gauge', 'Seconds since the server started.', Math.round((now - info.startedAt.getTime()) / 1000));
  metric('simsand_browser_clients', 'gauge', 'Connected browser clients.', info.browserClients);
  metric('simsand_worker_restarts_total', 'counter', 'Times the simulation worker was restarted after a crash.', info.worker.restarts);

  const saveAge = ageMs(info.lastSave?.savedAt, now);
  if (saveAge !== undefined) metric('simsand_last_save_age_seconds', 'gauge', 'Seconds since the world was last saved.', Math.round(saveAge / 1000));

  const backupAge = ageMs(info.lastBackup?.at, now);
  if (backupAge !== undefined) metric('simsand_last_backup_age_seconds', 'gauge', 'Seconds since the last backup.', Math.round(backupAge / 1000));

  if (!(simulation instanceof Error)) {
    metric('simsand_tick', 'counter', 'Current simulation tick.', simulation.tick);
    metric('simsand_population', 'gauge', 'Characters in the world, the dead included.', simulation.population);
    metric('simsand_living', 'gauge', 'Living characters.', simulation.living);
    metric('simsand_tick_mean_ms', 'gauge', 'Mean tick time over the recent window.', simulation.meanTickMs);
    metric('simsand_tick_max_ms', 'gauge', 'Longest tick in the recent window.', simulation.maxTickMs);
    metric('simsand_ticks_dropped_total', 'counter', 'Ticks skipped because the loop fell behind.', simulation.ticksDropped);
    metric('simsand_paused', 'gauge', 'Whether the simulation is paused.', simulation.paused ? 1 : 0);
  }

  return `${lines.join('\n')}\n`;
}
