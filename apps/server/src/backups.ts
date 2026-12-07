import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { basename, join } from 'node:path';

import { WorldStore } from './world-store.js';

const PREFIX = 'simsand-';
const SUFFIX = '.sqlite';
const BACKUP_NAME = /^simsand-\d{8}T\d{6}(\d{3})?Z\.sqlite$/;
const SIDE_FILES = ['-wal', '-shm'];

function stamp(at: Date): string {
  return at.toISOString().replace(/[-:.]/g, '');
}

// Sorts by time, so the newest backup is last.
export function backupFileName(at: Date): string {
  return `${PREFIX}${stamp(at)}${SUFFIX}`;
}

export function listBackups(dir: string): string[] {
  if (!existsSync(dir)) return [];

  return readdirSync(dir)
    .filter((name) => BACKUP_NAME.test(name))
    .sort()
    .map((name) => join(dir, name));
}

// Copies the live database, then keeps only the newest `keep` copies. The
// copy is written beside its final name and renamed, so a backup that
// stopped halfway never looks like a finished one.
export async function writeBackup(store: WorldStore, dir: string, keep: number, at = new Date()): Promise<string> {
  if (!Number.isInteger(keep) || keep < 1) throw new Error('Backups to keep must be a positive integer');

  mkdirSync(dir, { recursive: true });

  const path = join(dir, backupFileName(at));
  const partial = `${path}.partial`;

  rmSync(partial, { force: true });
  await store.backupTo(partial);
  renameSync(partial, path);

  for (const old of listBackups(dir).slice(0, -keep)) rmSync(old, { force: true });

  return path;
}

// Replaces the database at `dbPath` with a backup, for a server that is
// stopped. A copy of the backup is opened and its latest world loaded
// before anything is replaced, so a backup this build cannot load leaves
// the database alone. The database it replaces is kept beside it with a
// `.pre-restore-<time>` suffix. The backup file itself is not modified.
export function restoreBackup(backupPath: string, dbPath: string, at = new Date()): { tick: number; kept: string | undefined } {
  if (!existsSync(backupPath)) throw new Error(`No backup at ${backupPath}`);

  const staged = `${dbPath}.restoring`;
  removeWithSides(staged);
  copyFileSync(backupPath, staged);

  let tick: number;

  try {
    const store = WorldStore.open(staged);

    try {
      const world = store.loadLatest();
      if (!world) throw new Error(`Backup ${basename(backupPath)} holds no saved world`);
      tick = world.tick;
    } finally {
      store.close();
    }
  } catch (error) {
    removeWithSides(staged);
    throw error;
  }

  let kept: string | undefined;

  if (existsSync(dbPath)) {
    kept = `${dbPath}.pre-restore-${stamp(at)}`;
    moveWithSides(dbPath, kept);
  } else {
    removeWithSides(dbPath);
  }

  moveWithSides(staged, dbPath);

  return { tick, kept };
}

function removeWithSides(path: string): void {
  for (const suffix of ['', ...SIDE_FILES]) rmSync(path + suffix, { force: true });
}

function moveWithSides(from: string, to: string): void {
  for (const suffix of ['', ...SIDE_FILES]) {
    if (existsSync(from + suffix)) renameSync(from + suffix, to + suffix);
  }
}
