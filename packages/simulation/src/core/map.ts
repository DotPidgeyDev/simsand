import { TERRAIN_TYPES } from '@simsand/shared';
import type { ResourceNode, TerrainType, WorldMapData } from '@simsand/shared';

import { createRandom } from './random.js';

export const DEFAULT_MAP_WIDTH = 64;
export const DEFAULT_MAP_HEIGHT = 64;

const GRASS = TERRAIN_TYPES.indexOf('grass');
const DIRT = TERRAIN_TYPES.indexOf('dirt');
const WATER = TERRAIN_TYPES.indexOf('water');
const ROCK = TERRAIN_TYPES.indexOf('rock');
const CAMP = TERRAIN_TYPES.indexOf('camp');
const SHELTER = TERRAIN_TYPES.indexOf('shelter');
const BURIAL = TERRAIN_TYPES.indexOf('burial');

// Proportions of the map, chosen by quantile so every seed gets a similar
// amount of each terrain.
const WATER_FRACTION = 0.12;
const SHORE_FRACTION = 0.08;
const DIRT_PATCH_FRACTION = 0.06;
const ROCK_FRACTION = 0.04;
const CAMP_FRACTION = 0.015;

// One communal sleep building. Side length so width² covers the living floor.
export const SHELTER_BUILDING_SIDE = 6;
// Chebyshev gap from any camp tile so labour and sleep stay separate.
const SHELTER_CAMP_CLEARANCE = 2;
// One burial ground. Smaller than the sleep building, kept clear of camps and shelter.
export const BURIAL_SIDE = 4;
const BURIAL_CLEARANCE = 2;
// Outside the village, but close enough to carry a body there before it decays.
const BURIAL_DISTANCE = 14;

// Keeps the terrain stream independent of other uses of the world seed.
const MAP_SEED_SALT = 0x9e3779b9;
const ROCK_SEED_SALT = 0x6a09e667;
const CAMP_SEED_SALT = 0xbb67ae85;
const SHELTER_SEED_SALT = 0xa54ff53a;
const BURIAL_SEED_SALT = 0x243f6a88;
const NODE_SEED_SALT = 0x3c6ef372;

// A grass tile's pile. Small enough that most grass is empty, large enough
// that a generated map has some. An industrious character walks toward these.
const NODE_FRACTION = 0.02;
export const RESOURCE_NODE_STOCK = 3;

// Static terrain. Rock cannot be entered. Grass, dirt and water can, at the
// same cost.
export interface WorldMap {
  width: number;
  height: number;
  // Row-major indices into TERRAIN_TYPES.
  tiles: Uint8Array;
}

export function createWorldMap(
  width = DEFAULT_MAP_WIDTH,
  height = DEFAULT_MAP_HEIGHT,
  terrain: TerrainType = 'grass',
): WorldMap {
  return {
    width,
    height,
    tiles: new Uint8Array(width * height).fill(TERRAIN_TYPES.indexOf(terrain)),
  };
}

export function generateWorldMap(
  seed: number,
  width = DEFAULT_MAP_WIDTH,
  height = DEFAULT_MAP_HEIGHT,
): WorldMap {
  const random = createRandom(seed ^ MAP_SEED_SALT);
  const elevation = fractalNoise(random, width, height);
  const patches = fractalNoise(random, width, height);

  const waterLevel = quantile(elevation, WATER_FRACTION);
  const shoreLevel = quantile(elevation, WATER_FRACTION + SHORE_FRACTION);
  const patchLevel = quantile(patches, 1 - DIRT_PATCH_FRACTION);

  const map = createWorldMap(width, height);

  for (let i = 0; i < map.tiles.length; i++) {
    if (elevation[i] < waterLevel) {
      map.tiles[i] = WATER;
    } else if (elevation[i] < shoreLevel || patches[i] >= patchLevel) {
      map.tiles[i] = DIRT;
    } else {
      map.tiles[i] = GRASS;
    }
  }

  stampRocks(map, seed);
  stampCamps(map, seed);
  stampShelters(map, seed);
  stampBurials(map, seed);

  return map;
}

// Rock is a later layer on grass, from its own salt, so water and dirt stay
// put when an older save gains it. A tile someone is already standing on stays
// grass. Running it again does not move the rocks that are already there.
export function stampRocks(map: WorldMap, seed: number, occupied: ReadonlySet<number> = new Set()): void {
  const random = createRandom((seed ^ ROCK_SEED_SALT) >>> 0);
  const noise = fractalNoise(random, map.width, map.height);
  const level = quantile(noise, ROCK_FRACTION);

  for (let i = 0; i < map.tiles.length; i++) {
    if (map.tiles[i] !== GRASS || occupied.has(i) || noise[i] >= level) continue;

    map.tiles[i] = ROCK;
  }
}

// Camps are a later layer on grass, from their own salt, so water, dirt and
// rock stay put. A tile someone is already standing on stays grass.
export function stampCamps(map: WorldMap, seed: number, occupied: ReadonlySet<number> = new Set()): void {
  const random = createRandom((seed ^ CAMP_SEED_SALT) >>> 0);
  const noise = fractalNoise(random, map.width, map.height);
  const level = quantile(noise, CAMP_FRACTION);

  for (let i = 0; i < map.tiles.length; i++) {
    if (map.tiles[i] !== GRASS || occupied.has(i) || noise[i] >= level) continue;

    map.tiles[i] = CAMP;
  }
}

// One covered sleep building on grass, clear of camps. Villagers site it near
// work and water when a grass footprint allows; awkward grass-only pockets
// can still force a worse spot, and that is intentional. Own salt so older
// saves can gain it without moving water, rock or camps.
export function stampShelters(map: WorldMap, seed: number, occupied: ReadonlySet<number> = new Set()): void {
  if ([...map.tiles].some((tile) => tile === SHELTER)) return;

  const camps: Array<{ x: number; y: number }> = [];
  const waters: Array<{ x: number; y: number }> = [];

  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const tile = map.tiles[y * map.width + x];
      if (tile === CAMP) camps.push({ x, y });
      if (tile === WATER) waters.push({ x, y });
    }
  }

  const side = SHELTER_BUILDING_SIDE;
  const random = createRandom((seed ^ SHELTER_SEED_SALT) >>> 0);
  let best: { x: number; y: number; score: number } | undefined;

  for (let y = 0; y <= map.height - side; y++) {
    for (let x = 0; x <= map.width - side; x++) {
      if (!shelterFootprintFits(map, x, y, side, camps, occupied)) continue;

      const cx = x + (side - 1) / 2;
      const cy = y + (side - 1) / 2;
      // Prefer a short walk to camp and to water. Map-centre bias only if
      // neither landmark exists.
      const toCamp = nearestLandmarkDistSq(cx, cy, camps);
      const toWater = nearestLandmarkDistSq(cx, cy, waters);
      const toCentre = (cx - (map.width - 1) / 2) ** 2 + (cy - (map.height - 1) / 2) ** 2;
      const score = (toCamp ?? toCentre) + (toWater ?? toCentre) + random() * 0.01;

      if (!best || score < best.score) best = { x, y, score };
    }
  }

  if (!best) return;

  for (let y = best.y; y < best.y + side; y++) {
    for (let x = best.x; x < best.x + side; x++) {
      map.tiles[y * map.width + x] = SHELTER;
    }
  }
}

// One burial ground on grass, clear of camps and the sleep building. Own salt
// so older saves can gain it without moving earlier terrain.
export function stampBurials(map: WorldMap, seed: number, occupied: ReadonlySet<number> = new Set()): void {
  if ([...map.tiles].some((tile) => tile === BURIAL)) return;

  const camps: Array<{ x: number; y: number }> = [];
  const shelters: Array<{ x: number; y: number }> = [];

  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const tile = map.tiles[y * map.width + x];
      if (tile === CAMP) camps.push({ x, y });
      if (tile === SHELTER) shelters.push({ x, y });
    }
  }

  const side = BURIAL_SIDE;
  const random = createRandom((seed ^ BURIAL_SEED_SALT) >>> 0);
  let best: { x: number; y: number; score: number } | undefined;

  for (let y = 0; y <= map.height - side; y++) {
    for (let x = 0; x <= map.width - side; x++) {
      if (!burialFootprintFits(map, x, y, side, camps, shelters, occupied)) continue;

      const cx = x + (side - 1) / 2;
      const cy = y + (side - 1) / 2;
      const toShelter = nearestLandmarkDistSq(cx, cy, shelters);
      const toCamp = nearestLandmarkDistSq(cx, cy, camps);
      // Prefer the edge of the village, a short walk from sleep or labour.
      const landmark = toShelter ?? toCamp;
      const score = (landmark === undefined
        ? Math.hypot(cx - (map.width - 1) / 2, cy - (map.height - 1) / 2)
        : Math.abs(Math.sqrt(landmark) - BURIAL_DISTANCE) + (toCamp === undefined ? 0 : Math.sqrt(toCamp) * 0.1))
        + random() * 0.01;

      if (!best || score < best.score) best = { x, y, score };
    }
  }

  if (!best) return;

  for (let y = best.y; y < best.y + side; y++) {
    for (let x = best.x; x < best.x + side; x++) {
      map.tiles[y * map.width + x] = BURIAL;
    }
  }

  routeFields.delete(map);
  burialPresence.delete(map);
}

const burialPresence = new WeakMap<WorldMap, boolean>();

export function mapHasBurial(map: WorldMap): boolean {
  const cached = burialPresence.get(map);

  if (cached !== undefined) return cached;

  const present = map.tiles.includes(BURIAL);
  burialPresence.set(map, present);
  return present;
}

function burialFootprintFits(
  map: WorldMap,
  originX: number,
  originY: number,
  side: number,
  camps: ReadonlyArray<{ x: number; y: number }>,
  shelters: ReadonlyArray<{ x: number; y: number }>,
  occupied: ReadonlySet<number>,
): boolean {
  for (let y = originY; y < originY + side; y++) {
    for (let x = originX; x < originX + side; x++) {
      const index = y * map.width + x;

      if (map.tiles[index] !== GRASS || occupied.has(index)) return false;

      for (const landmark of [...camps, ...shelters]) {
        if (Math.max(Math.abs(landmark.x - x), Math.abs(landmark.y - y)) < BURIAL_CLEARANCE) {
          return false;
        }
      }
    }
  }

  return true;
}

function nearestLandmarkDistSq(
  x: number,
  y: number,
  landmarks: ReadonlyArray<{ x: number; y: number }>,
): number | undefined {
  if (landmarks.length === 0) return undefined;

  let best = Number.POSITIVE_INFINITY;

  for (const landmark of landmarks) {
    const dist = (landmark.x - x) ** 2 + (landmark.y - y) ** 2;
    if (dist < best) best = dist;
  }

  return best;
}

function shelterFootprintFits(
  map: WorldMap,
  originX: number,
  originY: number,
  side: number,
  camps: ReadonlyArray<{ x: number; y: number }>,
  occupied: ReadonlySet<number>,
): boolean {
  for (let y = originY; y < originY + side; y++) {
    for (let x = originX; x < originX + side; x++) {
      const index = y * map.width + x;

      if (map.tiles[index] !== GRASS || occupied.has(index)) return false;

      for (const camp of camps) {
        if (Math.max(Math.abs(camp.x - x), Math.abs(camp.y - y)) < SHELTER_CAMP_CLEARANCE) {
          return false;
        }
      }
    }
  }

  return true;
}

// Nodes are not terrain. They sit on grass, from their own salt, so camps,
// rock, water and dirt stay put. An empty pile is not stored.
export function generateResourceNodes(map: WorldMap, seed: number): ResourceNode[] {
  const random = createRandom((seed ^ NODE_SEED_SALT) >>> 0);
  const noise = fractalNoise(random, map.width, map.height);
  const level = quantile(noise, NODE_FRACTION);
  const nodes: ResourceNode[] = [];

  for (let i = 0; i < map.tiles.length; i++) {
    if (map.tiles[i] !== GRASS || noise[i] >= level) continue;

    nodes.push({
      x: i % map.width,
      y: Math.floor(i / map.width),
      item: 'material',
      quantity: RESOURCE_NODE_STOCK,
    });
  }

  return nodes;
}

// The next tile toward the nearest tile of that kind, and how many steps that
// walk takes. Distance 0 means this cell already is that kind of terrain.
// Missing means rock, or no way through.
export interface TerrainRoute {
  x: number;
  y: number;
  distance: number;
}

interface RouteField {
  water: Array<TerrainRoute | undefined>;
  land: Array<TerrainRoute | undefined>;
  camp: Array<TerrainRoute | undefined>;
  burial: Array<TerrainRoute | undefined>;
}

const routeFields = new WeakMap<WorldMap, RouteField>();

const NEIGHBORS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
] as const;

// One route for every passable tile, shared by every villager. Spread from
// the goal tiles through grass, dirt and water. Rock is left out. The stored
// tile is the next step, not the goal. Equal-length walks keep the earliest
// goal in row-major order. Terrain goals are cached with the map. A pile
// route is rebuilt when the set of piles changes.
export function routesToward(map: WorldMap, isGoal: (index: number) => boolean): Array<TerrainRoute | undefined> {
  const count = map.width * map.height;
  const routes: Array<TerrainRoute | undefined> = new Array(count);
  const distance = new Int32Array(count).fill(-1);
  const queue: number[] = [];

  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const index = y * map.width + x;

      if (!isGoal(index)) continue;

      distance[index] = 0;
      routes[index] = { x, y, distance: 0 };
      queue.push(index);
    }
  }

  let head = 0;

  while (head < queue.length) {
    const index = queue[head++];
    const x = index % map.width;
    const y = Math.floor(index / map.width);

    for (const [dx, dy] of NEIGHBORS) {
      const nextX = x + dx;
      const nextY = y + dy;

      if (nextX < 0 || nextY < 0 || nextX >= map.width || nextY >= map.height) continue;

      const next = nextY * map.width + nextX;

      if (distance[next] !== -1 || map.tiles[next] === ROCK) continue;

      distance[next] = distance[index] + 1;
      routes[next] = { x, y, distance: distance[next] };
      queue.push(next);
    }
  }

  return routes;
}

function routeField(map: WorldMap): RouteField {
  const cached = routeFields.get(map);

  if (cached) return cached;

  const field: RouteField = {
    water: routesToward(map, (index) => map.tiles[index] === WATER),
    land: routesToward(map, (index) => map.tiles[index] !== WATER && map.tiles[index] !== ROCK),
    camp: routesToward(map, (index) => map.tiles[index] === CAMP),
    burial: routesToward(map, (index) => map.tiles[index] === BURIAL),
  };

  routeFields.set(map, field);

  return field;
}

function tileIndex(map: WorldMap, x: number, y: number): number {
  const tileX = Math.min(map.width - 1, Math.max(0, Math.floor(x)));
  const tileY = Math.min(map.height - 1, Math.max(0, Math.floor(y)));

  return tileY * map.width + tileX;
}

// Scratch for single-goal searches. A tile counts as visited when its stamp
// matches the current search, so nothing is cleared or allocated per walk.
let searchStamp = new Uint32Array(0);
let searchQueue = new Int32Array(0);
let searchDistance = new Int32Array(0);
let searchId = 0;

// Steps already found, by start and goal tile. The map is static, so a step
// stays valid. A walker and their goal each change tile about once a second,
// so most ticks repeat the last search. Cleared when full.
const STEP_MEMO_LIMIT = 8192;
const stepMemos = new WeakMap<WorldMap, Map<number, TerrainRoute | undefined>>();

// The next step from this point toward the tile containing the goal point,
// for a goal that moves, such as a person. Spreads from the goal the way
// `routesToward` does and stops on reaching the walker, so the step is the
// one a full field would give. Missing when rock, or no way through,
// separates them.
export function routeToTile(
  map: WorldMap,
  x: number,
  y: number,
  goalX: number,
  goalY: number,
): TerrainRoute | undefined {
  const start = tileIndex(map, x, y);
  const goal = tileIndex(map, goalX, goalY);

  if (start === goal) return { x: goal % map.width, y: Math.floor(goal / map.width), distance: 0 };

  const count = map.width * map.height;
  const key = start * count + goal;
  let memo = stepMemos.get(map);

  if (!memo) {
    memo = new Map();
    stepMemos.set(map, memo);
  }

  if (memo.has(key)) return memo.get(key);
  if (memo.size >= STEP_MEMO_LIMIT) memo.clear();

  const step = searchStep(map, start, goal);
  memo.set(key, step);

  return step;
}

function searchStep(map: WorldMap, start: number, goal: number): TerrainRoute | undefined {
  if (map.tiles[start] === ROCK) return undefined;

  const count = map.width * map.height;

  if (searchStamp.length < count) {
    searchStamp = new Uint32Array(count);
    searchQueue = new Int32Array(count);
    searchDistance = new Int32Array(count);
    searchId = 0;
  }

  searchId = (searchId + 1) >>> 0;

  if (searchId === 0) {
    searchStamp.fill(0);
    searchId = 1;
  }

  searchStamp[goal] = searchId;
  searchDistance[goal] = 0;
  searchQueue[0] = goal;
  let head = 0;
  let tail = 1;

  while (head < tail) {
    const index = searchQueue[head++];
    const tileX = index % map.width;
    const tileY = Math.floor(index / map.width);

    for (const [dx, dy] of NEIGHBORS) {
      const nextX = tileX + dx;
      const nextY = tileY + dy;

      if (nextX < 0 || nextY < 0 || nextX >= map.width || nextY >= map.height) continue;

      const next = nextY * map.width + nextX;

      if (searchStamp[next] === searchId || map.tiles[next] === ROCK) continue;
      if (next === start) return { x: tileX, y: tileY, distance: searchDistance[index] + 1 };

      searchStamp[next] = searchId;
      searchDistance[next] = searchDistance[index] + 1;
      searchQueue[tail++] = next;
    }
  }

  return undefined;
}

// The next step for the tile containing this point. An all-grass map has no
// water route. Rock has neither.
export function nearestTerrainTile(
  map: WorldMap,
  x: number,
  y: number,
  kind: 'water' | 'land' | 'camp' | 'burial',
): TerrainRoute | undefined {
  const tileX = Math.min(map.width - 1, Math.max(0, Math.floor(x)));
  const tileY = Math.min(map.height - 1, Math.max(0, Math.floor(y)));
  const field = routeField(map);

  return field[kind][tileY * map.width + tileX];
}

export function getTile(
  map: WorldMap,
  x: number,
  y: number,
): TerrainType | undefined {
  if (!Number.isInteger(x) || !Number.isInteger(y)) {
    return undefined;
  }

  if (x < 0 || y < 0 || x >= map.width || y >= map.height) {
    return undefined;
  }

  return TERRAIN_TYPES[map.tiles[y * map.width + x]];
}

export function toWorldMapData(map: WorldMap): WorldMapData {
  return {
    width: map.width,
    height: map.height,
    tiles: Array.from(map.tiles),
  };
}

export function fromWorldMapData(data: WorldMapData): WorldMap {
  const { width, height, tiles } = data;

  if (!Number.isInteger(width) || width <= 0 || !Number.isInteger(height) || height <= 0) {
    throw new Error(`Invalid map dimensions ${width} × ${height}`);
  }

  if (!Array.isArray(tiles) || tiles.length !== width * height) {
    throw new Error(`Map has ${tiles?.length} tiles; expected ${width * height}`);
  }

  if (!tiles.every((tile) => Number.isInteger(tile) && tile >= 0 && tile < TERRAIN_TYPES.length)) {
    throw new Error('Map contains an unknown terrain type');
  }

  return { width, height, tiles: Uint8Array.from(tiles) };
}

// Sum of smoothed value-noise layers at decreasing scales, roughly in [0, 1).
function fractalNoise(random: () => number, width: number, height: number): Float32Array {
  const result = new Float32Array(width * height);

  for (const [cellSize, weight] of [[16, 0.6], [8, 0.3], [4, 0.1]] as const) {
    const layer = valueNoise(random, width, height, cellSize);

    for (let i = 0; i < result.length; i++) {
      result[i] += layer[i] * weight;
    }
  }

  return result;
}

function valueNoise(
  random: () => number,
  width: number,
  height: number,
  cellSize: number,
): Float32Array {
  const latticeWidth = Math.ceil(width / cellSize) + 1;
  const latticeHeight = Math.ceil(height / cellSize) + 1;
  const lattice = Float32Array.from({ length: latticeWidth * latticeHeight }, random);
  const result = new Float32Array(width * height);

  for (let y = 0; y < height; y++) {
    const cellY = Math.floor(y / cellSize);
    const ty = smoothstep((y % cellSize) / cellSize);

    for (let x = 0; x < width; x++) {
      const cellX = Math.floor(x / cellSize);
      const tx = smoothstep((x % cellSize) / cellSize);

      const corner = (dx: number, dy: number) => lattice[(cellY + dy) * latticeWidth + cellX + dx];
      const top = lerp(corner(0, 0), corner(1, 0), tx);
      const bottom = lerp(corner(0, 1), corner(1, 1), tx);

      result[y * width + x] = lerp(top, bottom, ty);
    }
  }

  return result;
}

function quantile(values: Float32Array, fraction: number): number {
  const sorted = Float32Array.from(values).sort();
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * fraction))];
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
