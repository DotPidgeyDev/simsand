import { describe, expect, it } from 'vitest';

import { TERRAIN_TYPES } from '@simsand/shared';

import { createWorldMap, generateWorldMap } from '../core/map.js';
import { createSimulationWorld } from '../core/world.js';
import {
  claimShelter,
  generateShelterSites,
  nearestFreeShelterTile,
  placeGeneratedShelters,
  releaseShelter,
  shelterKey,
  usableShelterAt,
} from './shelter.js';

describe('shelter sites', () => {
  it('stamps grass beside camps and never on the camp tile itself', () => {
    const map = createWorldMap(5, 5, 'grass');
    map.tiles[2 * 5 + 2] = TERRAIN_TYPES.indexOf('camp');

    const sites = generateShelterSites(map);

    expect(sites).toEqual([
      { x: 2, y: 1 },
      { x: 1, y: 2 },
      { x: 3, y: 2 },
      { x: 2, y: 3 },
    ]);
    expect(sites.every((site) => !(site.x === 2 && site.y === 2))).toBe(true);
  });

  it('places the same sites for a generated map every time', () => {
    const map = generateWorldMap(11);
    const world = createSimulationWorld(map, 11);
    placeGeneratedShelters(world);

    expect([...world.shelters].sort((a, b) => a - b)).toEqual(
      generateShelterSites(map).map((site) => shelterKey(map.width, site.x, site.y)),
    );
    expect(world.shelters.size).toBeGreaterThan(0);
  });

  it('claims a free spot exclusively and releases it on wake', () => {
    const map = createWorldMap(5, 5, 'grass');
    map.tiles[2 * 5 + 2] = TERRAIN_TYPES.indexOf('camp');
    const world = createSimulationWorld(map);
    placeGeneratedShelters(world);

    expect(claimShelter(world, 'a', 2, 1)).toBe(true);
    expect(usableShelterAt(world, 2, 1, 'a')).toBe(true);
    expect(usableShelterAt(world, 2, 1, 'b')).toBe(false);
    expect(claimShelter(world, 'b', 2, 1)).toBe(false);
    expect(claimShelter(world, 'b', 1, 2)).toBe(true);

    releaseShelter(world, 'a');
    expect(usableShelterAt(world, 2, 1, 'b')).toBe(true);
    expect(nearestFreeShelterTile(world, 0, 0)?.distance).toBeGreaterThan(0);
  });

  it('routes toward a free spot and stops routing when every spot is taken', () => {
    const map = createWorldMap(5, 5, 'grass');
    map.tiles[2 * 5 + 2] = TERRAIN_TYPES.indexOf('camp');
    const world = createSimulationWorld(map);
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
