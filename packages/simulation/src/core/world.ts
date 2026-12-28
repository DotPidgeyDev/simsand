import { createWorld } from 'bitecs';

import type { ExpeditionHistory, ProfessionId, BeliefRecord, EffectRecord, GatheringRecord, InventoryRecord, JoinQueueEntry, MemoryRecord, QuestRecord, RelationshipRecord, ResourceNode, SimulationLogEvent } from '@simsand/shared';

import type { WorldMap } from './map.js';
import { createWorldMap } from './map.js';
import { SHELTER_LINGER_SECONDS, ShelterOccupancy } from '../shelter/shelter.js';

// Piles by tile key. The generation changes whenever a tile gains or loses
// its pile, so a route toward the piles is rebuilt only then.
export class ResourceNodes extends Map<number, ResourceNode> {
  generation = 0;

  override set(key: number, node: ResourceNode): this {
    if (!this.has(key)) this.generation += 1;
    return super.set(key, node);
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

export interface SimulationWorld {
  ecs: ReturnType<typeof createWorld>;
  // Stable entity IDs are what leave the simulation; bitECS handles are
  // recycled after removal and must not be exposed or persisted.
  entityIds: Map<string, number>;
  map: WorldMap;
  // Used to derive a new character's profile. Population generation and
  // restoring a save both set it.
  seed: number;
  tick: number;
  elapsedSeconds: number;
  relationships: Map<string, RelationshipRecord>;
  // Derived from `relationships`. One record stays one fact; each
  // participant's list points at that same object.
  relationshipsByParticipant: Map<string, RelationshipRecord[]>;
  // What each listener last took from a speaker. Keyed by listener, then speaker.
  beliefs: Map<string, BeliefRecord>;
  log: SimulationLogEvent[];
  nextLogId: number;
  // Events the live log has dropped and the store has not confirmed.
  // They are not indexed and not part of the snapshot body.
  pendingLog: SimulationLogEvent[];
  // Derived from `log`. Built when an event is written, dropped when
  // the cap removes it. Not saved.
  logByParticipant: Map<string, SimulationLogEvent[]>;
  logByPair: Map<string, SimulationLogEvent[]>;
  memories: MemoryRecord[];
  nextMemoryId: number;
  // Derived from `memories`. The pair-and-kind map is the first-memory check.
  memoriesByParticipant: Map<string, MemoryRecord[]>;
  memoryByPairKind: Map<string, MemoryRecord>;
  // Sparse: a holder appears only once they carry something.
  inventories: Map<string, InventoryRecord>;
  // Sparse: a tile appears only while its pile has quantity left.
  nodes: ResourceNodes;
  // Tile key to the elapsed time when that pile returns at full stock.
  returning: Map<number, number>;
  // Derived from the character record. One viewer owns at most one character.
  characterByViewer: Map<string, string>;
  viewerByCharacter: Map<string, string>;
  director: DirectorState;
  // Quests under way, by character. At most one each.
  quests: Map<string, QuestRecord>;
  // Character to the elapsed time when they may set out again.
  questCooldowns: Map<string, number>;
  // Small quests each character has completed. Sparse: only above zero.
  renown: Map<string, number>;
  // Camps and piles each character has done labour at, by tile index. A
  // character appears once they have used a site.
  usedSites: Map<string, Set<number>>;
  // Timed effects still running, by character. Sparse.
  effects: Map<string, EffectRecord[]>;
  // Where each walking character is headed this tick. Derived, not saved.
  walkTargets: Map<string, { x: number; y: number }>;
  // Open gatherings by id. One pyre per corpse.
  gatherings: Map<string, GatheringRecord>;
  // Sleep-building tile keys (shelter terrain).
  shelters: Set<number>;
  // Who occupies which shelter tile. Distinct from gatherings.
  shelterOccupancy: ShelterOccupancy;
  // Hauler id to the body they are carrying. At most one body each.
  hauling: Map<string, string>;
  // Sparse: completed visits at other professions' jobs since the last change.
  otherPractice: Map<string, Partial<Record<ProfessionId, number>>>;
  // Sparse: returned expeditions, by character.
  expeditionHistory: Map<string, ExpeditionHistory>;
  // After a completed shelter rest, stay put until this elapsed time (social window).
  shelterLingerUntil: Map<string, number>;
  // Seconds to linger after waking in shelter. 0 disables. Defaults at create.
  shelterLingerSeconds: number;
  population: PopulationState;
  // FIFO of viewers waiting for a living slot under the population cap.
  joinQueue: JoinQueueEntry[];
  // Highest life index introduced for each viewer.
  viewerLifeCounts: Map<string, number>;
}

// Repopulation's memory. Saved with the world.
export interface PopulationState {
  lastArrivalAt: number | null;
}

// The world director's memory. Saved with the world.
export interface DirectorState {
  lastActAt: number | null;
  targeted: Map<string, number>;
  hungrySince: Map<string, number>;
  cursedHoldings: Map<string, number>;
}

export function createSimulationWorld(
  map: WorldMap = createWorldMap(),
  seed = 0,
): SimulationWorld {
  return {
    ecs: createWorld(),
    entityIds: new Map(),
    map,
    seed,
    tick: 0,
    elapsedSeconds: 0,
    relationships: new Map(),
    relationshipsByParticipant: new Map(),
    beliefs: new Map(),
    log: [],
    nextLogId: 1,
    pendingLog: [],
    logByParticipant: new Map(),
    logByPair: new Map(),
    memories: [],
    nextMemoryId: 1,
    memoriesByParticipant: new Map(),
    memoryByPairKind: new Map(),
    inventories: new Map(),
    nodes: new ResourceNodes(),
    returning: new Map(),
    characterByViewer: new Map(),
    viewerByCharacter: new Map(),
    director: { lastActAt: null, targeted: new Map(), hungrySince: new Map(), cursedHoldings: new Map() },
    quests: new Map(),
    questCooldowns: new Map(),
    renown: new Map(),
    usedSites: new Map(),
    effects: new Map(),
    walkTargets: new Map(),
    gatherings: new Map(),
    shelters: new Set(),
    shelterOccupancy: new ShelterOccupancy(),
    hauling: new Map(),
    otherPractice: new Map(),
    expeditionHistory: new Map(),
    shelterLingerUntil: new Map(),
    shelterLingerSeconds: SHELTER_LINGER_SECONDS,
    population: { lastArrivalAt: null },
    joinQueue: [],
    viewerLifeCounts: new Map(),
  };
}
