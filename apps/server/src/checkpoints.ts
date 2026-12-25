import { basename } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { PERSISTED_WORLD_VERSION, SIMULATION_LOG_TYPES } from '@simsand/shared';
import type { IterationCheckpoint } from '@simsand/shared';

import { listBackups } from './backups.js';
import { emptyEventCounts, summarizePersistedWorld } from './overview.js';
import { parsePersistedWorld } from './world-store.js';

function tableExists(db: DatabaseSync, name: string): boolean {
  const row = db
    .prepare(`SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = ?`)
    .get(name) as { ok: number } | undefined;

  return row !== undefined;
}

function eventCountsFrom(db: DatabaseSync): Record<string, number> {
  const counts = emptyEventCounts();

  if (!tableExists(db, 'simulation_events')) return counts;

  const rows = db
    .prepare(`
      SELECT json_extract(payload, '$.type') AS type, COUNT(*) AS n
      FROM simulation_events
      GROUP BY type
    `)
    .all() as { type: string; n: number }[];

  for (const row of rows) {
    if ((SIMULATION_LOG_TYPES as readonly string[]).includes(row.type)) {
      counts[row.type] = Number(row.n);
    }
  }

  return counts;
}

export function readCheckpointFromDatabase(
  path: string,
  options: {
    id: string;
    label: string;
    source: IterationCheckpoint['source'];
    currentSaveVersion?: number;
  },
): IterationCheckpoint | undefined {
  const db = new DatabaseSync(path, { readOnly: true });

  try {
    if (!tableExists(db, 'world_snapshots')) return undefined;

    const row = db
      .prepare(`
        SELECT format_version AS saveVersion, created_at AS createdAt, payload
        FROM world_snapshots
        ORDER BY id DESC
        LIMIT 1
      `)
      .get() as { saveVersion: number; createdAt: string; payload: string } | undefined;

    if (!row) return undefined;

    const world = parsePersistedWorld(row.payload);

    return summarizePersistedWorld(world, {
      id: options.id,
      label: options.label,
      source: options.source,
      path,
      recordedAt: row.createdAt,
      saveVersion: row.saveVersion,
      eventCounts: eventCountsFrom(db),
      currentSaveVersion: options.currentSaveVersion ?? PERSISTED_WORLD_VERSION,
    });
  } finally {
    db.close();
  }
}

export function listBackupCheckpoints(
  backupDir: string,
  currentSaveVersion = PERSISTED_WORLD_VERSION,
): IterationCheckpoint[] {
  const checkpoints: IterationCheckpoint[] = [];

  for (const path of listBackups(backupDir)) {
    try {
      const checkpoint = readCheckpointFromDatabase(path, {
        id: basename(path),
        label: basename(path).replace(/^simsand-/, '').replace(/\.sqlite$/, ''),
        source: 'backup',
        currentSaveVersion,
      });

      if (checkpoint) checkpoints.push(checkpoint);
    } catch {
      // A backup this build cannot read is omitted from comparison.
    }
  }

  return checkpoints;
}
