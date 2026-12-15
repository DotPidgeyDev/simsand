import { spawn } from 'node:child_process';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';

const SERVER_DIR = fileURLToPath(new URL('..', import.meta.url));
const TSX = join(SERVER_DIR, 'node_modules', '.bin', 'tsx');

interface Status {
  server: { browserClients: number };
  simulation: { tick: number; population: number; ticksDropped: number };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Runs the real server, worker and SQLite store with no browser attached.
describe('headless server', () => {
  let server: ChildProcessWithoutNullStreams;
  let output = '';
  let dataDir: string;
  let inspectUrl: string;
  let commandUrl: string;
  let wsPort: number;
  let viewerOwnedId = '';

  // Only output written after `from` counts, so a line seen earlier is not matched again.
  function waitForOutput(pattern: RegExp, timeoutMs = 15_000, from = 0): Promise<RegExpMatchArray> {
    return new Promise((resolve, reject) => {
      const deadline = setTimeout(() => {
        clearInterval(poll);
        reject(new Error(`Timed out waiting for ${pattern}. Output so far:\n${output}`));
      }, timeoutMs);

      const poll = setInterval(() => {
        const match = output.slice(from).match(pattern);
        if (match) {
          clearInterval(poll);
          clearTimeout(deadline);
          resolve(match);
        }
      }, 50);
    });
  }

  async function status(): Promise<Status> {
    const response = await fetch(`${inspectUrl}/status`);
    expect(response.status).toBe(200);
    return response.json() as Promise<Status>;
  }

  beforeAll(async () => {
    dataDir = mkdtempSync(join(tmpdir(), 'simsand-e2e-'));

    server = spawn(TSX, ['src/index.ts'], {
      cwd: SERVER_DIR,
      env: {
        ...process.env,
        SIMSAND_DB_PATH: join(dataDir, 'world.sqlite'),
        SIMSAND_WS_PORT: '0',
        SIMSAND_INSPECT_PORT: '0',
        SIMSAND_COMMAND_PORT: '0',
        SIMSAND_LOG_LEVEL: 'info',
        SIMSAND_BACKUP_INTERVAL_MS: '1500',
        SIMSAND_BACKUP_KEEP: '2',
        // So a queued viewer enters as soon as a living slot opens.
        SIMSAND_ARRIVAL_SECONDS: '0',
      },
    });

    server.stdout.on('data', (chunk) => { output += chunk; });
    server.stderr.on('data', (chunk) => { output += chunk; });

    inspectUrl = (await waitForOutput(/Inspection API listening on (http:\/\/\S+)/))[1];
    commandUrl = (await waitForOutput(/Command API listening on (http:\/\/\S+)/))[1];
    wsPort = Number((await waitForOutput(/WebSocket server listening on port (\d+)/))[1]);
    await waitForOutput(/Saved world at tick \d+ \(baseline\)/);
  }, 30_000);

  afterAll(() => {
    if (server.exitCode === null) server.kill('SIGKILL');
    rmSync(dataDir, { recursive: true, force: true });
  });

  it('keeps simulating before, during and after a browser connection', async () => {
    const initial = await status();
    expect(initial.server.browserClients).toBe(0);
    expect(initial.simulation.population).toBe(20);

    await sleep(1000);
    const withoutClients = await status();
    expect(withoutClients.simulation.tick - initial.simulation.tick).toBeGreaterThanOrEqual(5);

    const client = new WebSocket(`ws://127.0.0.1:${wsPort}`);
    const firstMessage = await new Promise<{ type: string }>((resolve, reject) => {
      client.once('message', (data) => resolve(JSON.parse(String(data))));
      client.once('error', reject);
    });
    expect(firstMessage.type).toBe('world.snapshot');
    expect((await status()).server.browserClients).toBe(1);

    client.close();
    await new Promise((resolve) => client.once('close', resolve));
    const atDisconnect = await status();

    await sleep(1000);
    const afterDisconnect = await status();
    expect(afterDisconnect.server.browserClients).toBe(0);
    expect(afterDisconnect.simulation.tick - atDisconnect.simulation.tick).toBeGreaterThanOrEqual(5);
    expect(afterDisconnect.simulation.ticksDropped).toBe(0);
  }, 20_000);

  it('lets one registered viewer join the queue and enter when a slot opens', async () => {
    const registered = await fetch(`${commandUrl}/viewers`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ displayName: 'Ada' }),
    });
    expect(registered.status).toBe(201);
    const viewer = await registered.json() as { id: string };

    const joinBody = {
      protocolVersion: 1,
      idempotencyKey: 'join-visitor-e2e',
      command: { type: 'viewer.join', params: { displayName: 'Ada' } },
    };
    const join = await fetch(`${commandUrl}/viewers/${viewer.id}/commands`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(joinBody),
    });
    expect(join.status).toBe(200);
    const joined = await join.json() as {
      commandId: string;
      status: string;
      events: Array<{ type: string; payload: { position: number } }>;
    };
    expect(joined).toMatchObject({ status: 'applied' });
    expect(joined.events.some((event) => event.type === 'viewer.queued')).toBe(true);
    expect((await status()).simulation.population).toBe(20);

    const replay = await fetch(`${commandUrl}/viewers/${viewer.id}/commands`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(joinBody),
    });
    expect(await replay.json()).toMatchObject({ commandId: joined.commandId, status: 'applied' });

    const again = await fetch(`${commandUrl}/viewers/${viewer.id}/commands`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        protocolVersion: 1,
        command: { type: 'viewer.join', params: { displayName: 'Ada' } },
      }),
    });
    expect(await again.json()).toMatchObject({ status: 'rejected', reason: 'viewer_queued' });

    const freeSlot = await fetch(`${commandUrl}/streamer/commands`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        protocolVersion: 1,
        command: { type: 'character.remove', params: { characterId: 'character-0001' } },
      }),
    });
    expect(await freeSlot.json()).toMatchObject({ status: 'applied' });

    let ownedId = '';
    for (let i = 0; i < 40; i++) {
      await sleep(100);
      const listed = await (await fetch(`${inspectUrl}/entities`)).json() as {
        entities: Array<{ id: string; viewerId: string | null; name: string }>;
      };
      const owned = listed.entities.find((entity) => entity.viewerId === viewer.id);
      if (owned) {
        ownedId = owned.id;
        expect(owned.name).toBe('Ada');
        break;
      }
    }
    expect(ownedId).not.toBe('');
    expect((await status()).simulation.population).toBe(20);

    const whileAlive = await fetch(`${commandUrl}/viewers/${viewer.id}/commands`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        protocolVersion: 1,
        command: { type: 'viewer.join', params: { displayName: 'Ada' } },
      }),
    });
    expect(await whileAlive.json()).toMatchObject({ status: 'rejected', reason: 'viewer_has_character' });

    const removed = await fetch(`${commandUrl}/viewers/${viewer.id}/commands`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        protocolVersion: 1,
        command: { type: 'character.remove', params: { characterId: ownedId } },
      }),
    });
    expect(await removed.json()).toMatchObject({ status: 'rejected', reason: 'forbidden' });
    expect((await status()).simulation.population).toBe(20);
    viewerOwnedId = ownedId;
  }, 20_000);

  it('reports health and metrics, and writes scheduled backups', async () => {
    const seen = output.length;
    const health = await fetch(`${inspectUrl}/health`);
    expect(health.status).toBe(200);
    expect(await health.json()).toMatchObject({ status: 'ok' });

    const metrics = await (await fetch(`${inspectUrl}/metrics`)).text();
    expect(metrics).toMatch(/^simsand_up 1$/m);
    expect(Number(metrics.match(/^simsand_living (\d+)$/m)?.[1])).toBeGreaterThanOrEqual(20);
    expect(metrics).toMatch(/^simsand_worker_restarts_total 0$/m);

    const backupPath = (await waitForOutput(/Backed up the database to (\S+\.sqlite)/, 15_000, seen))[1];
    expect(existsSync(backupPath)).toBe(true);
  }, 15_000);

  it('saves and exits cleanly on SIGTERM', async () => {
    const exited = new Promise<number | null>((resolve) => server.once('exit', resolve));

    server.kill('SIGTERM');

    expect(await exited).toBe(0);
    expect(output).toMatch(/Saved world at tick \d+ \(shutdown\)/);
  }, 15_000);

  it('restores the newest backup into a new database, and a server started on it resumes that world', async () => {
    // Beside the first database, so the default backup folder is the same one.
    const restoredDb = join(dataDir, 'restored.sqlite');
    const env = { ...process.env, SIMSAND_DB_PATH: restoredDb, SIMSAND_INSPECT_PORT: '0' };
    const restore = spawn(TSX, ['src/restore.ts'], { cwd: SERVER_DIR, env });
    let restoreOutput = '';
    restore.stdout.on('data', (chunk) => { restoreOutput += chunk; });
    restore.stderr.on('data', (chunk) => { restoreOutput += chunk; });

    expect(await new Promise((resolve) => restore.once('exit', resolve))).toBe(0);
    const backupTick = Number(restoreOutput.match(/world at tick (\d+)/)?.[1]);
    expect(backupTick).toBeGreaterThan(0);

    output = '';
    server = spawn(TSX, ['src/index.ts'], {
      cwd: SERVER_DIR,
      env: { ...env, SIMSAND_WS_PORT: '0', SIMSAND_COMMAND_PORT: '0', SIMSAND_LOG_LEVEL: 'info' },
    });
    server.stdout.on('data', (chunk) => { output += chunk; });
    server.stderr.on('data', (chunk) => { output += chunk; });

    const ready = await waitForOutput(/Simulation ready at tick (\d+) with (\d+) entities \(restored\)/);
    expect(Number(ready[1])).toBe(backupTick);
    expect(Number(ready[2])).toBe(20);

    inspectUrl = (await waitForOutput(/Inspection API listening on (http:\/\/\S+)/))[1];
    expect(viewerOwnedId).not.toBe('');
    const visitor = await fetch(`${inspectUrl}/entities/${viewerOwnedId}`);
    expect(visitor.status).toBe(200);
    expect(await visitor.json()).toMatchObject({ id: viewerOwnedId, name: 'Ada' });
  }, 30_000);
});
