export { createSimulationWorld } from './core/world.js';
export type { SimulationWorld } from './core/world.js';

export { Identity } from './components/identity.js';
export { Position } from './components/position.js';
export { Velocity } from './components/velocity.js';
export { Appearance } from './components/appearance.js';
export { Profession } from './components/profession.js';

export type { CharacterDefinition } from './entities/create-character.js';

export { assertPractice, createCharacter } from './entities/create-character.js';
export { removeCharacter } from './entities/remove-character.js';

export { executeCommand } from './commands/execute-command.js';
export { createPopulation } from './entities/create-population.js';

export { updateMovement } from './systems/movement.js';
export { updateActions, actionUtilities, actionAvailability, actionBias, biasedUtilities, chooseAction, assertActionId, emptyCooldowns, readActionOutcome } from './systems/actions.js';
export { updateLifecycle, lifespanSeconds } from './systems/lifecycle.js';
export { applyTuning, tuning, tuningDefaults } from './tuning.js';
export { directorDefaults, readDirectorSettings } from './director/settings.js';
export type { DirectorSettings } from './director/settings.js';
export { configureDirector, directorConfigOf } from './director/configure.js';
export { livingCount, populationDefaults, readPopulationSettings, updatePopulation } from './population/population.js';
export type { PopulationSettings } from './population/population.js';
export {
  baseDisplayName,
  enqueueViewer,
  isQueued,
  leaveQueue,
  sequentialDisplayName,
  takeNextQueued,
  toRoman,
} from './population/join-queue.js';
export { updateNeeds, derivedStats, fatigueGainPerSecond } from './systems/needs.js';

export { createSimulationClock, advanceClock } from './core/clock.js';
export type { SimulationClock } from './core/clock.js';

export {
  createSimulationRunner,
  tickSimulation,
} from './core/runner.js';

export type { SimulationRunner } from './core/runner.js';

export {
  createSimulationLoop,
  startSimulationLoop,
  stopSimulationLoop,
  getSimulationLoopTiming,
} from './core/loop.js';

export type {
  SimulationLoop,
  SimulationLoopOptions,
  SimulationLoopTiming,
} from './core/loop.js';

export { inspectCharacter, inspectCharacterHistory, inspectCharacterChronicle } from './inspection/inspect-character.js';
export { inspectLog } from './inspection/inspect-log.js';
export { inspectWorld, inspectLogAfter } from './inspection/inspect-world.js';
export { chronicleEntryFromEvent, chronicleFromEvents, chronicleSince } from './storytelling/chronicle.js';
export { acknowledgePendingLog } from './history/records.js';

export {
  assertCharacterProfile,
  assertProfessionId,
  assertSpriteId,
  generateCharacterProfile,
  professionFor,
  readCharacterProfile,
  spriteIdFor,
  startingAgeSeconds,
} from './characters/profile.js';

export {
  capturePersistedWorld,
  restorePersistedWorld,
  upgradePersistedWorld,
} from './core/persistence.js';

export type { PersistedWorldV1, PersistedWorldV2, UpgradeableWorld } from './core/persistence.js';

export { createWorldSnapshot } from './systems/snapshot.js';
export { createWorldDelta } from './systems/delta.js';

export { placeGeneratedNodes } from './economy/nodes.js';
export { placeGeneratedShelters, generateShelterSites, SHELTER_CAPACITY } from './shelter/shelter.js';
export { placeGeneratedBurials } from './burial/burial.js';

export {
  DEFAULT_MAP_WIDTH,
  DEFAULT_MAP_HEIGHT,
  SHELTER_BUILDING_SIDE,
  createWorldMap,
  generateWorldMap,
  generateResourceNodes,
  getTile,
  stampShelters,
  stampBurials,
  BURIAL_SIDE,
  toWorldMapData,
  fromWorldMapData,
} from './core/map.js';
export type { WorldMap } from './core/map.js';