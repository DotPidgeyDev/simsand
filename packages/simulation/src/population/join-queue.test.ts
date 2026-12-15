import { describe, expect, it } from 'vitest';

import {
  baseDisplayName,
  enqueueViewer,
  leaveQueue,
  sequentialDisplayName,
  toRoman,
} from './join-queue.js';
import { createSimulationWorld } from '../core/world.js';

describe('join queue naming', () => {
  it('numbers lives with Roman suffixes', () => {
    expect(sequentialDisplayName('Ada', 1)).toBe('Ada');
    expect(sequentialDisplayName('Ada', 2)).toBe('Ada II');
    expect(sequentialDisplayName('Ada', 3)).toBe('Ada III');
    expect(toRoman(14)).toBe('XIV');
  });

  it('strips a trailing Roman before assigning the next life', () => {
    expect(baseDisplayName('Ada II')).toBe('Ada');
    expect(sequentialDisplayName('Ada II', 3)).toBe('Ada III');
  });
});

describe('join queue FIFO', () => {
  it('enqueues at the back and leaves by viewer id', () => {
    const world = createSimulationWorld();
    enqueueViewer(world, 'viewer-1', 'Ada');
    enqueueViewer(world, 'viewer-2', 'Bea');

    expect(world.joinQueue.map((entry) => entry.viewerId)).toEqual(['viewer-1', 'viewer-2']);
    expect(leaveQueue(world, 'viewer-1')).toBe(true);
    expect(world.joinQueue.map((entry) => entry.viewerId)).toEqual(['viewer-2']);
    expect(leaveQueue(world, 'viewer-1')).toBe(false);
  });
});
