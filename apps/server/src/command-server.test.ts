import { DatabaseSync } from 'node:sqlite';

import { afterEach, describe, expect, it } from 'vitest';

import type { CommandIssuer, CommandResult } from '@simsand/shared';

import { CommandGateway } from './command-gateway.js';
import { createCommandServer } from './command-server.js';
import type { ViewerDirectory } from './command-server.js';
import { WorldStore } from './world-store.js';
import type { ViewerRecord } from './world-store.js';

function directory(): ViewerDirectory & { viewers: Map<string, ViewerRecord> } {
  const viewers = new Map<string, ViewerRecord>();
  const unsupported = () => {
    throw new Error('moderation is not available on the in-memory test directory');
  };

  return {
    viewers,
    createViewer(viewer) {
      viewers.set(viewer.id, viewer);
    },
    getViewer(id) {
      return viewers.get(id);
    },
    ensureViewerForPlatform(_platform, _platformUserId, _platformUsername, displayName, now, newViewerId) {
      const viewer: ViewerRecord = {
        id: newViewerId(),
        displayName,
        createdAt: now(),
        status: 'active',
      };
      viewers.set(viewer.id, viewer);
      return viewer;
    },
    banViewer: unsupported,
    unbanViewer: unsupported,
    banPlatform: unsupported,
    unbanPlatform: unsupported,
    listModerationActions: () => [],
  };
}

describe('command server', () => {
  let app: ReturnType<typeof createCommandServer> | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  it('registers a viewer and submits their create as that issuer', async () => {
    const viewers = directory();
    const sent: CommandIssuer[] = [];
    const gateway = new CommandGateway({
      executeCommand: async (command) => {
        sent.push(command.issuer);
        return { commandId: command.commandId, status: 'applied', tick: 1, events: [] };
      },
    }, { now: () => 1_000, newId: () => 'command-1' });

    app = createCommandServer({
      viewers,
      gateway,
      now: () => new Date('2026-11-23T08:00:00.000Z'),
      newViewerId: () => 'viewer-1',
    });

    const registered = await app.inject({
      method: 'POST',
      url: '/viewers',
      payload: { displayName: 'Ada' },
    });

    expect(registered.statusCode).toBe(201);
    expect(registered.json()).toEqual({
      id: 'viewer-1',
      displayName: 'Ada',
      createdAt: '2026-11-23T08:00:00.000Z',
      status: 'active',
    });

    const joined = await app.inject({
      method: 'POST',
      url: '/viewers/viewer-1/commands',
      payload: {
        protocolVersion: 1,
        command: {
          type: 'viewer.join',
          params: { displayName: 'Ada' },
        },
      },
    });

    expect(joined.statusCode).toBe(200);
    expect(joined.json()).toMatchObject({ commandId: 'command-1', status: 'applied' });
    expect(sent).toEqual([{ source: 'viewer', id: 'viewer-1' }]);
  });

  it('rejects a body that tries to name its own issuer before the simulation sees it', async () => {
    const gateway = new CommandGateway({
      executeCommand: async (): Promise<CommandResult> => {
        throw new Error('simulation should not be called');
      },
    });

    app = createCommandServer({
      viewers: directory(),
      gateway,
      newViewerId: () => 'viewer-1',
    });

    await app.inject({ method: 'POST', url: '/viewers', payload: { displayName: 'Ada' } });

    const response = await app.inject({
      method: 'POST',
      url: '/viewers/viewer-1/commands',
      payload: {
        protocolVersion: 1,
        issuer: { source: 'admin', id: 'spoofed' },
        command: { type: 'character.create', params: { characterId: 'ada', x: 1, y: 1 } },
      },
    });

    expect(response.json()).toMatchObject({ status: 'rejected', reason: 'invalid_command' });
  });

  it('submits streamer interventions as the local streamer', async () => {
    const sent: CommandIssuer[] = [];
    let now = 1_000;

    app = createCommandServer({
      viewers: directory(),
      gateway: new CommandGateway({
        executeCommand: async (command) => {
          sent.push(command.issuer);
          return { commandId: command.commandId, status: 'applied', tick: 1, events: [] };
        },
      }, {
        now: () => now,
        newId: () => 'command-1',
        cooldowns: { 'intervention.bless': 30_000 },
      }),
    });

    const response = await app.inject({
      method: 'POST',
      url: '/streamer/commands',
      payload: {
        protocolVersion: 1,
        command: { type: 'intervention.bless', params: { characterId: 'ada' } },
      },
    });

    expect(response.json()).toMatchObject({ commandId: 'command-1', status: 'applied' });
    expect(sent).toEqual([{ source: 'streamer', id: 'local-streamer' }]);

    now = 11_000;
    const cooldowns = await app.inject({ method: 'GET', url: '/streamer/cooldowns' });

    expect(cooldowns.json()).toEqual({
      cooldowns: {
        'intervention.bless': 20_000,
        'intervention.curse': 0,
        'intervention.bounty': 0,
        'intervention.gift': 0,
        'quest.assign': 0,
      },
    });
  });

  it('exposes the live director config for the streamer panel', async () => {
    const director = {
      enabled: true,
      rules: { mercy: true, scarcity: false, kindness: true, hubris: true },
      checkSeconds: 5,
      actSeconds: 90,
      targetSeconds: 300,
      mercyAfterSeconds: 60,
      mercyRadius: 8,
      kindnessWindowSeconds: 300,
      kindnessActs: 3,
      hoardMinItems: 12,
      hoardFactor: 3,
      scarcityBounty: 3,
    };

    app = createCommandServer({
      viewers: directory(),
      gateway: new CommandGateway({
        executeCommand: async () => {
          throw new Error('unused');
        },
      }),
      getDirector: async () => director,
    });

    const response = await app.inject({ method: 'GET', url: '/streamer/director' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ director });
  });

  it('does not accept a command for an unknown viewer', async () => {
    app = createCommandServer({
      viewers: directory(),
      gateway: new CommandGateway({
        executeCommand: async () => {
          throw new Error('simulation should not be called');
        },
      }),
    });

    const response = await app.inject({
      method: 'POST',
      url: '/viewers/viewer-missing/commands',
      payload: {
        protocolVersion: 1,
        command: { type: 'character.create', params: { characterId: 'ada', x: 1, y: 1 } },
      },
    });

    expect(response.statusCode).toBe(404);
  });

  it('accepts a normalized chat join through the platform route', async () => {
    const viewers = new WorldStore(new DatabaseSync(':memory:'));
    const gateway = new CommandGateway({
      executeCommand: async (command) => ({
        commandId: command.commandId,
        status: 'applied',
        tick: 2,
        events: [],
      }),
    }, { now: () => 1_000, newId: () => 'command-9' });

    app = createCommandServer({
      viewers,
      gateway,
      newViewerId: () => 'viewer-platform-1',
    });

    const response = await app.inject({
      method: 'POST',
      url: '/platform/chat',
      payload: {
        platform: 'twitch',
        platformUserId: '9001',
        platformUsername: 'ada',
        displayName: 'Ada',
        messageId: 'chat-9001',
        text: '!join streamer 12 13',
        receivedAt: 1_000,
      },
    });

    expect(response.json()).toMatchObject({
      status: 'applied',
      viewerId: 'viewer-platform-1',
      result: { status: 'applied', tick: 2 },
      feedback: '@ada Welcome! Your character has entered the world.',
    });
  });

  it('refuses commands from a banned viewer and leaves them banned until unban', async () => {
    const viewers = new WorldStore(new DatabaseSync(':memory:'));
    let nextId = 0;
    const gateway = new CommandGateway({
      executeCommand: async () => {
        throw new Error('simulation should not be called for a banned viewer');
      },
    });

    app = createCommandServer({
      viewers,
      gateway,
      now: () => new Date('2026-11-25T08:00:00.000Z'),
      newViewerId: () => `viewer-${++nextId}`,
    });

    const registered = await app.inject({ method: 'POST', url: '/viewers', payload: { displayName: 'Ada' } });
    const viewerId = registered.json().id as string;

    const banned = await app.inject({
      method: 'POST',
      url: '/moderation/bans',
      payload: { type: 'viewer', viewerId, reason: 'spam' },
    });

    expect(banned.statusCode).toBe(201);
    expect(banned.json()).toMatchObject({
      action: 'ban_viewer',
      targetType: 'viewer',
      targetId: viewerId,
      reason: 'spam',
      actor: 'local-admin',
    });

    const refused = await app.inject({
      method: 'POST',
      url: `/viewers/${viewerId}/commands`,
      payload: {
        protocolVersion: 1,
        command: { type: 'character.create', params: { characterId: 'ada', x: 1, y: 1 } },
      },
    });

    expect(refused.json()).toMatchObject({ status: 'rejected', reason: 'banned' });

    await app.inject({
      method: 'POST',
      url: '/moderation/bans',
      payload: { type: 'platform', platform: 'twitch', platformUserId: '9001', reason: 'abuse' },
    });

    const bannedChat = await app.inject({
      method: 'POST',
      url: '/platform/chat',
      payload: {
        platform: 'twitch',
        platformUserId: '9001',
        platformUsername: 'ada',
        displayName: 'Ada',
        messageId: 'chat-ban-1',
        text: '!join streamer 12 13',
        receivedAt: 1_000,
      },
    });

    expect(bannedChat.json()).toMatchObject({
      status: 'banned',
      feedback: '@ada You cannot join right now.',
    });

    await app.inject({
      method: 'POST',
      url: '/moderation/unbans',
      payload: { type: 'viewer', viewerId, reason: 'appeal' },
    });

    const actions = await app.inject({ method: 'GET', url: '/moderation/actions' });
    expect(actions.json().actions.map((entry: { action: string }) => entry.action)).toEqual([
      'unban_viewer',
      'ban_platform',
      'ban_viewer',
    ]);
  });

  it('rejects a display name the server will not store', async () => {
    app = createCommandServer({
      viewers: directory(),
      gateway: new CommandGateway({
        executeCommand: async () => {
          throw new Error('simulation should not be called');
        },
      }),
    });

    const response = await app.inject({
      method: 'POST',
      url: '/viewers',
      payload: { displayName: '   ' },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: 'invalid_viewer' });
  });

  it('keeps streamer routes open when no token is configured', async () => {
    app = createCommandServer({
      viewers: directory(),
      gateway: new CommandGateway({
        executeCommand: async (command) => (
          { commandId: command.commandId, status: 'applied', tick: 1, events: [] }
        ),
      }, { newId: () => 'command-open' }),
    });

    const response = await app.inject({
      method: 'POST',
      url: '/streamer/commands',
      payload: {
        protocolVersion: 1,
        command: { type: 'intervention.bless', params: { characterId: 'ada' } },
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ status: 'applied' });
  });

  it('requires a bearer token on streamer routes when configured', async () => {
    const token = 'streamer-secret';
    app = createCommandServer({
      viewers: directory(),
      gateway: new CommandGateway({
        executeCommand: async (command) => (
          { commandId: command.commandId, status: 'applied', tick: 1, events: [] }
        ),
      }, { newId: () => 'command-auth' }),
      streamerToken: token,
      getDirector: async () => ({
        enabled: true,
        rules: { mercy: true, scarcity: true, kindness: true, hubris: true },
        checkSeconds: 5,
        actSeconds: 60,
        targetSeconds: 300,
        mercyAfterSeconds: 60,
        mercyRadius: 8,
        kindnessWindowSeconds: 300,
        kindnessActs: 3,
        hoardMinItems: 12,
        hoardFactor: 3,
        scarcityBounty: 3,
      }),
    });

    const missing = await app.inject({ method: 'GET', url: '/streamer/cooldowns' });
    expect(missing.statusCode).toBe(401);
    expect(missing.json()).toMatchObject({ error: 'unauthorized' });

    const wrong = await app.inject({
      method: 'GET',
      url: '/streamer/cooldowns',
      headers: { authorization: 'Bearer wrong-token' },
    });
    expect(wrong.statusCode).toBe(401);

    const ok = await app.inject({
      method: 'POST',
      url: '/streamer/commands',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        protocolVersion: 1,
        command: { type: 'intervention.bless', params: { characterId: 'ada' } },
      },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({ status: 'applied' });

    const director = await app.inject({
      method: 'GET',
      url: '/streamer/director',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(director.statusCode).toBe(200);
    expect(director.json()).toMatchObject({ director: { enabled: true } });
  });

  it('answers CORS preflight and headers when an origin is configured', async () => {
    const origin = 'https://panel.example';
    app = createCommandServer({
      viewers: directory(),
      gateway: new CommandGateway({
        executeCommand: async () => {
          throw new Error('unused');
        },
      }),
      streamerToken: 'secret',
      corsOrigin: origin,
    });

    const preflight = await app.inject({
      method: 'OPTIONS',
      url: '/streamer/cooldowns',
      headers: {
        origin,
        'access-control-request-method': 'GET',
        'access-control-request-headers': 'authorization',
      },
    });

    expect(preflight.statusCode).toBe(204);
    expect(preflight.headers['access-control-allow-origin']).toBe(origin);
    expect(preflight.headers['access-control-allow-headers']).toMatch(/authorization/i);

    const response = await app.inject({
      method: 'GET',
      url: '/streamer/cooldowns',
      headers: { authorization: 'Bearer secret', origin },
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers['access-control-allow-origin']).toBe(origin);
  });
});
