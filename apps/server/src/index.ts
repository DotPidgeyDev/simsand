import { randomUUID } from 'node:crypto';

import { INTERVENTION_COMMAND_TYPES, PERSISTED_WORLD_VERSION, QUEST_COMMAND_TYPES } from '@simsand/shared';
import type { OverviewSample } from '@simsand/shared';

import { writeBackup } from './backups.js';
import { listBackupCheckpoints, readCheckpointFromDatabase } from './checkpoints.js';
import { isLabourExpressionEntry } from '@simsand/shared';
import { sampleFromOverview } from './overview.js';

import { ChronicleFeed } from './chronicle-feed.js';
import { backupSettings, commandCorsOrigin, commandHost, commandPort, dbPath, inspectPort, streamerToken } from './config.js';
import { CommandGateway } from './command-gateway.js';
import { createCommandServer } from './command-server.js';
import { viewerFeedback } from './platform/feedback.js';
import { processChatMessage } from './platform/process-chat.js';
import { TwitchIrcAdapter } from './twitch/adapter.js';
import { mergeHistory, mergeLogPage } from './log-history.js';
import { createInspectionServer } from './inspection-server.js';
import type { ServerInfo } from './inspection-server.js';
import { log } from './logger.js';
import { SimulationSupervisor } from './supervisor.js';
import { BrowserWebSocketServer } from './websocket-server.js';
import { WorldStore } from './world-store.js';

const DB_PATH = dbPath();
const BACKUPS = backupSettings();
const SAVE_INTERVAL_MS = Number(process.env.SIMSAND_SAVE_INTERVAL_MS ?? 30_000);
const STATUS_INTERVAL_MS = Number(process.env.SIMSAND_STATUS_INTERVAL_MS ?? 60_000);
const WS_PORT = Number(process.env.SIMSAND_WS_PORT ?? 8766);
const INSPECT_PORT = inspectPort();
const COMMAND_PORT = commandPort();
const COMMAND_HOST = commandHost();
const STREAMER_TOKEN = streamerToken();
const COMMAND_CORS_ORIGIN = commandCorsOrigin();
const LOCAL_HOST = '127.0.0.1';

const startedAt = new Date();

const LOG_RETENTION = Number(process.env.SIMSAND_LOG_RETENTION ?? 100_000);
const COMMAND_RATE_LIMIT = Number(process.env.SIMSAND_COMMAND_RATE_LIMIT ?? 10);
const COMMAND_RATE_WINDOW_MS = Number(process.env.SIMSAND_COMMAND_RATE_WINDOW_MS ?? 60_000);
const COMMAND_RECEIPT_MS = Number(process.env.SIMSAND_COMMAND_RECEIPT_MS ?? 24 * 60 * 60 * 1000);
const INTERVENTION_COOLDOWN_MS = Number(process.env.SIMSAND_INTERVENTION_COOLDOWN_MS ?? 30_000);
const QUEST_ASSIGN_COOLDOWN_MS = Number(process.env.SIMSAND_QUEST_ASSIGN_COOLDOWN_MS ?? 30_000);

for (const [name, value] of [
  ['SIMSAND_LOG_RETENTION', LOG_RETENTION],
  ['SIMSAND_COMMAND_RATE_LIMIT', COMMAND_RATE_LIMIT],
  ['SIMSAND_COMMAND_RATE_WINDOW_MS', COMMAND_RATE_WINDOW_MS],
  ['SIMSAND_COMMAND_RECEIPT_MS', COMMAND_RECEIPT_MS],
  ['SIMSAND_INTERVENTION_COOLDOWN_MS', INTERVENTION_COOLDOWN_MS],
  ['SIMSAND_QUEST_ASSIGN_COOLDOWN_MS', QUEST_ASSIGN_COOLDOWN_MS],
] as const) {
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`${name} must be a positive integer`);
  }
}

const store = WorldStore.open(DB_PATH, LOG_RETENTION, COMMAND_RECEIPT_MS);

const chronicleFeed = new ChronicleFeed();
const browserServer = new BrowserWebSocketServer(WS_PORT, () => chronicleFeed.recent());

let saveTimer: ReturnType<typeof setInterval> | undefined;
let statusTimer: ReturnType<typeof setInterval> | undefined;
let backupTimer: ReturnType<typeof setInterval> | undefined;
let sampleTimer: ReturnType<typeof setInterval> | undefined;
let lastSave: ServerInfo['lastSave'];
let lastBackup: ServerInfo['lastBackup'];
let lastTicksDropped = 0;
let backingUp = false;

async function backupWorld(): Promise<void> {
  if (backingUp) return;
  backingUp = true;

  try {
    await saveWorld('backup');
    const path = await writeBackup(store, BACKUPS.dir, BACKUPS.keep);
    lastBackup = { path, at: new Date().toISOString() };
    log.info(`Backed up the database to ${path}`);
  } catch (error) {
    log.error('Failed to back up the database:', error);
  } finally {
    backingUp = false;
  }
}

async function saveWorld(reason: string): Promise<void> {
  try {
    const captured = await simulation.capturePersistedWorld();
    store.save(captured.world, captured.pendingEvents);
    simulation.acknowledgePersisted(captured.pendingEvents.map((event) => event.eventId));
    lastSave = { tick: captured.world.tick, savedAt: new Date().toISOString() };
    void recordOverviewSample(true);

    const message = `Saved world at tick ${captured.world.tick} (${reason})`;
    if (reason === 'periodic') log.debug(message);
    else log.info(message);
  } catch (error) {
    log.error(`Failed to save world (${reason}):`, error);
  }
}

async function logStatus(): Promise<void> {
  try {
    const status = await simulation.getStatus();
    const dropped = status.ticksDropped - lastTicksDropped;
    lastTicksDropped = status.ticksDropped;

    log.info(
      `Status: tick ${status.tick}${status.paused ? ' (paused)' : ''}, ` +
      `${status.living} living of ${status.population}, ${browserServer.clientCount} browser clients, ` +
      `tick mean ${status.meanTickMs.toFixed(3)} ms / max ${status.maxTickMs.toFixed(3)} ms, ` +
      `last save ${lastSave ? `tick ${lastSave.tick}` : 'none'}`,
    );

    if (dropped > 0) {
      log.warn(`Simulation fell behind and dropped ${dropped} ticks since the last status report`);
    }
  } catch (error) {
    log.error('Failed to read simulation status:', error);
  }
}

const supervisor = new SimulationSupervisor((message) => {
  switch (message.type) {
    case 'world.ready':
      log.info(
        `Simulation ready at tick ${message.data.tick} with ${message.data.population} entities` +
        ` (${message.data.restored ? 'restored' : 'new world'})`,
      );
      simulation.requestSnapshot();
      void saveWorld('baseline');
      // A restarted worker is ready again; the timers from its last run are replaced.
      clearInterval(saveTimer);
      clearInterval(statusTimer);
      clearInterval(sampleTimer);
      saveTimer = setInterval(() => void saveWorld('periodic'), SAVE_INTERVAL_MS);
      statusTimer = setInterval(() => void logStatus(), STATUS_INTERVAL_MS);
      sampleTimer = setInterval(() => void recordOverviewSample(false), 5_000);
      void recordOverviewSample(false);
      break;

    case 'world.snapshot':
      browserServer.setLatestSnapshot(message.data);
      browserServer.broadcast({
        type: 'world.snapshot',
        data: message.data,
      });
      log.debug(`World snapshot at tick ${message.data.tick}: ${message.data.entities.length} entities`);
      break;

    case 'world.delta':
      browserServer.applyDelta(message.data);
      browserServer.broadcast({
        type: 'world.delta',
        data: message.data,
      });
      break;

    case 'world.chronicle': {
      const feedEntries = chronicleFeed.push(message.data.entries);
      // Minor labour rows stay out of the retained feed but still reach
      // browsers so expression can offer a rare bubble.
      const expressionExtras = message.data.entries.filter(
        (entry) => entry.tier === 'minor' && isLabourExpressionEntry(entry),
      );
      const entries = feedEntries.length === 0
        ? expressionExtras
        : expressionExtras.length === 0
          ? feedEntries
          : [...feedEntries, ...expressionExtras.filter(
            (entry) => !feedEntries.some((feed) => feed.eventId === entry.eventId),
          )];

      if (entries.length > 0) {
        browserServer.broadcast({ type: 'world.chronicle', data: { entries } });
      }
      break;
    }

    case 'world.error':
      log.error(`Simulation error: ${message.data.message}`);
      break;
  }
}, {
  loadLatest: () => store.loadLatest(),
  fresh: { seed: 12345, population: 20 },
});
const simulation = supervisor.worker;

const overviewHistory: OverviewSample[] = store.listSamples();

async function recordOverviewSample(persist: boolean): Promise<void> {
  try {
    const [world, status] = await Promise.all([simulation.inspectWorld(), simulation.getStatus()]);
    const sample = sampleFromOverview(world, status.meanTickMs);
    overviewHistory.push(sample);
    if (overviewHistory.length > 720) overviewHistory.splice(0, overviewHistory.length - 720);
    if (persist) store.recordSample(sample);
  } catch (error) {
    log.debug('Skipped an overview sample:', error);
  }
}

function iterationCheckpoints() {
  const checkpoints = [];
  const save = readCheckpointFromDatabase(DB_PATH, {
    id: 'save',
    label: 'Latest save',
    source: 'save',
    currentSaveVersion: PERSISTED_WORLD_VERSION,
  });

  if (save) checkpoints.push(save);
  checkpoints.push(...listBackupCheckpoints(BACKUPS.dir, PERSISTED_WORLD_VERSION));
  return checkpoints;
}

const inspectionServer = createInspectionServer({
  getStatus: () => simulation.getStatus(),
  inspectEntity: (id) => simulation.inspectEntity(id),
  inspectHistory: async (id) => {
    const live = await simulation.inspectHistory(id);

    if (!live) return undefined;

    return mergeHistory(store.eventsForParticipant(id), live);
  },
  inspectLog: async (query) => {
    const live = await simulation.inspectLog(query);

    return mergeLogPage(store.eventsPage(query), live, query.limit);
  },
  getSnapshot: () => browserServer.getLatestSnapshot(),
  getRecentChronicle: () => chronicleFeed.recent(),
  getServerInfo: () => ({
    startedAt,
    browserClients: browserServer.clientCount,
    lastSave,
    lastBackup,
    worker: supervisor.status,
    saveIntervalMs: SAVE_INTERVAL_MS,
    backupIntervalMs: BACKUPS.intervalMs,
  }),
  inspectWorld: () => simulation.inspectWorld(),
  inspectLogAfter: (after) => simulation.inspectLogAfter(after),
  eventCounts: (participant) => store.eventTypeCounts(participant),
  maxEventSequence: () => store.maxEventSequence(),
  getOverviewHistory: () => overviewHistory,
  getIterations: () => iterationCheckpoints(),
  getSaveVersion: () => store.latestSnapshotMeta()?.saveVersion ?? PERSISTED_WORLD_VERSION,
});

const commandGateway = new CommandGateway(simulation, {
  rateLimit: { limit: COMMAND_RATE_LIMIT, windowMs: COMMAND_RATE_WINDOW_MS },
  receipts: store,
  cooldowns: {
    ...Object.fromEntries(INTERVENTION_COMMAND_TYPES.map((type) => [type, INTERVENTION_COOLDOWN_MS])),
    ...Object.fromEntries(QUEST_COMMAND_TYPES.map((type) => [type, QUEST_ASSIGN_COOLDOWN_MS])),
  },
});
const commandServer = createCommandServer({
  viewers: store,
  gateway: commandGateway,
  getDirector: async () => (await simulation.getStatus()).director,
  streamerToken: STREAMER_TOKEN,
  corsOrigin: COMMAND_CORS_ORIGIN,
});

inspectionServer
  .listen({ host: LOCAL_HOST, port: INSPECT_PORT })
  .then((address) => log.info(`Inspection API listening on ${address}`))
  .catch((error) => log.error('Failed to start the inspection API:', error));

commandServer
  .listen({ host: COMMAND_HOST, port: COMMAND_PORT })
  .then((address) => {
    log.info(`Command API listening on ${address}`);
    if (STREAMER_TOKEN) log.info('Streamer routes require Authorization: Bearer <SIMSAND_STREAMER_TOKEN>');
  })
  .catch((error) => log.error('Failed to start the command API:', error));

const twitchChannel = process.env.SIMSAND_TWITCH_CHANNEL;
const twitchNick = process.env.SIMSAND_TWITCH_NICK;
const twitchToken = process.env.SIMSAND_TWITCH_TOKEN;

let twitchAdapter: TwitchIrcAdapter | undefined;

if (twitchChannel && twitchNick && twitchToken) {
  twitchAdapter = new TwitchIrcAdapter({
    channel: twitchChannel,
    nick: twitchNick,
    token: twitchToken,
    onMessage: async (message) => {
      const outcome = await processChatMessage(message, store, commandGateway, {
        now: () => new Date().toISOString(),
        newViewerId: () => `viewer-${randomUUID().replace(/-/g, '')}`,
      });
      const feedback = viewerFeedback(outcome, message);

      if (feedback) twitchAdapter?.say(feedback);
    },
  });
  twitchAdapter.start();
} else if (twitchChannel || twitchNick || twitchToken) {
  log.warn('Twitch IRC ignored because SIMSAND_TWITCH_CHANNEL, SIMSAND_TWITCH_NICK and SIMSAND_TWITCH_TOKEN must all be set');
}

log.info(`Opening the world in ${DB_PATH}`);
supervisor.start();

if (BACKUPS.intervalMs !== null) {
  log.info(`Backing up every ${BACKUPS.intervalMs} ms to ${BACKUPS.dir}, keeping ${BACKUPS.keep}`);
  backupTimer = setInterval(() => void backupWorld(), BACKUPS.intervalMs);
}

let stopping = false;

async function shutdown(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;

  log.info(`Received ${signal}; saving and stopping simulation...`);
  clearInterval(saveTimer);
  clearInterval(statusTimer);
  clearInterval(backupTimer);
  clearInterval(sampleTimer);
  await saveWorld('shutdown');
  twitchAdapter?.stop();
  await supervisor.stop();
  await commandServer.close();
  await inspectionServer.close();
  await browserServer.close();
  store.close();
  process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
