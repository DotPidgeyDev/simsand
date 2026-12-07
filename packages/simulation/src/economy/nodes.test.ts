import { describe, expect, it } from 'vitest';

import { createWorldMap } from '../core/map.js';
import { createSimulationWorld } from '../core/world.js';
import { nearestNodeTile, nodeKey, takeResource } from './nodes.js';

describe('nearestNodeTile', () => {
  it('follows piles that appear and disappear, including direct map edits', () => {
    const map = createWorldMap(10, 1, 'grass');
    const world = createSimulationWorld(map, 1);
    world.nodes.set(nodeKey(map.width, 9, 0), { x: 9, y: 0, item: 'material', quantity: 1 });

    expect(nearestNodeTile(world, 0.5, 0.5)?.distance).toBe(9);

    world.nodes.set(nodeKey(map.width, 3, 0), { x: 3, y: 0, item: 'material', quantity: 1 });
    expect(nearestNodeTile(world, 0.5, 0.5)?.distance).toBe(3);

    world.elapsedSeconds = 0;
    takeResource(world, 3.5, 0.5);
    expect(nearestNodeTile(world, 0.5, 0.5)?.distance).toBe(9);

    world.nodes.clear();
    expect(nearestNodeTile(world, 0.5, 0.5)).toBeUndefined();
  });

  it('keeps the same route while only a pile quantity changes', () => {
    const world = createSimulationWorld(createWorldMap(6, 1, 'grass'), 1);
    world.nodes.set(nodeKey(6, 5, 0), { x: 5, y: 0, item: 'material', quantity: 3 });
    const generation = world.nodes.generation;

    takeResource(world, 5.5, 0.5);
    world.nodes.set(nodeKey(6, 5, 0), { x: 5, y: 0, item: 'material', quantity: 2 });

    expect(world.nodes.generation).toBe(generation);
    expect(nearestNodeTile(world, 0.5, 0.5)?.distance).toBe(5);
  });
});
