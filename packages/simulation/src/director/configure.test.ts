import { describe, expect, it } from 'vitest';

import { createSimulationClock } from '../core/clock.js';
import { createWorldMap } from '../core/map.js';
import { createSimulationRunner } from '../core/runner.js';
import { createSimulationWorld } from '../core/world.js';

import { configureDirector, directorConfigOf } from './configure.js';
import { directorDefaults } from './settings.js';

function runner(director: boolean | null = true) {
  const world = createSimulationWorld(createWorldMap(8, 8, 'grass'), 1);
  return createSimulationRunner(world, createSimulationClock(), {
    director: director === null ? null : director,
  });
}

function command(params: Parameters<typeof configureDirector>[1]['params']) {
  return {
    type: 'director.configure' as const,
    params,
    commandId: 'cmd-1',
    issuer: { source: 'streamer' as const, id: 'local-streamer' },
    submittedAt: 1,
  };
}

describe('configureDirector', () => {
  it('turns rules and thresholds on the running director, and audits the result', () => {
    const active = runner(true);

    const result = configureDirector(active, command({
      rules: { hubris: false },
      actSeconds: 90,
      hoardMinItems: 20,
    }));

    expect(result.status).toBe('applied');
    expect(active.director).toMatchObject({
      rules: { mercy: true, scarcity: true, kindness: true, hubris: false },
      actSeconds: 90,
      hoardMinItems: 20,
      checkSeconds: directorDefaults.checkSeconds,
    });
    expect(directorConfigOf(active).enabled).toBe(true);
    expect(active.world.log).toMatchObject([{
      type: 'director.configured',
      participants: [],
      payload: {
        commandId: 'cmd-1',
        issuer: { source: 'streamer', id: 'local-streamer' },
        config: { enabled: true, rules: { hubris: false }, actSeconds: 90 },
      },
    }]);
  });

  it('can turn the director off and on again from defaults', () => {
    const active = runner(true);

    expect(configureDirector(active, command({ enabled: false })).status).toBe('applied');
    expect(active.director).toBeNull();
    expect(directorConfigOf(active).enabled).toBe(false);

    expect(configureDirector(active, command({ enabled: true, rules: { mercy: false } })).status).toBe('applied');
    expect(active.director).toMatchObject({
      ...directorDefaults,
      rules: { mercy: false, scarcity: true, kindness: true, hubris: true },
    });
  });

  it('rejects an invalid threshold without changing settings', () => {
    const active = runner(true);
    const before = structuredClone(active.director);

    expect(configureDirector(active, command({ actSeconds: -1 }))).toMatchObject({
      status: 'rejected',
      reason: 'invalid_command',
    });
    expect(active.director).toEqual(before);
    expect(active.world.log).toEqual([]);
  });
});
