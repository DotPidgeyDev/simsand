import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

type Env = Record<string, string | undefined>;

export function dbPath(env: Env = process.env): string {
  return env.SIMSAND_DB_PATH ?? fileURLToPath(new URL('../data/simsand.sqlite', import.meta.url));
}

export function inspectPort(env: Env = process.env): number {
  return Number(env.SIMSAND_INSPECT_PORT ?? 8767);
}

export interface BackupSettings {
  dir: string;
  // Null turns scheduled backups off.
  intervalMs: number | null;
  keep: number;
}

// Every 6 hours, keeping the newest 8 (two days), in `backups` beside the
// database. SIMSAND_BACKUP_INTERVAL_MS=0 turns them off.
export function backupSettings(env: Env = process.env): BackupSettings {
  const intervalMs = Number(env.SIMSAND_BACKUP_INTERVAL_MS ?? 6 * 60 * 60 * 1000);
  const keep = Number(env.SIMSAND_BACKUP_KEEP ?? 8);

  if (!Number.isInteger(intervalMs) || intervalMs < 0) {
    throw new Error('SIMSAND_BACKUP_INTERVAL_MS must be a whole number of milliseconds, or 0 to turn backups off');
  }

  if (!Number.isInteger(keep) || keep < 1) {
    throw new Error('SIMSAND_BACKUP_KEEP must be a positive integer');
  }

  return {
    dir: env.SIMSAND_BACKUP_DIR ?? join(dirname(dbPath(env)), 'backups'),
    intervalMs: intervalMs === 0 ? null : intervalMs,
    keep,
  };
}
