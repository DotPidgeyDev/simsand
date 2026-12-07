import { describe, expect, it } from 'vitest';

import type { SimulationLogEvent } from '@simsand/shared';

import { mergeHistory, mergeLogPage } from './log-history.js';

function event(eventId: string, tick: number, participant: string): SimulationLogEvent {
  return {
    eventId,
    type: 'action.ended',
    tick,
    elapsedSeconds: tick / 10,
    participants: [participant],
    location: { x: 1, y: 1 },
    payload: { action: 'eat', result: 'completed', initiator: participant },
  };
}

describe('mergeHistory', () => {
  it('keeps a retained event the live log has dropped and prefers the live copy', () => {
    const retained = [event('log-1', 1, 'left'), event('log-2', 2, 'left')];
    const live = [event('log-2', 2, 'left'), event('log-3', 3, 'left')];

    expect(mergeHistory(retained, live).map((entry) => entry.eventId)).toEqual([
      'log-1',
      'log-2',
      'log-3',
    ]);
  });
});

describe('mergeLogPage', () => {
  it('takes the newest of the saved and unsaved pages, once each', () => {
    const retained = [event('log-3', 3, 'left'), event('log-2', 2, 'left'), event('log-1', 1, 'left')];
    const live = [event('log-5', 5, 'left'), event('log-4', 4, 'left'), event('log-3', 3, 'left')];

    expect(mergeLogPage(retained, live, 4).map((entry) => entry.eventId)).toEqual([
      'log-5',
      'log-4',
      'log-3',
      'log-2',
    ]);
  });
});
