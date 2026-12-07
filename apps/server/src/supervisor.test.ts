import { afterEach, describe, expect, it, vi } from 'vitest';

import type { PersistedWorld, WorkerToServerMessage } from '@simsand/shared';

import { SimulationSupervisor } from './supervisor.js';

const FIXTURE = new URL('./test-fixtures/crashing-worker.ts', import.meta.url);

function readyEvents() {
  const ready: Array<{ tick: number; restored: boolean }> = [];
  const onMessage = (message: WorkerToServerMessage) => {
    if (message.type === 'world.ready') ready.push({ tick: message.data.tick, restored: message.data.restored });
  };

  return { ready, onMessage };
}

async function until(check: () => boolean, timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs;

  while (!check()) {
    if (Date.now() > deadline) throw new Error('Timed out');
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

describe('SimulationSupervisor', () => {
  let supervisor: SimulationSupervisor | undefined;

  afterEach(async () => {
    await supervisor?.stop();
    vi.restoreAllMocks();
  });

  it('restarts a crashed worker from the latest save', async () => {
    const { ready, onMessage } = readyEvents();
    let saved: PersistedWorld | undefined;

    supervisor = new SimulationSupervisor(onMessage, {
      workerUrl: FIXTURE,
      loadLatest: () => saved,
      fresh: { seed: 1, population: 1 },
      baseDelayMs: 10,
    });
    supervisor.start();
    await until(() => ready.length === 1);

    saved = { tick: 4200 } as PersistedWorld;
    await until(() => ready.length === 2);

    expect(ready).toEqual([{ tick: 0, restored: false }, { tick: 4200, restored: true }]);
    expect(supervisor.status).toMatchObject({ restarts: 1, gaveUp: false });
    expect(supervisor.status.lastCrashAt).not.toBeNull();
    expect((await supervisor.worker.getStatus()).tick).toBe(4200);
  });

  it('fails a request in flight as soon as the worker dies', async () => {
    const { ready, onMessage } = readyEvents();

    supervisor = new SimulationSupervisor(onMessage, {
      workerUrl: FIXTURE,
      loadLatest: () => undefined,
      fresh: { seed: 1, population: 1 },
      baseDelayMs: 60_000,
    });
    supervisor.start();
    await until(() => ready.length === 1);

    // The fixture ignores this request, so only the exit can settle it.
    const started = Date.now();
    await expect(supervisor.worker.capturePersistedWorld(10_000)).rejects.toThrow('exited with code 3');
    expect(Date.now() - started).toBeLessThan(5000);
  });

  it('stops restarting after too many crashes in the window', async () => {
    const { ready, onMessage } = readyEvents();

    supervisor = new SimulationSupervisor(onMessage, {
      workerUrl: FIXTURE,
      loadLatest: () => undefined,
      fresh: { seed: 1, population: 1 },
      baseDelayMs: 1,
      maxCrashes: 2,
    });
    supervisor.start();

    await until(() => supervisor!.status.gaveUp);

    expect(ready).toHaveLength(3);
    expect(supervisor.status.restarts).toBe(2);
    expect(supervisor.worker.running).toBe(false);
  });
});
