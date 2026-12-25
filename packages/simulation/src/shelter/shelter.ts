import type { TerrainRoute } from '../core/map.js';
import { SHELTER_BUILDING_SIDE, getTile, routesToward, stampShelters } from '../core/map.js';
import type { WorldMap } from '../core/map.js';
import type { SimulationWorld } from '../core/world.js';

// Occupancy map that bumps `generation` whenever the free set changes, so
// the shared route-toward-free-spots field rebuilds only then.
export class ShelterOccupancy extends Map<number, string> {
  generation = 0;

  override set(key: number, characterId: string): this {
    const previous = this.get(key);

    if (previous === characterId) return this;

    super.set(key, characterId);
    this.generation += 1;
    return this;
  }

  override delete(key: number): boolean {
    const removed = super.delete(key);
    if (removed) this.generation += 1;
    return removed;
  }

  override clear(): void {
    if (this.size > 0) this.generation += 1;
    super.clear();
  }
}

export const SHELTER_CAPACITY = SHELTER_BUILDING_SIDE * SHELTER_BUILDING_SIDE;

// Quiet seconds after waking in the building so neighbours can greet before
// labour pulls them away. Matches about one social beat.
export const SHELTER_LINGER_SECONDS = 20;

// Sleep spots are the shelter-terrain building tiles themselves.
export function generateShelterSites(map: WorldMap): Array<{ x: number; y: number }> {
  const sites: Array<{ x: number; y: number }> = [];

  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      if (getTile(map, x, y) !== 'shelter') continue;
      sites.push({ x, y });
    }
  }

  return sites.sort((left, right) => left.y - right.y || left.x - right.x);
}

// Sync the runtime shelter set from shelter terrain. Stamps a building when
// the map has none yet (tests / older blank maps). generateWorldMap already
// stamps, so a normal new world only collects here.
export function placeGeneratedShelters(world: SimulationWorld): void {
  stampShelters(world.map, world.seed);
  world.shelters = new Set(
    generateShelterSites(world.map).map((site) => shelterKey(world.map.width, site.x, site.y)),
  );
  world.shelterOccupancy.clear();
}

export function shelterKey(width: number, x: number, y: number): number {
  return Math.floor(y) * width + Math.floor(x);
}

export function isShelterTile(world: SimulationWorld, x: number, y: number): boolean {
  return world.shelters.has(shelterKey(world.map.width, x, y));
}

// Free, or already claimed by this sleeper.
export function usableShelterAt(
  world: SimulationWorld,
  x: number,
  y: number,
  characterId: string,
): boolean {
  const key = shelterKey(world.map.width, x, y);

  if (!world.shelters.has(key)) return false;

  const owner = world.shelterOccupancy.get(key);

  return owner === undefined || owner === characterId;
}

export function ownsShelter(world: SimulationWorld, characterId: string): boolean {
  return ownedShelterTile(world, characterId) !== undefined;
}

// The tile this character still claims, including while they are away
// eating or drinking. Missing when they hold no bed.
export function ownedShelterTile(
  world: SimulationWorld,
  characterId: string,
): { x: number; y: number } | undefined {
  for (const [key, owner] of world.shelterOccupancy) {
    if (owner !== characterId) continue;

    return { x: key % world.map.width, y: Math.floor(key / world.map.width) };
  }

  return undefined;
}

export function claimShelter(
  world: SimulationWorld,
  characterId: string,
  x: number,
  y: number,
): boolean {
  const key = shelterKey(world.map.width, x, y);

  if (!world.shelters.has(key)) return false;

  const owner = world.shelterOccupancy.get(key);

  if (owner !== undefined && owner !== characterId) return false;

  releaseShelter(world, characterId);
  world.shelterOccupancy.set(key, characterId);

  return true;
}

export function releaseShelter(world: SimulationWorld, characterId: string): void {
  for (const [key, owner] of world.shelterOccupancy) {
    if (owner !== characterId) continue;

    world.shelterOccupancy.delete(key);
    return;
  }
}

interface ShelterRouteCache {
  shelters: Set<number>;
  occupancy: ShelterOccupancy;
  generation: number;
  field: Array<TerrainRoute | undefined>;
}

const shelterRoutes = new WeakMap<SimulationWorld, ShelterRouteCache>();

// Next step toward the nearest unoccupied shelter spot. Missing when every
// spot is taken or rock blocks the way.
export function nearestFreeShelterTile(
  world: SimulationWorld,
  x: number,
  y: number,
): TerrainRoute | undefined {
  const { shelters, shelterOccupancy: occupancy } = world;
  let cached = shelterRoutes.get(world);

  if (
    !cached
    || cached.shelters !== shelters
    || cached.occupancy !== occupancy
    || cached.generation !== occupancy.generation
  ) {
    cached = {
      shelters,
      occupancy,
      generation: occupancy.generation,
      field: routesToward(
        world.map,
        (index) => shelters.has(index) && !occupancy.has(index),
      ),
    };
    shelterRoutes.set(world, cached);
  }

  const tileX = Math.min(world.map.width - 1, Math.max(0, Math.floor(x)));
  const tileY = Math.min(world.map.height - 1, Math.max(0, Math.floor(y)));

  return cached.field[tileY * world.map.width + tileX];
}

export function snapshotShelters(world: SimulationWorld): Array<{ x: number; y: number }> {
  return [...world.shelters]
    .map((key) => ({
      x: key % world.map.width,
      y: Math.floor(key / world.map.width),
    }))
    .sort((left, right) => left.y - right.y || left.x - right.x);
}
