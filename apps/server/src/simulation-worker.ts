import { Worker } from 'node:worker_threads';

import type {
  CommandResult,
  EntityInspection,
  LogQuery,
  PersistedWorld,
  SimulationLogEvent,
  SimulationStatus,
  WorldInspection,
  ServerToWorkerMessage,
  SimulationCommand,
  WorkerToServerMessage,
} from '@simsand/shared';

import { log } from './logger.js';

export interface SimulationWorkerOptions {
  // The worker script. Tests replace it with a fixture.
  workerUrl?: URL;
  // Called when the worker exits without stop() asking it to.
  onUnexpectedExit?: (code: number) => void;
}

interface PendingReply {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
}

export class SimulationWorker {
  private worker: Worker | undefined;

  private nextRequestId = 1;

  private pendingReplies = new Map<string, PendingReply>();

  private readonly workerUrl: URL;

  constructor(
    private readonly onMessage: (
      message: WorkerToServerMessage,
    ) => void,
    private readonly options: SimulationWorkerOptions = {},
  ) {
    this.workerUrl = options.workerUrl ?? new URL('./worker.ts', import.meta.url);
  }

  get running(): boolean {
    return this.worker !== undefined;
  }

  start(
    options: {
      seed?: number;
      population?: number;
      restore?: PersistedWorld;
    } = {},
  ): void {
    if (this.worker) {
      throw new Error('Simulation worker is already running');
    }

    this.worker = new Worker(
      this.workerUrl,
      {
        execArgv: process.execArgv,
      },
    );

    this.worker.on('message', (message: WorkerToServerMessage) => {
      if (message.type === 'world.persisted') {
        this.resolveReply(`persist:${message.data.requestId}`, {
          world: message.data.world,
          pendingEvents: message.data.pendingEvents,
        });
        return;
      }

      if (message.type === 'world.command.result') {
        this.resolveReply(`command:${message.data.commandId}`, message.data);
        return;
      }

      if (message.type === 'world.status') {
        this.resolveReply(`status:${message.data.requestId}`, message.data.status);
        return;
      }

      if (message.type === 'world.inspected') {
        this.resolveReply(`inspect:${message.data.requestId}`, message.data.entity);
        return;
      }

      if (message.type === 'world.inspected.history') {
        this.resolveReply(`history:${message.data.requestId}`, message.data.events);
        return;
      }

      if (message.type === 'world.inspected.log') {
        this.resolveReply(`log:${message.data.requestId}`, message.data.events);
        return;
      }

      if (message.type === 'world.inspected.overview') {
        this.resolveReply(`overview:${message.data.requestId}`, message.data.overview);
        return;
      }

      if (message.type === 'world.inspected.log-after') {
        this.resolveReply(`log-after:${message.data.requestId}`, message.data.events);
        return;
      }

      this.onMessage(message);
    });

    this.worker.on('error', (error) => {
      log.error('Simulation worker error:', error);
    });

    const worker = this.worker;

    this.worker.on('exit', (code) => {
      // stop() clears this.worker before terminating, which exits with code 1.
      if (this.worker !== worker) return;

      this.worker = undefined;
      this.rejectPending(new Error(`Simulation worker exited with code ${code}`));
      log.error(`Simulation worker exited unexpectedly with code ${code}`);
      this.options.onUnexpectedExit?.(code);
    });

    this.send({
      type: 'world.start',
      data: options,
    });
  }

  pause(): void {
    this.send({ type: 'world.pause' });
  }

  resume(): void {
    this.send({ type: 'world.resume' });
  }

  requestSnapshot(): void {
    this.send({ type: 'world.snapshot.request' });
  }

  capturePersistedWorld(timeoutMs = 2000): Promise<{
    world: PersistedWorld;
    pendingEvents: SimulationLogEvent[];
  }> {
    const requestId = this.nextRequestId++;

    return this.request(
      `persist:${requestId}`,
      { type: 'world.persist.request', data: { requestId } },
      timeoutMs,
      'a world snapshot',
    );
  }

  acknowledgePersisted(eventIds: readonly string[]): void {
    if (eventIds.length === 0) return;

    this.send({ type: 'world.persist.ack', data: { eventIds: [...eventIds] } });
  }

  getStatus(timeoutMs = 2000): Promise<SimulationStatus> {
    const requestId = this.nextRequestId++;

    return this.request<SimulationStatus>(
      `status:${requestId}`,
      { type: 'world.status.request', data: { requestId } },
      timeoutMs,
      'its status',
    );
  }

  async inspectEntity(entityId: string, timeoutMs = 2000): Promise<EntityInspection | undefined> {
    const requestId = this.nextRequestId++;

    const entity = await this.request<EntityInspection | null>(
      `inspect:${requestId}`,
      { type: 'world.inspect.request', data: { requestId, entityId } },
      timeoutMs,
      `details for entity ${entityId}`,
    );

    return entity ?? undefined;
  }

  async inspectHistory(entityId: string, timeoutMs = 2000): Promise<SimulationLogEvent[] | undefined> {
    const requestId = this.nextRequestId++;

    const events = await this.request<SimulationLogEvent[] | null>(
      `history:${requestId}`,
      { type: 'world.inspect.history.request', data: { requestId, entityId } },
      timeoutMs,
      `history for entity ${entityId}`,
    );

    return events ?? undefined;
  }

  inspectLog(query: LogQuery, timeoutMs = 2000): Promise<SimulationLogEvent[]> {
    const requestId = this.nextRequestId++;

    return this.request<SimulationLogEvent[]>(
      `log:${requestId}`,
      { type: 'world.inspect.log.request', data: { requestId, query } },
      timeoutMs,
      'a page of the log',
    );
  }

  inspectWorld(timeoutMs = 2000): Promise<WorldInspection> {
    const requestId = this.nextRequestId++;

    return this.request<WorldInspection>(
      `overview:${requestId}`,
      { type: 'world.inspect.overview.request', data: { requestId } },
      timeoutMs,
      'a world overview',
    );
  }

  inspectLogAfter(after: number, timeoutMs = 2000): Promise<SimulationLogEvent[]> {
    const requestId = this.nextRequestId++;

    return this.request<SimulationLogEvent[]>(
      `log-after:${requestId}`,
      { type: 'world.inspect.log-after.request', data: { requestId, after } },
      timeoutMs,
      'unsaved log events',
    );
  }

  executeCommand(command: SimulationCommand, timeoutMs = 2000): Promise<CommandResult> {
    return this.request<CommandResult>(
      `command:${command.commandId}`,
      { type: 'world.command', data: command },
      timeoutMs,
      `a result for command ${command.commandId}`,
    );
  }

  async stop(): Promise<void> {
    const worker = this.worker;

    if (!worker) return;

    this.worker = undefined;
    this.rejectPending(new Error('Simulation worker stopped'));
    await worker.terminate();
  }

  private rejectPending(error: Error): void {
    const pending = [...this.pendingReplies.values()];
    this.pendingReplies.clear();

    for (const reply of pending) reply.reject(error);
  }

  private request<T>(
    key: string,
    message: ServerToWorkerMessage,
    timeoutMs: number,
    description: string,
  ): Promise<T> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingReplies.delete(key);
        reject(new Error(`Simulation worker did not provide ${description} within ${timeoutMs}ms`));
      }, timeoutMs);

      this.pendingReplies.set(key, {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value as T);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });

      try {
        this.send(message);
      } catch (error) {
        clearTimeout(timer);
        this.pendingReplies.delete(key);
        reject(error);
      }
    });
  }

  private resolveReply(key: string, value: unknown): void {
    this.pendingReplies.get(key)?.resolve(value);
    this.pendingReplies.delete(key);
  }

  private send(message: ServerToWorkerMessage): void {
    if (!this.worker) {
      throw new Error('Simulation worker is not running');
    }

    this.worker.postMessage(message);
  }
}