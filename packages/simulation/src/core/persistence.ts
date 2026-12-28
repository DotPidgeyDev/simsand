import { query } from 'bitecs';

import { ACTION_IDS, EXPEDITION_HISTORY_LIMIT, PERSISTED_WORLD_VERSION, copyExpeditionPlan, expeditionForTale, isExpeditionId } from '@simsand/shared';
import type { ActionId, CharacterProfile, ExpeditionHistory, ExpeditionId, InventoryRecord, MemoryRecord, PersistedEntity, PersistedWorld, QuestRecord, RelationshipRecord, ResourceNode, SimulationLogEvent } from '@simsand/shared';

import { generateCharacterProfile, professionFor, readCharacterProfile, spriteIdFor, startingAgeSeconds } from '../characters/profile.js';
import { Action } from '../components/action.js';
import { emptyCooldowns, readActionOutcome, readCooldowns } from '../systems/actions.js';
import { Condition } from '../components/condition.js';
import { FATIGUE_REST_AT, HUNGER_EAT_AT, THIRST_DRINK_AT } from '../systems/needs.js';
import type { SimulationClock } from './clock.js';
import { createSimulationClock } from './clock.js';
import { fromWorldMapData, generateResourceNodes, generateWorldMap, stampBurials, stampCamps, stampRocks, stampShelters, toWorldMapData } from './map.js';
import type { SimulationWorld } from './world.js';
import { createSimulationWorld, ResourceNodes } from './world.js';

import { Lifecycle } from '../components/lifecycle.js';
import { Identity } from '../components/identity.js';
import { Position } from '../components/position.js';
import { Velocity } from '../components/velocity.js';
import { Appearance } from '../components/appearance.js';
import { Profession } from '../components/profession.js';
import { createCharacter } from '../entities/create-character.js';
import { nodeKey } from '../economy/nodes.js';
import { otherPracticeRecords } from '../economy/skill.js';
import { rebuildHistoryIndexes } from '../history/records.js';
import { followAllHaulers, placeGeneratedBurials } from '../burial/burial.js';
import { placeGeneratedShelters, ShelterOccupancy, shelterKey } from '../shelter/shelter.js';
import { pairKey } from '../social/relationships.js';

// Version 1 predates the tile map. Version 2 predates the character profile.
// Version 3 predates the resting flag. Version 4 stores a numeric sprite.
// Version 5 predates the eating and drinking flags. Version 6 predates age.
// Version 7 predates the chosen action. Version 8 predates action cooldowns.
// Version 9 predates the outcome of the previous action.
// Version 10 predates rock. Version 11 predates camps and work.
// Version 12 predates greet, relationships and the character log.
// Version 13 predates memories.
// Version 14 predates comfort.
// Version 15 predates keep, confide and bluff.
// Version 16 predates inventories.
// Version 17 predates give.
// Version 18 predates resource nodes and gather.
// Version 19 predates craft.
// Version 20 predates dine.
// Version 21 predates buy.
// Version 22 predates a depleted pile's return.
// Version 23 predates viewer ownership. Version 24 predates the world director.
// Version 25 predates professions. Version 26 predates bring, practice and quests.
// Version 27 predates repopulation. Version 35 predates quest renown and the
// sites each character has used. Version 36 predates timed effects.
// Version 37 predates pair valence and trust. Version 38 predates listener beliefs.
type PersistedEntityV2 = Omit<
  PersistedEntity,
  keyof CharacterProfile | 'resting' | 'eating' | 'drinking' | 'ageSeconds' | 'action' | 'actionSeconds' | 'cooldowns' | 'outcome'
>;

type PersistedEntityV26 = Omit<PersistedEntity, 'practice' | 'cooldowns'> & {
  cooldowns: Omit<PersistedEntity['cooldowns'], 'bring'>;
};

export type PersistedWorldV43 = Omit<PersistedWorld, 'version' | 'expeditionHistory'> & {
  version: 43;
  expeditionHistory: Array<Omit<ExpeditionHistory, 'completed'> & { completed?: ExpeditionId[] }>;
};

export type PersistedWorldV42 = Omit<PersistedWorldV43, 'version' | 'expeditionHistory'> & {
  version: 42;
};

export type PersistedWorldV41 = Omit<PersistedWorldV42, 'version' | 'otherPractice'> & {
  version: 41;
};

export type PersistedWorldV40 = Omit<PersistedWorldV41, 'version' | 'entities' | 'hauling'> & {
  version: 40;
  entities: Array<Omit<PersistedEntity, 'cooldowns'> & {
    cooldowns: Omit<PersistedEntity['cooldowns'], 'haul' | 'bury'>;
  }>;
};

export type PersistedWorldV39 = Omit<PersistedWorldV40, 'version' | 'entities'> & {
  version: 39;
  entities: Array<Omit<PersistedWorldV40['entities'][number], 'cooldowns'> & {
    cooldowns: Omit<PersistedWorldV40['entities'][number]['cooldowns'], 'loot'>;
  }>;
};

export type PersistedWorldV38 = Omit<PersistedWorldV39, 'version' | 'beliefs'> & {
  version: 38;
};

export type PersistedWorldV37 = Omit<PersistedWorldV38, 'version'> & {
  version: 37;
  relationships: Array<Omit<RelationshipRecord, 'valence' | 'trust'>>;
};

export type PersistedWorldV36 = Omit<PersistedWorldV37, 'version' | 'effects'> & {
  version: 36;
};

export type PersistedWorldV35 = Omit<PersistedWorldV36, 'version' | 'renown' | 'usedSites'> & {
  version: 35;
};

export type PersistedWorldV34 = Omit<PersistedWorldV35, 'version'> & {
  version: 34;
};

export type PersistedWorldV33 = Omit<PersistedWorldV34, 'version' | 'shelterOccupancy'> & {
  version: 33;
};

export type PersistedWorldV32 = Omit<PersistedWorldV33, 'version'> & {
  version: 32;
};

export type PersistedWorldV31 = Omit<PersistedWorldV32, 'version'> & {
  version: 31;
};

export type PersistedWorldV30 = Omit<PersistedWorldV31, 'version'> & {
  version: 30;
};

export type PersistedWorldV29 = Omit<PersistedWorldV30, 'version' | 'joinQueue' | 'viewerLifeCounts'> & {
  version: 29;
};

export type PersistedWorldV28 = Omit<PersistedWorldV29, 'version' | 'entities'> & {
  version: 28;
  entities: Array<Omit<PersistedEntity, 'diedAt'>>;
};

export type PersistedWorldV27 = Omit<PersistedWorldV28, 'version' | 'population'> & {
  version: 27;
};

export type PersistedWorldV26 = Omit<PersistedWorldV27, 'version' | 'entities' | 'quests' | 'questCooldowns'> & {
  version: 26;
  entities: PersistedEntityV26[];
};

export type PersistedWorldV25 = Omit<PersistedWorldV26, 'version' | 'entities'> & {
  version: 25;
  entities: Array<Omit<PersistedEntityV26, 'profession'>>;
};

export type PersistedWorldV24 = Omit<PersistedWorldV25, 'version' | 'director'> & {
  version: 24;
};

export type PersistedWorldV23 = Omit<PersistedWorldV24, 'version' | 'entities'> & {
  version: 23;
  entities: Array<Omit<PersistedEntity, 'viewerId' | 'profession'>>;
};

export type PersistedWorldV22 = Omit<PersistedWorldV23, 'version' | 'returning'> & {
  version: 22;
};

export type PersistedWorldV21 = Omit<PersistedWorldV22, 'version' | 'entities'> & {
  version: 21;
  entities: Array<Omit<PersistedEntity, 'cooldowns'> & {
    cooldowns: Omit<PersistedEntity['cooldowns'], 'buy'>;
  }>;
};

export type PersistedWorldV20 = Omit<PersistedWorldV21, 'version' | 'entities'> & {
  version: 20;
  entities: Array<Omit<PersistedEntity, 'cooldowns'> & {
    cooldowns: Omit<PersistedWorldV21['entities'][number]['cooldowns'], 'dine'>;
  }>;
};

export type PersistedWorldV19 = Omit<PersistedWorldV20, 'version' | 'entities'> & {
  version: 19;
  entities: Array<Omit<PersistedEntity, 'cooldowns'> & {
    cooldowns: Omit<PersistedWorldV20['entities'][number]['cooldowns'], 'craft'>;
  }>;
};

export type PersistedWorldV18 = Omit<PersistedWorldV19, 'version' | 'nodes' | 'entities'> & {
  version: 18;
  entities: Array<Omit<PersistedEntity, 'cooldowns'> & {
    cooldowns: Omit<PersistedWorldV19['entities'][number]['cooldowns'], 'gather'>;
  }>;
};

export type PersistedWorldV17 = Omit<PersistedWorldV18, 'version' | 'entities'> & {
  version: 17;
  entities: Array<Omit<PersistedEntity, 'cooldowns'> & {
    cooldowns: Omit<PersistedWorldV18['entities'][number]['cooldowns'], 'give'>;
  }>;
};

export type PersistedWorldV16 = Omit<PersistedWorldV17, 'version' | 'inventories'> & {
  version: 16;
};

export type PersistedWorldV15 = Omit<PersistedWorldV16, 'version' | 'entities'> & {
  version: 15;
  entities: Array<Omit<PersistedEntity, 'cooldowns'> & {
    cooldowns: Omit<PersistedEntity['cooldowns'], 'keep' | 'confide' | 'bluff'>;
  }>;
};

export type PersistedWorldV14 = Omit<PersistedWorldV15, 'version' | 'entities'> & {
  version: 14;
  entities: Array<Omit<PersistedEntity, 'cooldowns'> & {
    cooldowns: Omit<PersistedWorldV15['entities'][number]['cooldowns'], 'comfort'>;
  }>;
};

export type PersistedWorldV13 = Omit<PersistedWorldV14, 'version' | 'memories'> & {
  version: 13;
};

export type PersistedWorldV12 = Omit<PersistedWorldV13, 'version' | 'entities' | 'relationships' | 'log'> & {
  version: 12;
  entities: Array<Omit<PersistedEntity, 'actionTarget'>>;
};

export type PersistedWorldV11 = Omit<PersistedWorldV12, 'version' | 'entities'> & {
  version: 11;
  entities: Array<Omit<PersistedWorldV12['entities'][number], 'working'>>;
};

export type PersistedWorldV10 = Omit<PersistedWorldV11, 'version'> & { version: 10 };

export type PersistedWorldV9 = Omit<PersistedWorldV10, 'version' | 'entities'> & {
  version: 9;
  entities: Array<Omit<PersistedEntity, 'outcome'>>;
};

export type PersistedWorldV8 = Omit<PersistedWorldV9, 'version' | 'entities'> & {
  version: 8;
  entities: Array<Omit<PersistedWorldV9['entities'][number], 'cooldowns'>>;
};

export type PersistedWorldV7 = Omit<PersistedWorldV8, 'version' | 'entities'> & {
  version: 7;
  entities: Array<Omit<PersistedWorldV8['entities'][number], 'action' | 'actionSeconds'>>;
};

export type PersistedWorldV6 = Omit<PersistedWorldV7, 'version' | 'entities'> & {
  version: 6;
  entities: Array<Omit<PersistedWorldV7['entities'][number], 'ageSeconds'>>;
};

export type PersistedWorldV5 = Omit<PersistedWorldV6, 'version' | 'entities'> & {
  version: 5;
  entities: Array<Omit<PersistedWorldV6['entities'][number], 'eating' | 'drinking'>>;
};

export type PersistedWorldV4 = Omit<PersistedWorldV5, 'version' | 'entities'> & {
  version: 4;
  entities: Array<Omit<PersistedWorldV5['entities'][number], 'sprite'> & { sprite: number }>;
};

export type PersistedWorldV3 = Omit<PersistedWorldV4, 'version' | 'entities'> & {
  version: 3;
  entities: Array<Omit<PersistedWorldV4['entities'][number], 'resting'>>;
};

export type PersistedWorldV2 = Omit<PersistedWorldV16, 'version' | 'entities'> & {
  version: 2;
  entities: PersistedEntityV2[];
};

export type PersistedWorldV1 = Omit<PersistedWorldV2, 'version' | 'map'> & { version: 1 };

export type UpgradeableWorld =
  | PersistedWorldV1
  | PersistedWorldV2
  | PersistedWorldV3
  | PersistedWorldV4
  | PersistedWorldV5
  | PersistedWorldV6
  | PersistedWorldV7
  | PersistedWorldV8
  | PersistedWorldV9
  | PersistedWorldV10
  | PersistedWorldV11
  | PersistedWorldV12
  | PersistedWorldV13
  | PersistedWorldV14
  | PersistedWorldV15
  | PersistedWorldV16
  | PersistedWorldV17
  | PersistedWorldV18
  | PersistedWorldV19
  | PersistedWorldV20
  | PersistedWorldV21
  | PersistedWorldV22
  | PersistedWorldV23
  | PersistedWorldV24
  | PersistedWorldV25
  | PersistedWorldV26
  | PersistedWorldV27
  | PersistedWorldV28
  | PersistedWorldV29
  | PersistedWorldV30
  | PersistedWorldV31
  | PersistedWorldV32
  | PersistedWorldV33
  | PersistedWorldV34
  | PersistedWorldV35
  | PersistedWorldV36
  | PersistedWorldV37
  | PersistedWorldV38
  | PersistedWorldV39
  | PersistedWorldV40
  | PersistedWorldV41
  | PersistedWorldV42
  | PersistedWorldV43
  | PersistedWorld;

// Must be called between ticks so the captured state is one coherent point.
export function capturePersistedWorld(
  world: SimulationWorld,
  clock: SimulationClock,
  seed: number,
): PersistedWorld {
  const entities: PersistedEntity[] = [];

  for (const eid of query(world.ecs, [Identity, Position, Velocity, Appearance])) {
    entities.push({
      id: Identity.id[eid],
      x: Position.x[eid],
      y: Position.y[eid],
      velocityX: Velocity.x[eid],
      velocityY: Velocity.y[eid],
      ...readCharacterProfile(eid),
      color: Appearance.color[eid],
      sprite: Appearance.sprite[eid],
      profession: Profession.id[eid],
      practice: Profession.practice[eid],
      resting: Condition.resting[eid] === 1,
      eating: Condition.eating[eid] === 1,
      drinking: Condition.drinking[eid] === 1,
      working: Condition.working[eid] === 1,
      ageSeconds: Lifecycle.ageSeconds[eid],
      diedAt: Lifecycle.diedAt[eid] < 0 ? null : Lifecycle.diedAt[eid],
      action: ACTION_IDS[Action.kind[eid]] ?? 'move',
      actionSeconds: Action.elapsed[eid],
      cooldowns: readCooldowns(eid),
      outcome: readActionOutcome(eid),
      actionTarget: Action.target[eid] ?? '',
      viewerId: world.viewerByCharacter.get(Identity.id[eid]) ?? null,
    });
  }

  return {
    version: PERSISTED_WORLD_VERSION,
    seed,
    tick: clock.tick,
    elapsedSeconds: clock.elapsedSeconds,
    fixedDeltaSeconds: clock.fixedDeltaSeconds,
    map: toWorldMapData(world.map),
    entities,
    relationships: [...world.relationships.values()],
    beliefs: [...world.beliefs.values()].map((belief) => ({ ...belief, needs: { ...belief.needs } })),
    log: [...world.log],
    memories: [...world.memories],
    inventories: [...world.inventories.values()].map((record) => ({
      holderId: record.holderId,
      stacks: record.stacks.map((stack) => ({ ...stack })),
    })),
    nodes: [...world.nodes.values()].map((node) => ({ ...node })),
    returning: [...world.returning.entries()].map(([key, renewsAt]) => ({
      x: key % world.map.width,
      y: Math.floor(key / world.map.width),
      renewsAt,
    })),
    director: {
      lastActAt: world.director.lastActAt,
      targeted: [...world.director.targeted].map(([characterId, at]) => ({ characterId, at })),
      hungrySince: [...world.director.hungrySince].map(([characterId, since]) => ({ characterId, since })),
      cursedHoldings: [...world.director.cursedHoldings].map(([characterId, total]) => ({ characterId, total })),
    },
    quests: [...world.quests.values()].map(copyQuest),
    questCooldowns: [...world.questCooldowns].map(([characterId, until]) => ({ characterId, until })),
    renown: [...world.renown]
      .map(([characterId, renown]) => ({ characterId, renown }))
      .sort((left, right) => left.characterId.localeCompare(right.characterId)),
    usedSites: [...world.usedSites]
      .map(([characterId, tiles]) => ({ characterId, tiles: [...tiles].sort((left, right) => left - right) }))
      .sort((left, right) => left.characterId.localeCompare(right.characterId)),
    effects: [...world.effects.values()].flat().map((effect) => ({ ...effect }))
      .sort((left, right) => left.characterId.localeCompare(right.characterId) || left.kind.localeCompare(right.kind)),
    gatherings: [...world.gatherings.values()].map((gathering) => ({ ...gathering })),
    otherPractice: otherPracticeRecords(world),
    expeditionHistory: [...world.expeditionHistory.values()]
      .map(copyExpeditionHistory)
      .sort((left, right) => left.characterId.localeCompare(right.characterId)),
    hauling: [...world.hauling.entries()]
      .map(([haulerId, corpseId]) => ({ haulerId, corpseId }))
      .sort((left, right) => left.haulerId.localeCompare(right.haulerId)),
    shelterOccupancy: [...world.shelterOccupancy.entries()]
      .map(([key, characterId]) => ({
        x: key % world.map.width,
        y: Math.floor(key / world.map.width),
        characterId,
      }))
      .sort((left, right) => left.y - right.y || left.x - right.x || left.characterId.localeCompare(right.characterId)),
    population: { lastArrivalAt: world.population.lastArrivalAt },
    joinQueue: world.joinQueue.map((entry) => ({ ...entry })),
    viewerLifeCounts: [...world.viewerLifeCounts.entries()].map(([viewerId, lifeIndex]) => ({
      viewerId,
      lifeIndex,
    })),
  };
}

function actionFromFlags(entity: {
  eating: boolean;
  drinking: boolean;
  resting: boolean;
  needs: { hunger: number; thirst: number; fatigue: number };
}): ActionId {
  const ranked: Array<[ActionId, number]> = [];

  if (entity.eating) ranked.push(['eat', entity.needs.hunger]);
  if (entity.drinking) ranked.push(['drink', entity.needs.thirst]);
  if (entity.resting) ranked.push(['rest', entity.needs.fatigue]);
  if (ranked.length === 0) return 'move';

  ranked.sort((left, right) => right[1] - left[1]);
  return ranked[0][0];
}

// Older saves are filled in from their seed: version 1 gets its map, and
// version 2 gets each character's profile. The next save stores both.
export function upgradePersistedWorld(persisted: UpgradeableWorld): PersistedWorld {
  if (persisted.version === 1) {
    const withMap: PersistedWorldV2 = {
      ...persisted,
      version: 2,
      map: toWorldMapData(generateWorldMap(persisted.seed)),
    };

    return upgradePersistedWorld(withMap);
  }

  if (persisted.version === 2) {
    const withProfile = {
      ...persisted,
      version: 3 as const,
      entities: persisted.entities.map((entity) => ({
        ...entity,
        ...generateCharacterProfile(persisted.seed, entity.id),
      })),
    } as unknown as PersistedWorldV3;

    return upgradePersistedWorld(withProfile);
  }

  if (persisted.version === 3) {
    const withRest = {
      ...persisted,
      version: 4 as const,
      entities: persisted.entities.map((entity) => ({
        ...entity,
        resting: entity.needs.fatigue >= FATIGUE_REST_AT,
      })),
    } as PersistedWorldV4;

    return upgradePersistedWorld(withRest);
  }

  if (persisted.version === 4) {
    const withSprite = {
      ...persisted,
      version: 5 as const,
      entities: persisted.entities.map((entity) => ({
        ...entity,
        sprite: spriteIdFor(persisted.seed, entity.id),
      })),
    } as unknown as PersistedWorldV5;

    return upgradePersistedWorld(withSprite);
  }

  if (persisted.version === 5) {
    const withSustenance = {
      ...persisted,
      version: 6 as const,
      entities: persisted.entities.map((entity) => ({
        ...entity,
        eating: entity.needs.hunger >= HUNGER_EAT_AT,
        drinking: entity.needs.thirst >= THIRST_DRINK_AT,
      })),
    } as unknown as PersistedWorldV6;

    return upgradePersistedWorld(withSustenance);
  }

  if (persisted.version === 6) {
    const withAge = {
      ...persisted,
      version: 7 as const,
      entities: persisted.entities.map((entity) => ({
        ...entity,
        ageSeconds: startingAgeSeconds(persisted.seed, entity.id, entity.attributes.constitution),
      })),
    } as unknown as PersistedWorldV7;

    return upgradePersistedWorld(withAge);
  }

  if (persisted.version === 7) {
    const withAction = {
      ...persisted,
      version: 8 as const,
      entities: persisted.entities.map((entity) => ({
        ...entity,
        action: actionFromFlags(entity),
        actionSeconds: 0,
      })),
    } as unknown as PersistedWorldV8;

    return upgradePersistedWorld(withAction);
  }

  if (persisted.version === 8) {
    const withCooldowns = {
      ...persisted,
      version: 9 as const,
      entities: persisted.entities.map((entity) => ({
        ...entity,
        cooldowns: emptyCooldowns(),
      })),
    } as unknown as PersistedWorldV9;

    return upgradePersistedWorld(withCooldowns);
  }

  if (persisted.version === 9) {
    return upgradePersistedWorld({
      ...persisted,
      version: 10,
      entities: persisted.entities.map((entity) => ({
        ...entity,
        outcome: null,
      })),
    });
  }

  if (persisted.version === 10) {
    const map = fromWorldMapData(persisted.map);
    const occupied = new Set<number>();

    for (const entity of persisted.entities) {
      const tileX = Math.min(map.width - 1, Math.max(0, Math.floor(entity.x)));
      const tileY = Math.min(map.height - 1, Math.max(0, Math.floor(entity.y)));

      occupied.add(tileY * map.width + tileX);
    }

    stampRocks(map, persisted.seed, occupied);

    return upgradePersistedWorld({
      ...persisted,
      version: 11,
      map: toWorldMapData(map),
    });
  }

  if (persisted.version === 11) {
    const map = fromWorldMapData(persisted.map);
    const occupied = new Set<number>();

    for (const entity of persisted.entities) {
      const tileX = Math.min(map.width - 1, Math.max(0, Math.floor(entity.x)));
      const tileY = Math.min(map.height - 1, Math.max(0, Math.floor(entity.y)));

      occupied.add(tileY * map.width + tileX);
    }

    stampCamps(map, persisted.seed, occupied);

    return upgradePersistedWorld({
      ...persisted,
      version: 12,
      map: toWorldMapData(map),
      entities: persisted.entities.map((entity) => ({
        ...entity,
        cooldowns: { ...entity.cooldowns, work: 0 },
        working: false,
      })),
    });
  }

  if (persisted.version === 12) {
    return upgradePersistedWorld({
      ...persisted,
      version: 13,
      relationships: [],
      log: [],
      entities: persisted.entities.map((entity) => ({
        ...entity,
        cooldowns: { ...entity.cooldowns, greet: 0 },
        actionTarget: '',
      })),
    });
  }

  if (persisted.version === 13) {
    return upgradePersistedWorld({
      ...persisted,
      version: 14,
      memories: [],
    });
  }

  if (persisted.version === 14) {
    return upgradePersistedWorld({
      ...persisted,
      version: 15,
      entities: persisted.entities.map((entity) => ({
        ...entity,
        cooldowns: { ...entity.cooldowns, comfort: 0 },
      })),
    });
  }

  if (persisted.version === 15) {
    return upgradePersistedWorld({
      ...persisted,
      version: 16,
      entities: persisted.entities.map((entity) => ({
        ...entity,
        cooldowns: { ...entity.cooldowns, keep: 0, confide: 0, bluff: 0 },
      })),
    });
  }

  if (persisted.version === 16) {
    return upgradePersistedWorld({
      ...persisted,
      version: 17,
      inventories: [],
    });
  }

  if (persisted.version === 17) {
    return upgradePersistedWorld({
      ...persisted,
      version: 18,
      entities: persisted.entities.map((entity) => ({
        ...entity,
        cooldowns: { ...entity.cooldowns, give: 0 },
      })),
    });
  }

  if (persisted.version === 18) {
    const map = fromWorldMapData(persisted.map);

    return upgradePersistedWorld({
      ...persisted,
      version: 19,
      entities: persisted.entities.map((entity) => ({
        ...entity,
        cooldowns: { ...entity.cooldowns, gather: 0 },
      })),
      nodes: generateResourceNodes(map, persisted.seed),
    });
  }

  if (persisted.version === 19) {
    return upgradePersistedWorld({
      ...persisted,
      version: 20,
      entities: persisted.entities.map((entity) => ({
        ...entity,
        cooldowns: { ...entity.cooldowns, craft: 0 },
      })),
    });
  }

  if (persisted.version === 20) {
    return upgradePersistedWorld({
      ...persisted,
      version: 21,
      entities: persisted.entities.map((entity) => ({
        ...entity,
        cooldowns: { ...entity.cooldowns, dine: 0 },
      })),
    });
  }

  if (persisted.version === 21) {
    return upgradePersistedWorld({
      ...persisted,
      version: 22,
      entities: persisted.entities.map((entity) => ({
        ...entity,
        cooldowns: { ...entity.cooldowns, buy: 0 },
      })),
    });
  }

  if (persisted.version === 22) {
    return upgradePersistedWorld({
      ...persisted,
      version: 23,
      returning: [],
    });
  }

  if (persisted.version === 23) {
    return upgradePersistedWorld({
      ...persisted,
      version: 24,
      entities: persisted.entities.map((entity) => ({
        ...entity,
        viewerId: null,
      })),
    });
  }

  if (persisted.version === 24) {
    return upgradePersistedWorld({
      ...persisted,
      version: 25,
      director: { lastActAt: null, targeted: [], hungrySince: [], cursedHoldings: [] },
    });
  }

  if (persisted.version === 25) {
    return upgradePersistedWorld({
      ...persisted,
      version: 26,
      entities: persisted.entities.map((entity) => ({
        ...entity,
        profession: professionFor(persisted.seed, entity.id),
      })),
    });
  }

  if (persisted.version === 26) {
    return upgradePersistedWorld({
      ...persisted,
      version: 27,
      entities: persisted.entities.map((entity) => ({
        ...entity,
        practice: 0,
        cooldowns: { ...entity.cooldowns, bring: 0 },
      })),
      quests: [],
      questCooldowns: [],
    });
  }

  if (persisted.version === 27) {
    return upgradePersistedWorld({
      ...persisted,
      version: 28 as const,
      population: { lastArrivalAt: null },
    });
  }

  if (persisted.version === 28) {
    return upgradePersistedWorld({
      ...persisted,
      version: 29 as const,
      entities: persisted.entities.map((entity) => ({
        ...entity,
        // Already-dead bodies get a full corpse window from load time.
        diedAt: entity.lifecycle === 'dead' ? persisted.elapsedSeconds : null,
      })),
    });
  }

  if (persisted.version === 29) {
    return upgradePersistedWorld({
      ...persisted,
      version: 30 as const,
      joinQueue: [],
      viewerLifeCounts: [],
    });
  }

  if (persisted.version === 30) {
    return upgradePersistedWorld({
      ...persisted,
      version: 31 as const,
      entities: persisted.entities.map((entity) => ({
        ...entity,
        // Look catalog rename: elder was a silhouette name, not an age band.
        sprite: (entity.sprite as string) === 'elder' ? 'keeper' : entity.sprite,
      })),
    });
  }

  if (persisted.version === 31) {
    return upgradePersistedWorld({
      ...persisted,
      version: 32 as const,
      entities: persisted.entities.map((entity) => ({
        ...entity,
        cooldowns: { ...entity.cooldowns, burn: 0 },
      })),
    });
  }

  if (persisted.version === 32) {
    return upgradePersistedWorld({
      ...persisted,
      version: 33 as const,
      gatherings: (persisted as { gatherings?: PersistedWorld['gatherings'] }).gatherings ?? [],
      entities: persisted.entities.map((entity) => {
        const cooldowns = { ...entity.cooldowns, burn: entity.cooldowns.burn ?? 0 } as PersistedEntity['cooldowns'];
        delete (cooldowns as { bury?: number }).bury;
        return { ...entity, cooldowns };
      }),
    });
  }

  if (persisted.version === 33) {
    return upgradePersistedWorld({
      ...persisted,
      version: 34 as const,
      shelterOccupancy: (persisted as { shelterOccupancy?: PersistedWorld['shelterOccupancy'] }).shelterOccupancy ?? [],
    });
  }

  if (persisted.version === 34) {
    const map = fromWorldMapData(persisted.map);
    const occupied = new Set<number>();

    for (const entity of persisted.entities) {
      const tileX = Math.min(map.width - 1, Math.max(0, Math.floor(entity.x)));
      const tileY = Math.min(map.height - 1, Math.max(0, Math.floor(entity.y)));
      occupied.add(tileY * map.width + tileX);
    }

    stampShelters(map, persisted.seed, occupied);

    return upgradePersistedWorld({
      ...persisted,
      version: 35 as const,
      map: toWorldMapData(map),
      // Old grass-pad occupancy does not match the new building tiles.
      shelterOccupancy: [],
    });
  }

  if (persisted.version === 35) {
    return upgradePersistedWorld({
      ...persisted,
      version: 36 as const,
      renown: [],
      usedSites: [],
    });
  }

  if (persisted.version === 36) {
    return upgradePersistedWorld({
      ...persisted,
      version: 37 as const,
      effects: [],
    });
  }

  if (persisted.version === 37) {
    return upgradePersistedWorld({
      ...persisted,
      version: 38 as const,
      relationships: persisted.relationships.map((record) => ({
        ...record,
        valence: 0,
        trust: 0.5,
      })),
    });
  }

  if (persisted.version === 38) {
    return upgradePersistedWorld({
      ...persisted,
      version: 39 as const,
      beliefs: [],
    });
  }

  if (persisted.version === 39) {
    return upgradePersistedWorld({
      ...persisted,
      version: 40 as const,
      entities: persisted.entities.map((entity) => ({
        ...entity,
        cooldowns: { ...entity.cooldowns, loot: 0 },
      })),
    });
  }

  if (persisted.version === 40) {
    const map = fromWorldMapData(persisted.map);
    const occupied = new Set<number>();

    for (const entity of persisted.entities) {
      const tileX = Math.min(map.width - 1, Math.max(0, Math.floor(entity.x)));
      const tileY = Math.min(map.height - 1, Math.max(0, Math.floor(entity.y)));
      occupied.add(tileY * map.width + tileX);
    }

    stampBurials(map, persisted.seed, occupied);

    return upgradePersistedWorld({
      ...persisted,
      version: 41 as const,
      map: toWorldMapData(map),
      hauling: [],
      entities: persisted.entities.map((entity) => ({
        ...entity,
        cooldowns: { ...entity.cooldowns, haul: 0, bury: 0 },
      })),
    });
  }

  if (persisted.version === 41) {
    return upgradePersistedWorld({
      ...persisted,
      version: 42 as const,
      otherPractice: [],
    });
  }

  if (persisted.version === 42) {
    // Expeditions under way keep no plan, so they finish under the old rules.
    // History comes from the returns the log still holds.
    const ids = new Set((persisted.entities ?? []).map((entity) => entity.id));
    const history = new Map<string, ExpeditionHistory>();

    for (const event of persisted.log ?? []) {
      if (event.type !== 'quest.completed' || event.payload.kind !== 'expedition') continue;

      const characterId = event.participants[0];
      const { outcome, tale } = event.payload;

      if (characterId === undefined || !ids.has(characterId) || outcome === undefined || tale === undefined) continue;

      const id = expeditionForTale(tale);

      if (id === undefined) continue;

      const entry = history.get(characterId) ?? { characterId, successes: 0, failures: 0, recent: [], completed: [] };

      if (outcome === 'success' && !entry.completed.includes(id)) entry.completed.push(id);

      if (outcome === 'success') entry.successes += 1;
      else entry.failures += 1;

      entry.recent = [...entry.recent, { id, outcome, tale }].slice(-EXPEDITION_HISTORY_LIMIT);
      history.set(characterId, entry);
    }

    return upgradePersistedWorld({
      ...persisted,
      version: 43 as const,
      expeditionHistory: [...history.values()].sort((left, right) => left.characterId.localeCompare(right.characterId)),
    });
  }

  if (persisted.version === 43) {
    const completed = new Map<string, ExpeditionId[]>();

    for (const event of persisted.log ?? []) {
      if (event.type !== 'quest.completed' || event.payload.kind !== 'expedition' || event.payload.outcome !== 'success') continue;

      const characterId = event.participants[0];
      const id = event.payload.expedition?.id ?? (event.payload.tale === undefined ? undefined : expeditionForTale(event.payload.tale));

      if (characterId === undefined || id === undefined || !isExpeditionId(id)) continue;

      const done = completed.get(characterId) ?? [];

      if (!done.includes(id)) done.push(id);
      completed.set(characterId, done);
    }

    return {
      ...persisted,
      version: PERSISTED_WORLD_VERSION,
      expeditionHistory: (persisted.expeditionHistory ?? []).map((history) => {
        const done = [...(completed.get(history.characterId) ?? history.completed ?? [])];

        for (const entry of history.recent) {
          if (entry.outcome === 'success' && !done.includes(entry.id)) done.push(entry.id);
        }

        return { ...history, recent: history.recent.map((entry) => ({ ...entry })), completed: done };
      }),
    };
  }

  return persisted as PersistedWorld;
}

function copyQuest(quest: QuestRecord): QuestRecord {
  return quest.expedition ? { ...quest, expedition: copyExpeditionPlan(quest.expedition) } : { ...quest };
}

function copyExpeditionHistory(history: ExpeditionHistory): ExpeditionHistory {
  return {
    ...history,
    recent: history.recent.map((entry) => ({ ...entry })),
    completed: [...(history.completed ?? [])],
  };
}

function nextIdFrom(ids: string[], prefix: string): number {
  let max = 0;

  for (const id of ids) {
    const match = new RegExp(`^${prefix}-(\\d+)$`).exec(id);

    if (match) max = Math.max(max, Number(match[1]));
  }

  return max + 1;
}

export function restorePersistedWorld(persisted: PersistedWorld): {
  world: SimulationWorld;
  clock: SimulationClock;
} {
  if (persisted.version !== PERSISTED_WORLD_VERSION) {
    throw new Error(`Unsupported persisted world version: ${persisted.version}`);
  }

  const world = createSimulationWorld(fromWorldMapData(persisted.map), persisted.seed);
  const clock = createSimulationClock(persisted.fixedDeltaSeconds);

  clock.tick = persisted.tick;
  clock.elapsedSeconds = persisted.elapsedSeconds;

  for (const entity of persisted.entities) {
    createCharacter(world, entity);
  }

  world.tick = persisted.tick;
  world.elapsedSeconds = persisted.elapsedSeconds;
  world.log = persisted.log.map((event) => ({ ...event, participants: [...event.participants] }));
  world.nextLogId = nextIdFrom(world.log.map((event) => event.eventId), 'log');
  world.memories = persisted.memories.map((memory: MemoryRecord) => ({
    ...memory,
    participants: [...memory.participants],
  }));
  world.nextMemoryId = nextIdFrom(world.memories.map((memory) => memory.memoryId), 'mem');
  world.relationships = new Map(
    persisted.relationships.map((record: RelationshipRecord) => [
      pairKey(record.a, record.b),
      { ...record },
    ]),
  );
  world.beliefs = new Map(
    persisted.beliefs.map((belief) => [
      `${belief.listenerId}\t${belief.speakerId}`,
      { ...belief, needs: { ...belief.needs } },
    ]),
  );
  world.nodes = new ResourceNodes(
    persisted.nodes.map((node: ResourceNode) => [
      nodeKey(world.map.width, node.x, node.y),
      { ...node },
    ]),
  );
  world.returning = new Map(
    persisted.returning.map((entry) => [
      nodeKey(world.map.width, entry.x, entry.y),
      entry.renewsAt,
    ]),
  );
  world.inventories = new Map(
    persisted.inventories.map((record: InventoryRecord) => [
      record.holderId,
      {
        holderId: record.holderId,
        stacks: record.stacks.map((stack) => ({ ...stack })),
      },
    ]),
  );
  world.director = {
    lastActAt: persisted.director.lastActAt,
    targeted: new Map(persisted.director.targeted.map((entry) => [entry.characterId, entry.at])),
    hungrySince: new Map(persisted.director.hungrySince.map((entry) => [entry.characterId, entry.since])),
    cursedHoldings: new Map(persisted.director.cursedHoldings.map((entry) => [entry.characterId, entry.total])),
  };
  world.quests = new Map(persisted.quests.map((quest) => [quest.characterId, copyQuest(quest)]));
  world.expeditionHistory = new Map(
    (persisted.expeditionHistory ?? []).map((history) => [history.characterId, copyExpeditionHistory(history)]),
  );
  world.questCooldowns = new Map(persisted.questCooldowns.map((entry) => [entry.characterId, entry.until]));
  world.renown = new Map(persisted.renown.map((entry) => [entry.characterId, entry.renown]));
  world.usedSites = new Map(persisted.usedSites.map((entry) => [entry.characterId, new Set(entry.tiles)]));
  world.effects = new Map();
  for (const effect of persisted.effects) {
    world.effects.set(effect.characterId, [...(world.effects.get(effect.characterId) ?? []), { ...effect }]);
  }
  world.gatherings = new Map(persisted.gatherings.map((gathering) => [gathering.gatheringId, { ...gathering }]));
  placeGeneratedShelters(world);
  placeGeneratedBurials(world);
  world.otherPractice = new Map();
  for (const entry of persisted.otherPractice ?? []) {
    if (!world.entityIds.has(entry.characterId)) continue;
    const counts = world.otherPractice.get(entry.characterId) ?? {};
    counts[entry.profession] = entry.count;
    world.otherPractice.set(entry.characterId, counts);
  }
  world.hauling = new Map(
    (persisted.hauling ?? [])
      .filter((entry) => world.entityIds.has(entry.haulerId) && world.entityIds.has(entry.corpseId))
      .map((entry) => [entry.haulerId, entry.corpseId]),
  );
  followAllHaulers(world);
  world.shelterOccupancy = new ShelterOccupancy(
    persisted.shelterOccupancy
      .filter((entry) => world.entityIds.has(entry.characterId)
        && world.shelters.has(shelterKey(world.map.width, entry.x, entry.y)))
      .map((entry) => [shelterKey(world.map.width, entry.x, entry.y), entry.characterId]),
  );
  world.population = { lastArrivalAt: persisted.population.lastArrivalAt };
  world.joinQueue = persisted.joinQueue.map((entry) => ({ ...entry }));
  world.viewerLifeCounts = new Map(
    persisted.viewerLifeCounts.map(({ viewerId, lifeIndex }) => [viewerId, lifeIndex]),
  );
  rebuildHistoryIndexes(world);

  return { world, clock };
}
