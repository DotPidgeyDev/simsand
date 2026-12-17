import { describe, expect, it } from 'vitest';

import { TERRAIN_TYPES } from '@simsand/shared';

import { createWorldMap, generateWorldMap, getTile, stampShelters } from '../core/map.js';
import { createSimulationWorld } from '../core/world.js';
import {
  SHELTER_CAPACITY,
  claimShelter,
  generateShelterSites,
  nearestFreeShelterTile,
  placeGeneratedShelters,
  releaseShelter,
  shelterKey,
  usableShelterAt,
} from './shelter.js';

describe('shelter sites', () => {
  it('stamps a shelter building on grass, clear of camp tiles', () => {
    const map = createWorldMap(16, 16, 'grass');
    map.tiles[2 * 16 + 2] = TERRAIN_TYPES.indexOf('camp');
    stampShelters(map, 7);

    const sites = generateShelterSites(map);

    expect(sites.length).toBe(SHELTER_CAPACITY);
    expect(sites.every((site) => getTile(map, site.x, site.y) === 'shelter')).toBe(true);
    expect(sites.every((site) => Math.max(Math.abs(site.x - 2), Math.abs(site.y - 2)) >= 2)).toBe(true);

    const keys = new Set(sites.map((site) => shelterKey(16, site.x, site.y)));
    const start = sites[0]!;
    const reach = new Set<number>([shelterKey(16, start.x, start.y)]);
    const queue = [start];

    while (queue.length > 0) {
      const tile = queue.pop()!;

      for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) {
        const key = shelterKey(16, tile.x + dx, tile.y + dy);
        if (!keys.has(key) || reach.has(key)) continue;
        reach.add(key);
        queue.push({ x: tile.x + dx, y: tile.y + dy });
      }
    }

    expect(reach.size).toBe(sites.length);
  });

  it('sites the building near camp and water when grass allows', () => {
    const map = createWorldMap(24, 24, 'grass');
    map.tiles[3 * 24 + 3] = TERRAIN_TYPES.indexOf('camp');
    map.tiles[3 * 24 + 8] = TERRAIN_TYPES.indexOf('water');
    stampShelters(map, 11);

    const sites = generateShelterSites(map);
    const cx = sites.reduce((sum, site) => sum + site.x, 0) / sites.length;
    const cy = sites.reduce((sum, site) => sum + site.y, 0) / sites.length;

    // Prefer the village corner over the empty map centre.
    expect(Math.hypot(cx - 5.5, cy - 3)).toBeLessThan(Math.hypot(cx - 11.5, cy - 11.5));
  });

  it('places the same building for a generated map every time', () => {
    const map = generateWorldMap(11);
    const world = createSimulationWorld(map, 11);
    placeGeneratedShelters(world);

    expect([...world.shelters].sort((a, b) => a - b)).toEqual(
      generateShelterSites(map).map((site) => shelterKey(map.width, site.x, site.y)),
    );
    expect(world.shelters.size).toBe(SHELTER_CAPACITY);
    expect(generateWorldMap(11).tiles).toEqual(map.tiles);
  });

  it('claims a free spot exclusively and releases it on wake', () => {
    const map = createWorldMap(16, 16, 'grass');
    map.tiles[1 * 16 + 1] = TERRAIN_TYPES.indexOf('camp');
    const world = createSimulationWorld(map, 3);
    placeGeneratedShelters(world);
    const [first, second] = [...world.shelters].map((key) => ({
      x: key % map.width,
      y: Math.floor(key / map.width),
    }));

    expect(claimShelter(world, 'a', first!.x, first!.y)).toBe(true);
    expect(usableShelterAt(world, first!.x, first!.y, 'a')).toBe(true);
    expect(usableShelterAt(world, first!.x, first!.y, 'b')).toBe(false);
    expect(claimShelter(world, 'b', first!.x, first!.y)).toBe(false);
    expect(claimShelter(world, 'b', second!.x, second!.y)).toBe(true);

    releaseShelter(world, 'a');
    expect(usableShelterAt(world, first!.x, first!.y, 'b')).toBe(true);
    expect(nearestFreeShelterTile(world, 0, 0)?.distance).toBeGreaterThan(0);
  });

  it('routes toward a free spot and stops routing when every spot is taken', () => {
    const map = createWorldMap(16, 16, 'grass');
    map.tiles[1 * 16 + 1] = TERRAIN_TYPES.indexOf('camp');
    const world = createSimulationWorld(map, 3);
    placeGeneratedShelters(world);

    const fromCorner = nearestFreeShelterTile(world, 0, 0);
    expect(fromCorner).toBeDefined();
    expect(fromCorner!.distance).toBeGreaterThan(0);

    for (const key of world.shelters) {
      const x = key % map.width;
      const y = Math.floor(key / map.width);
      claimShelter(world, `sleeper-${key}`, x, y);
    }

    expect(nearestFreeShelterTile(world, 0, 0)).toBeUndefined();
  });
});
