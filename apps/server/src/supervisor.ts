import type { PersistedWorld, WorkerToServerMessage } from '@simsand/shared';

import { log } from './logger.js';
import { SimulationWorker } from './simulation-worker.js';

export interface SupervisorOptions {
  // The newest valid save, or undefined when none exists yet.
  loadLatest: () => PersistedWorld | undefined;
  // Used only when there is no save to restore.
  fresh: { seed: number; population: number };
  workerUrl?: URL;
  // The first restart waits this long, and each crash in the window doubles it.
  baseDelayMs?: number;
  maxDelayMs?: number;
  // More crashes than this inside the window and the supervisor stops trying.
  maxCrashes?: number;
  windowMs?: number;
  now?: () => number;
}

export interface SupervisorState {
  restarts: number;
  lastCrashAt: string | null;
  // True after too many crashes in the window. Nothing restarts it.
  gaveUp: boolean;
}

// Runs the simulation worker and brings it back from the latest save when
// it dies. Unsaved progress since that save is lost.
export class SimulationSupervisor {
  readonly worker: SimulationWorker;

  private crashes: number[] = [];

  private restartTimer: ReturnType<typeof setTimeout> | undefined;

  private stopped = false;

  private readonly state: SupervisorState = { restarts: 0, lastCrashAt: null, gaveUp: false };

  constructor(
    onMessage: (message: WorkerToServerMessage) => void,
    private readonly options: SupervisorOptions,
  ) {
    this.worker = new SimulationWorker(onMessage, {
      workerUrl: options.workerUrl,
      onUnexpectedExit: (code) => this.crashed(code),
    });
  }

  get status(): Readonly<SupervisorState> {
    return { ...this.state };
  }

  start(): void {
    const saved = this.options.loadLatest();

    if (saved) {
      log.info(`Restoring world at tick ${saved.tick}`);
      this.worker.start({ restore: saved });
    } else {
      log.info('No saved world; creating a new world');
      this.worker.start(this.options.fresh);
    }
  }

  async stop(): Promise<void> {
    this.stopped = true;
    clearTimeout(this.restartTimer);
    await this.worker.stop();
  }

  private crashed(code: number): void {
    if (this.stopped) return;

    const now = this.options.now?.() ?? Date.now();
    const windowMs = this.options.windowMs ?? 10 * 60_000;
    this.crashes = [...this.crashes.filter((at) => now - at < windowMs), now];
    this.state.lastCrashAt = new Date(now).toISOString();

    if (this.crashes.length > (this.options.maxCrashes ?? 5)) {
      this.state.gaveUp = true;
      log.error(`Simulation worker crashed ${this.crashes.length} times in ${windowMs} ms; not restarting it`);
      return;
    }

    const base = this.options.baseDelayMs ?? 1000;
    const delay = Math.min(this.options.maxDelayMs ?? 60_000, base * 2 ** (this.crashes.length - 1));
    log.warn(`Restarting the simulation from the latest save in ${delay} ms (exit code ${code})`);

    this.restartTimer = setTimeout(() => {
      if (this.stopped) return;

      try {
        this.start();
        this.state.restarts += 1;
      } catch (error) {
        log.error('Failed to restart the simulation:', error);
        this.crashed(code);
      }
    }, delay);
  }
}
