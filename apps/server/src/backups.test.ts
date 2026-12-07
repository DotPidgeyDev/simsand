import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createPopulation, createSimulationClock, createSimulationWorld, capturePersistedWorld, generateWorldMap, placeGeneratedNodes } from '@simsand/simulation';

import { backupFileName, listBackups, restoreBackup, writeBackup } from './backups.js';
import { WorldStore } from './world-store.js';

function savedWorld(tick: number) {
  const world = createSimulationWorld(generateWorldMap(5), 5);
  placeGeneratedNodes(world);
  createPopulation(world, 3, 5);
  const clock = createSimulationClock();
  clock.tick = tick;
  clock.elapsedSeconds = tick / 10;

  return capturePersistedWorld(world, clock, 5);
}

describe('backups', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'simsand-backups-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('names backups so they sort by time', () => {
    const early = backupFileName(new Date('2026-12-07T09:05:03.004Z'));
    const late = backupFileName(new Date('2026-12-07T10:00:00.000Z'));

    expect(early).toBe('simsand-20261207T090503004Z.sqlite');
    expect([late, early].sort()).toEqual([early, late]);
  });

  it('writes a finished copy and keeps only the newest ones', async () => {
    const store = WorldStore.open(join(dir, 'world.sqlite'));
    store.save(savedWorld(100));
    const backups = join(dir, 'backups');
    mkdirSync(backups);
    writeFileSync(join(backups, 'notes.txt'), 'kept by the operator');

    for (let hour = 1; hour <= 4; hour++) {
      await writeBackup(store, backups, 2, new Date(`2026-12-07T0${hour}:00:00.000Z`));
    }
    store.close();

    expect(readdirSync(backups).sort()).toEqual([
      'notes.txt',
      'simsand-20261207T030000000Z.sqlite',
      'simsand-20261207T040000000Z.sqlite',
    ]);
  });

  it('restores the saved world, keeps the replaced database, and leaves the backup untouched', async () => {
    const live = join(dir, 'world.sqlite');
    const store = WorldStore.open(live);
    const original = savedWorld(4200);
    store.save(original);
    const backup = await writeBackup(store, join(dir, 'backups'), 3);
    const backupBytes = readFileSync(backup);

    store.save(savedWorld(9000));
    store.close();

    const { tick, kept } = restoreBackup(backup, live, new Date('2026-12-07T12:00:00.000Z'));

    expect(tick).toBe(4200);
    expect(kept).toBe(`${live}.pre-restore-20261207T120000000Z`);
    expect(WorldStore.open(kept!).loadLatest()?.tick).toBe(9000);
    expect(readFileSync(backup).equals(backupBytes)).toBe(true);

    const restored = WorldStore.open(live);
    expect(restored.loadLatest()).toEqual(original);
    restored.close();
  });

  it('leaves the database alone when the backup holds no world', () => {
    const live = join(dir, 'world.sqlite');
    const empty = join(dir, 'empty.sqlite');
    WorldStore.open(empty).close();
    const store = WorldStore.open(live);
    store.save(savedWorld(7));
    store.close();

    expect(() => restoreBackup(empty, live)).toThrow('holds no saved world');
    expect(WorldStore.open(live).loadLatest()?.tick).toBe(7);
    expect(existsSync(`${live}.restoring`)).toBe(false);
  });
});
