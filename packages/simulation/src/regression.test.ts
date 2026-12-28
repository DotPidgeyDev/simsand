import { describe, expect, it } from 'vitest';

import { ACTION_IDS, ACTION_OUTCOMES, ARRIVAL_REASONS, CHRONICLE_PRESENTATION, DIRECTOR_REASONS, EFFECT_KINDS, ENCOUNTER_KINDS, EXPEDITIONS, EXPEDITION_DIFFICULTY_RULES, EXPEDITION_IDS, EXPEDITION_TALES, ITEM_IDS, LEGACY_EXPEDITION_TALES, LIFECYCLE_STATES, MEMORY_KINDS, PERSISTED_WORLD_VERSION, PERSONALITY_TRAITS, PROFESSION_IDS, QUEST_ABANDON_REASONS, QUEST_KINDS, SIMULATION_LOG_TYPES, TERRAIN_TYPES, expeditionRewards, requiredExpedition } from '@simsand/shared';
import type { ActionId, ProfessionId } from '@simsand/shared';

import { generateCharacterProfile, spriteIdFor, startingAgeSeconds } from './characters/profile.js';
import { Action } from './components/action.js';
import { Attributes } from './components/attributes.js';
import { Condition } from './components/condition.js';
import { Lifecycle } from './components/lifecycle.js';
import { Needs } from './components/needs.js';
import { Personality } from './components/personality.js';
import { Position } from './components/position.js';
import { Profession } from './components/profession.js';
import { Velocity } from './components/velocity.js';
import { createSimulationClock } from './core/clock.js';
import { RESOURCE_NODE_STOCK, createWorldMap, fromWorldMapData, generateWorldMap, routeToTile, routesToward, stampBurials, toWorldMapData } from './core/map.js';
import type { WorldMap } from './core/map.js';
import { capturePersistedWorld, restorePersistedWorld, upgradePersistedWorld } from './core/persistence.js';
import { createSimulationRunner, tickSimulation } from './core/runner.js';
import { createSimulationWorld } from './core/world.js';
import type { SimulationWorld } from './core/world.js';
import { executeCommand } from './commands/execute-command.js';
import { updateDirector } from './director/director.js';
import { directorDefaults } from './director/settings.js';
import { createCharacter } from './entities/create-character.js';
import { removeCharacter } from './entities/remove-character.js';
import { FOOD_PRICE, grantItem, heldQuantity } from './economy/inventory.js';
import { economyViolations } from './economy/invariants.js';
import { SKILLED_AT, SKILLED_YIELD } from './economy/skill.js';
import { CACHE_QUANTITY, EXPEDITION_EFFECT_SECONDS, EXPEDITION_MAX_SECONDS, EXPEDITION_MIN_SECONDS, QUEST_AMBITION, QUEST_LIMIT_SECONDS, QUEST_REST_SECONDS, assignQuest, expeditionSuccessChance, plannedExpeditionOutcome, startQuest, updateQuests } from './quests/quests.js';
import { chooseExpedition, expeditionWeights } from './quests/expeditions/choice.js';
import { isAway } from './effects/effects.js';
import { PILE_RETURN_SECONDS, nearestNodeTile, nodeAt, nodeKey, renewPiles, takeResource } from './economy/nodes.js';
import { createPopulation } from './entities/create-population.js';
import { populationDefaults, updatePopulation } from './population/population.js';
import { CYCLE_SECONDS, DAY_SECONDS, circadianAt } from './circadian/circadian.js';
import { placeGeneratedShelters } from './shelter/shelter.js';
import { tuning } from './tuning.js';
import { createWorldSnapshot } from './systems/snapshot.js';
import { acknowledgePendingLog } from './history/records.js';
import { inspectCharacter, inspectCharacterHistory } from './inspection/inspect-character.js';
import { LOG_LIMIT, recordActionEnding, recordBurning } from './log/events.js';
import { carriedCorpseId, startHaul } from './burial/burial.js';
import { lootRoute, stackRoute } from './economy/stacks.js';
import { ACTION_BIAS, ACTION_COOLDOWN_SECONDS, ACTION_PREFERENCES, LABOUR_BASE, MIN_ACTION_SECONDS, PROFESSION_LABOUR, SOCIAL_ACTIONS, SOCIAL_COOLDOWN_SECONDS, WANDER_WEIGHT, actionBias, actionUtilities, chooseAction, readActionOutcome, updateActions } from './systems/actions.js';
import { HUNGER_GAIN_PER_SECOND, HUNGER_RECOVERED_AT, HUNGER_RESUME_AT, updateNeeds } from './systems/needs.js';
import { lifespanSeconds, updateLifecycle } from './systems/lifecycle.js';
import { companionRoute, companyRoute } from './social/companion.js';
import { rememberBelief } from './social/beliefs.js';
import { rememberMeeting } from './social/relationships.js';
import { updateMovement } from './systems/movement.js';
import { chronicleEntryFromEvent, chronicleSince } from './storytelling/chronicle.js';

// The live world is seed 12345. The name, sprite, attributes, needs and bias
// are what its saves already stored. The age is what a new character of that
// id starts at under the current lifespan. A saved age is stored, not
// regenerated, so changing the lifespan does not rewrite a character who
// already exists.
describe('saved character regression', () => {
  it('keeps the seeded profile, sprite, personality, age and action bias of the first two characters', () => {
    const seed = 12345;

    const record = (id: string) => {
      const profile = generateCharacterProfile(seed, id);

      return {
        name: profile.name,
        sprite: spriteIdFor(seed, id),
        constitution: profile.attributes.constitution,
        personality: profile.personality,
        hunger: profile.needs.hunger,
        thirst: profile.needs.thirst,
        fatigue: profile.needs.fatigue,
        ageSeconds: startingAgeSeconds(seed, id, profile.attributes.constitution),
        bias: actionBias(seed, id),
      };
    };

    expect(record('character-0001')).toEqual({
      name: 'Cora Oak',
      sprite: 'keeper',
      constitution: 6,
      personality: {
        aggression: 0.9307022297289222,
        sociability: 0.441749527817592,
        greed: 0.5880973970051855,
        ambition: 0.20183943514712155,
        loyalty: 0.2162901507690549,
        curiosity: 0.5566081199795008,
        courage: 0.2347148552071303,
        honesty: 0.2399068756494671,
        industriousness: 0.9833164657466114,
        empathy: 0.889111743774265,
      },
      hunger: 0.2097489281790331,
      thirst: 0.2665471578016877,
      fatigue: 0.17243020862806588,
        ageSeconds: 83438.78562524915,
      bias: {
        idle: -0.03235757681541145,
        move: -0.045392219768837096,
        eat: 0.018240540265105666,
        rest: -0.015285102697089315,
        drink: 0.0009058238938450813,
        work: -0.04566670234780759,
        greet: -0.003243945073336363,
        comfort: -0.027584953559562565,
        keep: -0.027385083655826748,
        confide: 0.027420115494169298,
        bluff: 0.04461649802979082,
        buy: -0.03429866919759661,
        give: 0.000049177510663867,
        gather: 0.03511252806056291,
        craft: -0.04739880277775228,
        dine: -0.03395909960381687,
        bring: -0.04536152319051326,
        burn: -0.0001910445047542453,
        loot: -0.020854082237929106,
        haul: 0.03855174942873418,
        bury: 0.022419131407514215,
      },
    });

    expect(record('character-0002')).toEqual({
      name: 'Eda Elms',
      sprite: 'keeper',
      constitution: 1,
      personality: {
        aggression: 0.8302760983351618,
        sociability: 0.16823452501557767,
        greed: 0.5786346038803458,
        ambition: 0.043034625705331564,
        loyalty: 0.9574289624579251,
        curiosity: 0.7063437341712415,
        courage: 0.9659481341950595,
        honesty: 0.6651530561503023,
        industriousness: 0.16548261139541864,
        empathy: 0.6874688565731049,
      },
      hunger: 0.25448191333562137,
      thirst: 0.190362236299552,
      fatigue: 0.39287108976859597,
        ageSeconds: 1612.5283788889647,
      bias: {
        idle: -0.04824329055845738,
        move: -0.009791009896434845,
        eat: 0.013716349168680609,
        rest: -0.03097284019459039,
        drink: -0.007325679855421186,
        work: 0.03581320659723133,
        greet: 0.02465537975076586,
        comfort: -0.009815051499754191,
        keep: -0.003977843187749386,
        confide: 0.02543283784762025,
        bluff: -0.029123423085547984,
        buy: 0.034276680345647036,
        give: 0.02370677699800581,
        gather: 0.0003843397134914994,
        craft: -0.012971484987065197,
        dine: 0.001837380067445338,
        bring: -0.04987590110395104,
        burn: -0.0005632677813991905,
        loot: 0.048835576279088855,
        haul: 0.006337502808310092,
        bury: 0.008843867294490338,
      },
    });
  });

  it('walks a comfortable character, then lets one meal bring hunger back down', () => {
    const world = createSimulationWorld();
    const eid = createCharacter(world, {
      id: 'walker',
      x: 10,
      y: 10,
      velocityX: 1,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'wanderer',
    });

    Needs.hunger[eid] = 0.2;
    Needs.thirst[eid] = 0.2;
    Needs.fatigue[eid] = 0.2;
    Personality.curiosity[eid] = 1;
    // Ambition would send them out of the village on the first quest check.
    Personality.ambition[eid] = 0;
    Lifecycle.ageSeconds[eid] = 0;

    const runner = createSimulationRunner(world, createSimulationClock());

    for (let i = 0; i < 20; i++) tickSimulation(runner);

    expect(ACTION_IDS[Action.kind[eid]]).toBe('move');
    expect(Position.x[eid]).toBeCloseTo(12);
    expect(Needs.hunger[eid]).toBeGreaterThan(0.2);
    expect(Needs.hunger[eid]).toBeLessThan(0.8);
    expect(Lifecycle.state[eid]).toBe(LIFECYCLE_STATES.indexOf('alive'));

    Needs.hunger[eid] = 0.85;
    const stoppedAt = Position.x[eid];

    tickSimulation(runner);

    expect(ACTION_IDS[Action.kind[eid]]).toBe('eat');
    expect(Position.x[eid]).toBe(stoppedAt);
    expect(Action.cooldown.move[eid]).toBe(20);

    for (let i = 0; i < 400 && Needs.hunger[eid] > 0.3; i++) tickSimulation(runner);

    expect(Needs.hunger[eid]).toBeGreaterThan(0);
    expect(Needs.hunger[eid]).toBeLessThanOrEqual(0.3);
    expect(Lifecycle.state[eid]).toBe(LIFECYCLE_STATES.indexOf('alive'));
  });
});

// Milestone 03 close-out. Later milestones may add actions and traits;
// they must not change this cycle.
describe('milestone 03 behaviour', () => {
  it('keeps the action and outcome catalogs', () => {
    expect(ACTION_IDS.slice(0, 8)).toEqual(['idle', 'move', 'eat', 'rest', 'drink', 'work', 'greet', 'comfort']);
    expect(ACTION_OUTCOMES).toEqual(['completed', 'interrupted', 'failed']);
    expect([...PERSONALITY_TRAITS]).toEqual([
      'aggression',
      'sociability',
      'greed',
      'ambition',
      'loyalty',
      'curiosity',
      'courage',
      'honesty',
      'industriousness',
      'empathy',
    ]);
  });

  it('walks a thirsty character to water and drinks there', () => {
    const map = createWorldMap(8, 8, 'grass');
    map.tiles[2 * 8 + 6] = TERRAIN_TYPES.indexOf('water');
    const world = createSimulationWorld(map);
    const eid = createCharacter(world, {
      id: 'thirsty',
      x: 1.5,
      y: 2.5,
      velocityX: 0,
      velocityY: 1,
      color: 0xffffff,
      sprite: 'wanderer',
    });

    Needs.hunger[eid] = 0.1;
    Needs.thirst[eid] = 0.6;
    Needs.fatigue[eid] = 0.1;
    Personality.curiosity[eid] = 0;
    Personality.industriousness[eid] = 0;
    Lifecycle.ageSeconds[eid] = 0;

    const runner = createSimulationRunner(world, createSimulationClock());
    tickSimulation(runner);

    expect(ACTION_IDS[Action.kind[eid]]).toBe('move');
    expect(Velocity.x[eid]).toBeGreaterThan(0.9);

    Position.x[eid] = 6.5;
    Position.y[eid] = 2.5;
    Action.elapsed[eid] = 0;
    tickSimulation(runner);

    expect(ACTION_IDS[Action.kind[eid]]).toBe('drink');
    expect(Condition.drinking[eid]).toBe(1);
  });

  it('records a drink as failed when the map has no water', () => {
    const world = createSimulationWorld(createWorldMap(8, 8, 'grass'));
    const eid = createCharacter(world, {
      id: 'dry',
      x: 2,
      y: 2,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'wanderer',
    });

    Needs.hunger[eid] = 0.1;
    Needs.thirst[eid] = 0.85;
    Needs.fatigue[eid] = 0.1;
    Personality.curiosity[eid] = 0;
    Lifecycle.ageSeconds[eid] = 0;
    Action.elapsed[eid] = 0;

    tickSimulation(createSimulationRunner(world, createSimulationClock()));

    expect(ACTION_IDS[Action.kind[eid]]).toBe('idle');
    expect(readActionOutcome(eid)).toEqual({ action: 'drink', result: 'failed' });
    expect(Action.cooldown.drink[eid]).toBe(0);
  });

  it('fails a meal already underway in water and walks ashore', () => {
    const map = createWorldMap(8, 8, 'grass');
    map.tiles[2 * 8 + 2] = TERRAIN_TYPES.indexOf('water');
    const world = createSimulationWorld(map);
    const eid = createCharacter(world, {
      id: 'soaked',
      x: 2.5,
      y: 2.5,
      velocityX: 1,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'wanderer',
    });

    Needs.hunger[eid] = 0.9;
    Needs.thirst[eid] = 0.1;
    Needs.fatigue[eid] = 0.1;
    Personality.curiosity[eid] = 0;
    Lifecycle.ageSeconds[eid] = 0;
    Action.kind[eid] = ACTION_IDS.indexOf('eat');
    Action.elapsed[eid] = 1;

    const runner = createSimulationRunner(world, createSimulationClock());
    tickSimulation(runner);

    expect(readActionOutcome(eid)).toEqual({ action: 'eat', result: 'failed' });
    expect(ACTION_IDS[Action.kind[eid]]).toBe('move');
    expect(Action.cooldown.eat[eid]).toBe(0);
  });

  it('lets an industrious character work at a camp, and a lazy one stand', () => {
    const map = createWorldMap(8, 8, 'grass');
    map.tiles[2 * 8 + 5] = TERRAIN_TYPES.indexOf('camp');
    const world = createSimulationWorld(map);

    const worker = createCharacter(world, {
      id: 'worker',
      x: 1.5,
      y: 2.5,
      velocityX: 0,
      velocityY: 1,
      color: 0xffffff,
      sprite: 'wanderer',
    });
    const loafer = createCharacter(world, {
      id: 'loafer',
      x: 1.5,
      y: 4.5,
      velocityX: 0,
      velocityY: 1,
      color: 0xffffff,
      sprite: 'wanderer',
    });

    for (const eid of [worker, loafer]) {
      Needs.hunger[eid] = 0.2;
      Needs.thirst[eid] = 0.2;
      Needs.fatigue[eid] = 0.2;
      Personality.curiosity[eid] = 0;
      Lifecycle.ageSeconds[eid] = 0;
      Action.elapsed[eid] = 0;
    }

    Personality.industriousness[worker] = 1;
    Personality.industriousness[loafer] = 0;

    tickSimulation(createSimulationRunner(world, createSimulationClock()));

    expect(ACTION_IDS[Action.kind[worker]]).toBe('move');
    expect(Velocity.x[worker]).toBeGreaterThan(0.9);
    expect(ACTION_IDS[Action.kind[loafer]]).toBe('idle');

    Position.x[worker] = 5.5;
    Position.y[worker] = 2.5;
    Action.elapsed[worker] = 0;
    tickSimulation(createSimulationRunner(world, createSimulationClock()));

    expect(ACTION_IDS[Action.kind[worker]]).toBe('work');
    expect(Condition.working[worker]).toBe(1);
  });

  it('interrupts movement for an urgent drink', () => {
    const map = createWorldMap(8, 8, 'grass');
    map.tiles[3 * 8 + 3] = TERRAIN_TYPES.indexOf('water');
    const world = createSimulationWorld(map);
    const eid = createCharacter(world, {
      id: 'urgent',
      x: 3.5,
      y: 3.5,
      velocityX: 1,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'wanderer',
    });

    Needs.hunger[eid] = 0.1;
    Needs.thirst[eid] = 0.85;
    Needs.fatigue[eid] = 0.1;
    Action.kind[eid] = ACTION_IDS.indexOf('move');
    Action.elapsed[eid] = 1;
    Lifecycle.ageSeconds[eid] = 0;

    tickSimulation(createSimulationRunner(world, createSimulationClock()));

    expect(ACTION_IDS[Action.kind[eid]]).toBe('drink');
    expect(Action.cooldown.move[eid]).toBe(ACTION_COOLDOWN_SECONDS);
    expect(readActionOutcome(eid)).toEqual({ action: 'move', result: 'interrupted' });
  });
});

// Milestone 04 close-out. Later milestones may append actions, memories
// and log types. They must not change this social cycle.
describe('milestone 04 behaviour', () => {
  it('keeps the social catalogs appended after the earlier actions', () => {
    expect(ACTION_IDS.slice(0, 11)).toEqual([
      'idle', 'move', 'eat', 'rest', 'drink', 'work', 'greet', 'comfort', 'keep', 'confide', 'bluff',
    ]);
    expect(MEMORY_KINDS.slice(0, 5)).toEqual(['greeting', 'comforting', 'keeping', 'confiding', 'bluffing']);
    expect(SIMULATION_LOG_TYPES.slice(0, 6)).toEqual([
      'action.ended', 'character.greeted', 'character.comforted', 'character.kept', 'character.confided', 'character.bluffed',
    ]);
  });

  it('greets a neighbour once and shares that meeting', () => {
    const { world, left, right } = beside();
    Personality.sociability[left] = 1;

    updateActions(world, 0.1);
    Action.elapsed[left] = MIN_ACTION_SECONDS;
    updateActions(world, 0.1);

    expect(readActionOutcome(left)).toEqual({ action: 'greet', result: 'completed' });
    expect(world.relationships.size).toBe(1);
    expect(world.memories.map((memory) => memory.kind)).toEqual(['greeting']);
    expect(world.log.filter((event) => event.type === 'character.greeted')).toHaveLength(1);
    expect(inspectCharacterHistory(world, 'left')).toEqual(inspectCharacterHistory(world, 'right'));
  });

  it('comforts a neighbour in need instead of greeting them', () => {
    const { world, left, right } = beside();
    Personality.empathy[left] = 1;
    Needs.hunger[right] = 0.6;

    updateActions(world, 0.1);
    expect(ACTION_IDS[Action.kind[left]]).toBe('comfort');

    Needs.hunger[right] = 0.2;
    Action.elapsed[left] = MIN_ACTION_SECONDS;
    updateActions(world, 0.1);

    expect(readActionOutcome(left)).toEqual({ action: 'comfort', result: 'completed' });
    expect(world.memories.map((memory) => memory.kind)).toEqual(['comforting']);
  });

  it('keeps company with someone already met', () => {
    const { world, left } = beside();
    Personality.sociability[left] = 1;

    updateActions(world, 0.1);
    Action.elapsed[left] = MIN_ACTION_SECONDS;
    Personality.sociability[left] = 0;
    Personality.loyalty[left] = 1;
    updateActions(world, 0.1);
    afterSocialBreak(left);
    updateActions(world, 0.1);

    expect(ACTION_IDS[Action.kind[left]]).toBe('keep');

    Needs.hunger[left] = 0.4;
    Action.elapsed[left] = MIN_ACTION_SECONDS;
    updateActions(world, 0.1);

    expect(readActionOutcome(left)).toEqual({ action: 'keep', result: 'completed' });
    expect(world.memories.some((memory) => memory.kind === 'keeping')).toBe(true);
  });

  it('states its own needs, or understates the highest ones', () => {
    const truthful = beside();
    Personality.sociability[truthful.left] = 1;
    updateActions(truthful.world, 0.1);
    Action.elapsed[truthful.left] = MIN_ACTION_SECONDS;
    Personality.sociability[truthful.left] = 0;
    Personality.honesty[truthful.left] = 1;
    Needs.hunger[truthful.left] = 0.2;
    Needs.thirst[truthful.left] = 0.1;
    Needs.fatigue[truthful.left] = 0.05;
    updateActions(truthful.world, 0.1);
    afterSocialBreak(truthful.left);
    updateActions(truthful.world, 0.1);
    Action.elapsed[truthful.left] = MIN_ACTION_SECONDS;
    updateActions(truthful.world, 0.1);

    expect(truthful.world.log.find((event) => event.type === 'character.confided')).toMatchObject({
      payload: { reportedNeeds: { hunger: 0.2, thirst: 0.1, fatigue: 0.05 } },
    });

    const dishonest = beside();
    Personality.sociability[dishonest.left] = 1;
    updateActions(dishonest.world, 0.1);
    Action.elapsed[dishonest.left] = MIN_ACTION_SECONDS;
    Personality.sociability[dishonest.left] = 0;
    Personality.honesty[dishonest.left] = 0;
    Needs.hunger[dishonest.left] = 0.2;
    Needs.thirst[dishonest.left] = 0.1;
    Needs.fatigue[dishonest.left] = 0.05;
    updateActions(dishonest.world, 0.1);
    afterSocialBreak(dishonest.left);
    updateActions(dishonest.world, 0.1);
    Action.elapsed[dishonest.left] = MIN_ACTION_SECONDS;
    updateActions(dishonest.world, 0.1);

    expect(dishonest.world.log.find((event) => event.type === 'character.bluffed')).toMatchObject({
      payload: { reportedNeeds: { hunger: 0, thirst: 0.1, fatigue: 0.05 } },
    });
    expect(Needs.hunger[dishonest.left]).toBe(0.2);
  });
});

// Lets the pause after a finished social action run out.
function afterSocialBreak(eid: number) {
  for (const id of SOCIAL_ACTIONS) Action.cooldown[id][eid] = 0;
  Action.elapsed[eid] = MIN_ACTION_SECONDS;
}

function beside() {
  const world = createSimulationWorld(createWorldMap(8, 8, 'grass'));
  const left = createCharacter(world, {
    id: 'left',
    x: 2.5,
    y: 2.5,
    velocityX: 0,
    velocityY: 0,
    color: 0xffffff,
    sprite: 'wanderer',
  });
  const right = createCharacter(world, {
    id: 'right',
    x: 3.5,
    y: 2.5,
    velocityX: 0,
    velocityY: 0,
    color: 0xffffff,
    sprite: 'wanderer',
  });

  for (const eid of [left, right]) {
    Needs.hunger[eid] = 0.2;
    Needs.thirst[eid] = 0.2;
    Needs.fatigue[eid] = 0.2;
    Personality.curiosity[eid] = 0.5;
    Personality.industriousness[eid] = 0;
    Personality.sociability[eid] = 0;
    Personality.empathy[eid] = 0;
    Personality.loyalty[eid] = 0;
    Personality.honesty[eid] = 0.5;
    Lifecycle.ageSeconds[eid] = 0;
    Action.elapsed[eid] = 0;
  }

  return { world, left, right };
}

// Milestone 05 close-out. A depleted pile returns. The free camp visit and
// the free meal stay. Later milestones may append catalogs after these.
describe('milestone 05 behaviour', () => {
  it('keeps the economy catalogs after the social ones', () => {
    expect(ITEM_IDS).toEqual(['goods', 'material', 'food']);
    expect(FOOD_PRICE).toBe(2);
    expect(ACTION_IDS.slice(11, 16)).toEqual(['give', 'gather', 'craft', 'dine', 'buy']);
    expect(MEMORY_KINDS.slice(5, 7)).toEqual(['giving', 'trading']);
    expect(SIMULATION_LOG_TYPES.slice(6, 8)).toEqual(['item.transferred', 'item.traded']);
    expect(PILE_RETURN_SECONDS).toBeGreaterThan(HUNGER_RESUME_AT / HUNGER_GAIN_PER_SECOND);
  });

  it('returns a depleted pile to full stock on the same tile, and not before', () => {
    const map = createWorldMap(4, 4, 'grass');
    const world = createSimulationWorld(map, 1);
    world.nodes.set(nodeKey(map.width, 1, 1), { x: 1, y: 1, item: 'material', quantity: 1 });
    takeResource(world, 1, 1);

    world.elapsedSeconds = PILE_RETURN_SECONDS - 0.1;
    renewPiles(world);
    expect(nodeAt(world, 1, 1)).toBeUndefined();

    world.elapsedSeconds = PILE_RETURN_SECONDS;
    renewPiles(world);
    expect(nodeAt(world, 1, 1)).toEqual({ x: 1, y: 1, item: 'material', quantity: RESOURCE_NODE_STOCK });
  });

  it('still yields goods from an empty-handed camp visit, and still eats with no food', () => {
    const map = createWorldMap(4, 4, 'grass');
    map.tiles[0] = TERRAIN_TYPES.indexOf('camp');
    const world = createSimulationWorld(map);
    const worker = createCharacter(world, {
      id: 'worker',
      x: 0.5,
      y: 0.5,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'wanderer',
    });
    const diner = createCharacter(world, {
      id: 'diner',
      x: 2.5,
      y: 2.5,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'wanderer',
    });

    for (const eid of [worker, diner]) {
      Needs.hunger[eid] = 0.2;
      Needs.thirst[eid] = 0.2;
      Needs.fatigue[eid] = 0.2;
      Personality.curiosity[eid] = 0;
      Personality.industriousness[eid] = 0;
      Personality.sociability[eid] = 0;
      Personality.empathy[eid] = 0;
      Personality.loyalty[eid] = 0;
      Personality.honesty[eid] = 0.5;
      Personality.greed[eid] = 0;
      Lifecycle.ageSeconds[eid] = 0;
    }

    Personality.industriousness[worker] = 1;
    Action.kind[worker] = ACTION_IDS.indexOf('work');
    Action.elapsed[worker] = MIN_ACTION_SECONDS;
    Needs.hunger[worker] = 0.6;
    updateActions(world, 0.1);

    expect(readActionOutcome(worker)).toEqual({ action: 'work', result: 'completed' });
    expect(inspectCharacter(world, 'worker')?.inventory).toEqual([{ item: 'goods', quantity: 1 }]);

    Needs.hunger[diner] = 0.9;
    Action.kind[diner] = ACTION_IDS.indexOf('idle');
    Action.elapsed[diner] = 0;
    updateActions(world, 0.1);

    expect(ACTION_IDS[Action.kind[diner]]).toBe('eat');
    expect(inspectCharacter(world, 'diner')?.inventory).toEqual([]);
  });
});

// Milestone 06 close-out. History is one record per fact, read by
// participant. The live log stays capped. Later milestones may append
// catalogs. They must not copy an event onto each character, or drop a
// trimmed event before it has been confirmed.
describe('milestone 06 behaviour', () => {
  it('restores one shared greeting through the history indexes', () => {
    const { world, left } = beside();
    Personality.sociability[left] = 1;

    updateActions(world, 0.1);
    Action.elapsed[left] = MIN_ACTION_SECONDS;
    updateActions(world, 0.1);

    const saved = capturePersistedWorld(world, createSimulationClock(), world.seed);
    const { world: restored } = restorePersistedWorld(saved);

    expect(inspectCharacterHistory(restored, 'left')).toEqual(inspectCharacterHistory(restored, 'right'));
    expect(inspectCharacterHistory(restored, 'left')).toHaveLength(1);
    expect(inspectCharacter(restored, 'left')?.relationships).toEqual([
      expect.objectContaining({ otherId: 'right' }),
    ]);
    expect(inspectCharacter(restored, 'left')?.memories).toEqual(
      inspectCharacter(restored, 'right')?.memories,
    );
    expect(restored.pendingLog).toEqual([]);
  });

  it('holds a dropped log event until that save is confirmed', () => {
    const world = createSimulationWorld(createWorldMap(4, 4, 'grass'));
    const eid = createCharacter(world, {
      id: 'left',
      x: 1.5,
      y: 1.5,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'wanderer',
    });

    recordActionEnding(world, eid, 'left', 'eat', 'completed');
    const oldest = world.log[0]!.eventId;

    for (let i = 0; i < LOG_LIMIT; i++) {
      recordActionEnding(world, eid, 'left', 'eat', 'completed');
    }

    const history = inspectCharacterHistory(world, 'left') ?? [];

    expect(history.some((event) => event.eventId === oldest)).toBe(false);
    expect(world.pendingLog.map((event) => event.eventId)).toEqual([oldest]);

    acknowledgePendingLog(world, [oldest]);

    expect(world.pendingLog).toEqual([]);
  });
});

// Milestone 07 close-out. A viewer owns at most one character. Ownership
// survives death and save/restore. The platform user id is not the
// character id. Admin creates stay unowned.
describe('milestone 07 behaviour', () => {
  it('lets one viewer own one character and keeps that ownership across a save', () => {
    const world = createSimulationWorld(createWorldMap(8, 8, 'grass'));
    const clock = createSimulationClock();
    const viewer = { source: 'viewer' as const, id: 'viewer-1' };

    expect(executeCommand(world, clock, {
      commandId: 'cmd-join',
      issuer: viewer,
      submittedAt: 0,
      type: 'viewer.join',
      params: { displayName: 'Ada' },
    }).status).toBe('applied');
    updatePopulation(world, { floor: 1, arrivalSeconds: 0 });

    const ownedId = world.characterByViewer.get('viewer-1')!;
    Lifecycle.state[world.entityIds.get(ownedId)!] = LIFECYCLE_STATES.indexOf('dead');

    expect(executeCommand(world, clock, {
      commandId: 'cmd-again',
      issuer: viewer,
      submittedAt: 1,
      type: 'viewer.join',
      params: { displayName: 'Ada' },
    })).toMatchObject({ status: 'rejected', reason: 'viewer_has_character' });

    const saved = capturePersistedWorld(world, clock, world.seed);
    expect(saved.version).toBeGreaterThanOrEqual(24);
    expect(saved.entities[0]?.viewerId).toBe('viewer-1');

    const { world: restored } = restorePersistedWorld(structuredClone(saved));

    expect(restored.characterByViewer.get('viewer-1')).toBe(ownedId);
    expect(inspectCharacter(restored, ownedId)?.viewerId).toBe('viewer-1');
    expect(upgradePersistedWorld({
      ...saved,
      version: 23 as const,
      entities: saved.entities.map(({ viewerId: _viewerId, ...entity }) => entity),
    }).entities[0]?.viewerId).toBeNull();

    removeCharacter(restored, ownedId);

    expect(executeCommand(restored, clock, {
      commandId: 'cmd-after-remove',
      issuer: viewer,
      submittedAt: 2,
      type: 'viewer.join',
      params: { displayName: 'Bea' },
    }).status).toBe('applied');
    updatePopulation(restored, { floor: 1, arrivalSeconds: 0 });
    expect(restored.characterByViewer.get('viewer-1')).toBeTruthy();
  });

  it('leaves an admin create unowned and refuses a platform-shaped viewer id', () => {
    const world = createSimulationWorld(createWorldMap(8, 8, 'grass'));
    const clock = createSimulationClock();

    expect(executeCommand(world, clock, {
      commandId: 'cmd-admin',
      issuer: { source: 'admin', id: 'local-admin' },
      submittedAt: 0,
      type: 'character.create',
      params: { characterId: 'npc', x: 1, y: 1 },
    }).status).toBe('applied');
    expect(capturePersistedWorld(world, clock, world.seed).entities[0]?.viewerId).toBeNull();

    expect(executeCommand(world, clock, {
      commandId: 'cmd-bad',
      issuer: { source: 'viewer', id: 'twitch:9001' },
      submittedAt: 1,
      type: 'character.create',
      params: { characterId: 'spoof', x: 2, y: 2 },
    })).toMatchObject({ status: 'rejected', reason: 'invalid_issuer' });
  });
});

// Milestone 08 close-out. The chronicle is a scored window over the one
// log, never a second store. Streamers and the director change the world
// only through intervention commands, and each applied one is one log fact
// naming who asked and, for the director, why. Death is recorded once.
describe('milestone 08 behaviour', () => {
  const streamer = { source: 'streamer', id: 'local-streamer' } as const;

  function alone(id = 'solo') {
    const world = createSimulationWorld(createWorldMap(8, 8, 'grass'), 1);
    const clock = createSimulationClock();
    const eid = createCharacter(world, {
      id,
      x: 2.5,
      y: 2.5,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'wanderer',
    });

    Needs.hunger[eid] = 0.1;
    Needs.thirst[eid] = 0.1;
    Needs.fatigue[eid] = 0.1;
    Lifecycle.ageSeconds[eid] = 0;

    return { world, clock, eid };
  }

  it('appends the intervention and lifecycle log types and keeps the presentation tiers', () => {
    expect(SIMULATION_LOG_TYPES.slice(8, 14)).toEqual([
      'intervention.blessed', 'intervention.cursed', 'intervention.bounty', 'intervention.gifted',
      'character.died', 'character.decayed',
    ]);
    expect(DIRECTOR_REASONS).toEqual(['mercy', 'scarcity', 'kindness', 'hubris']);
    expect(CHRONICLE_PRESENTATION).toEqual({ feed: 'notable', notify: 'significant', focus: 'dramatic' });
  });

  it('scores a social fact and a death from the log without writing to it', () => {
    const { world, left, right } = beside();
    Personality.sociability[left] = 1;
    const cursor = world.nextLogId;

    updateActions(world, 0.1);
    Action.elapsed[left] = MIN_ACTION_SECONDS;
    updateActions(world, 0.1);
    recordActionEnding(world, left, 'left', 'eat', 'interrupted');

    Lifecycle.ageSeconds[right] = lifespanSeconds(Attributes.constitution[right]);
    updateLifecycle(world, 0.1);
    updateLifecycle(world, 0.1);

    const logged = world.log.length;
    const { entries } = chronicleSince(world, cursor);

    expect(world.log.length).toBe(logged);
    expect(world.log.filter((event) => event.type === 'character.died')).toHaveLength(1);
    expect(entries.map(({ type, tier }) => ({ type, tier }))).toEqual([
      { type: 'character.greeted', tier: 'notable' },
      { type: 'character.died', tier: 'dramatic' },
    ]);
    expect(entries.every((entry) => world.log.some((event) => event.eventId === entry.eventId))).toBe(true);
  });

  it('applies a streamer intervention as one log fact and refuses a dead target', () => {
    const { world, clock, eid } = alone();
    Needs.fatigue[eid] = 0.9;

    executeCommand(world, clock, {
      commandId: 'cmd-bless',
      issuer: streamer,
      submittedAt: 0,
      type: 'intervention.bless',
      params: { characterId: 'solo' },
    });

    expect(Needs.fatigue[eid]).toBe(0);
    expect(world.log).toMatchObject([
      { type: 'intervention.blessed', participants: ['solo'], payload: { commandId: 'cmd-bless', issuer: streamer } },
    ]);

    Lifecycle.state[eid] = LIFECYCLE_STATES.indexOf('dead');

    expect(executeCommand(world, clock, {
      commandId: 'cmd-curse',
      issuer: streamer,
      submittedAt: 1,
      type: 'intervention.curse',
      params: { characterId: 'solo', need: 'hunger' },
    })).toMatchObject({ status: 'rejected', reason: 'character_dead' });
    expect(world.log).toHaveLength(1);
  });

  it('lets a bounty start a pile site on grass that returns like any other', () => {
    const { world, clock } = alone();
    world.map.tiles[nodeKey(8, 6, 6)] = TERRAIN_TYPES.indexOf('water');
    const bounty = (x: number, y: number) => executeCommand(world, clock, {
      commandId: `cmd-${x}-${y}`,
      issuer: streamer,
      submittedAt: 0,
      type: 'intervention.bounty',
      params: { x, y, quantity: 1 },
    });

    expect(bounty(6, 6)).toMatchObject({ status: 'rejected', reason: 'tile_unavailable' });
    expect(bounty(5, 5).status).toBe('applied');

    takeResource(world, 5, 5);
    const { world: restored } = restorePersistedWorld(capturePersistedWorld(world, clock, world.seed));
    restored.elapsedSeconds = PILE_RETURN_SECONDS;
    renewPiles(restored);

    expect(nodeAt(restored, 5, 5)).toEqual({ x: 5, y: 5, item: 'material', quantity: RESOURCE_NODE_STOCK });
  });

  it('has the director act as system with a reason, and keeps its memory across a save', () => {
    const { world, clock, eid } = alone('hungry');
    Needs.hunger[eid] = 0.9;

    const checkAt = (target: SimulationWorld, seconds: number) => {
      clock.tick = Math.round(seconds / clock.fixedDeltaSeconds);
      clock.elapsedSeconds = seconds;
      target.tick = clock.tick;
      target.elapsedSeconds = seconds;
      updateDirector(target, clock);
    };

    checkAt(world, 0);
    checkAt(world, directorDefaults.mercyAfterSeconds);

    expect(world.log).toMatchObject([{
      type: 'intervention.gifted',
      payload: { issuer: { source: 'system', id: 'world-director' }, reason: 'mercy', target: 'hungry' },
    }]);

    const { world: restored } = restorePersistedWorld(capturePersistedWorld(world, clock, world.seed));
    restored.inventories.delete('hungry');
    checkAt(restored, directorDefaults.mercyAfterSeconds * 2 + 5);

    expect(restored.director.lastActAt).toBe(directorDefaults.mercyAfterSeconds);
    expect(restored.log).toHaveLength(1);
  });
});

// Milestone 09. A dead holder's stacks stay on the body. Nothing moves or
// deletes them on `character.died`. The living cannot trade with the body,
// and the director does not count it. Removing the character still deletes
// the stacks.
describe('milestone 09 behaviour', () => {
  function sellerDies() {
    const { world, left, right } = beside();
    Personality.greed[left] = 1;
    grantItem(world, 'left', 'goods', FOOD_PRICE);
    grantItem(world, 'right', 'food', 1);
    rememberMeeting(world, 'left', 'right', 'met', 0);
    Lifecycle.ageSeconds[right] = lifespanSeconds(Attributes.constitution[right]);

    return { world, left, right };
  }

  it('leaves a dead holder their stacks through death and a save', () => {
    const { world } = sellerDies();
    const clock = createSimulationClock();

    updateLifecycle(world, 0.1);

    expect(world.log.filter((event) => event.type === 'character.died')).toHaveLength(1);
    expect(inspectCharacter(world, 'right')?.inventory).toEqual([{ item: 'food', quantity: 1 }]);
    expect(economyViolations(world)).toEqual([]);

    const { world: restored } = restorePersistedWorld(structuredClone(capturePersistedWorld(world, clock, world.seed)));

    expect(restored.inventories.get('right')?.stacks).toEqual([{ item: 'food', quantity: 1 }]);

    removeCharacter(restored, 'right');

    expect(restored.inventories.has('right')).toBe(false);
  });

  it('does not let the living buy from or give to the body', () => {
    const { world, left } = sellerDies();
    Action.kind[left] = ACTION_IDS.indexOf('buy');
    Action.target[left] = 'right';
    Action.elapsed[left] = MIN_ACTION_SECONDS;

    updateLifecycle(world, 0.1);
    updateActions(world, 0.1);

    expect(readActionOutcome(left)).toEqual({ action: 'buy', result: 'failed' });
    expect(heldQuantity(world, 'right', 'food')).toBe(1);

    Action.elapsed[left] = MIN_ACTION_SECONDS;
    updateActions(world, 0.1);

    expect(['buy', 'give']).not.toContain(ACTION_IDS[Action.kind[left]]);
    expect(heldQuantity(world, 'left', 'goods')).toBe(FOOD_PRICE);
  });

  it('declares which job wins when two share a score, whatever the bias', () => {
    expect(ACTION_PREFERENCES).toEqual([['dine', 'eat'], ['bring', 'comfort']]);
    expect(PROFESSION_IDS).toEqual(['worker', 'gatherer', 'crafter']);
    expect(PROFESSION_LABOUR).toEqual({
      worker: ['work', 'craft', 'gather'],
      gatherer: ['gather', 'craft', 'work'],
      crafter: ['craft', 'gather', 'work'],
    });

    const utilities = { ...actionUtilities({ hunger: 0.5, thirst: 0.1, fatigue: 0.1, curiosity: 0 }) };
    const available = Object.fromEntries(ACTION_IDS.map((id) => [id, false])) as Record<ActionId, boolean>;

    utilities.eat += ACTION_BIAS;
    utilities.dine -= ACTION_BIAS;
    expect(chooseAction(utilities, { ...available, eat: true, dine: true })).toBe('dine');
  });

  function labourer(map: WorldMap, profession: ProfessionId, x = 2.5) {
    const world = createSimulationWorld(map);
    const eid = createCharacter(world, {
      id: 'maker',
      x,
      y: 2.5,
      velocityX: 0,
      velocityY: 1,
      color: 0xffffff,
      sprite: 'wanderer',
      profession,
    });
    Needs.hunger[eid] = 0.1;
    Needs.thirst[eid] = 0.1;
    Needs.fatigue[eid] = 0.1;
    for (const trait of PERSONALITY_TRAITS) Personality[trait][eid] = 0;
    Personality.industriousness[eid] = 1;
    Personality.curiosity[eid] = 0.2;
    Lifecycle.ageSeconds[eid] = 0;

    return { world, eid };
  }

  it('lets a crafter craft at a camp with material in hand, and a worker work there instead', () => {
    for (const [profession, withMaterial] of [['crafter', 'craft'], ['worker', 'work']] as const) {
      const { world, eid } = labourer(createWorldMap(8, 8, 'camp'), profession);

      updateActions(world, 0.1);
      expect(ACTION_IDS[Action.kind[eid]]).toBe('work');

      grantItem(world, 'maker', 'material', 1);
      Action.elapsed[eid] = 0;
      updateActions(world, 0.1);
      expect(ACTION_IDS[Action.kind[eid]]).toBe(withMaterial);
    }
  });

  it('sends each profession to its own place, whatever is nearer', () => {
    const map = createWorldMap(12, 5, 'grass');
    map.tiles[nodeKey(12, 3, 2)] = TERRAIN_TYPES.indexOf('camp');
    const walk = (profession: ProfessionId, material = 0) => {
      const { world, eid } = labourer(map, profession, 4.5);
      world.nodes.set(nodeKey(12, 10, 2), { x: 10, y: 2, item: 'material', quantity: 3 });
      if (material) grantItem(world, 'maker', 'material', material);

      updateActions(world, 0.1);

      return { action: ACTION_IDS[Action.kind[eid]], toward: Math.sign(Velocity.x[eid]) };
    };

    expect(walk('worker')).toEqual({ action: 'move', toward: -1 });
    expect(walk('gatherer')).toEqual({ action: 'move', toward: 1 });
    expect(walk('gatherer', 1)).toEqual({ action: 'move', toward: 1 });
    expect(walk('crafter')).toEqual({ action: 'move', toward: 1 });
    expect(walk('crafter', 1)).toEqual({ action: 'move', toward: -1 });
  });

  it('keeps a gatherer walking past a camp toward the pile', () => {
    const map = createWorldMap(12, 5, 'grass');
    map.tiles[nodeKey(12, 2, 2)] = TERRAIN_TYPES.indexOf('camp');
    const { world, eid } = labourer(map, 'gatherer');
    world.nodes.set(nodeKey(12, 10, 2), { x: 10, y: 2, item: 'material', quantity: 3 });

    updateActions(world, 0.1);

    expect(inspectCharacter(world, 'maker')?.available.work).toBe(false);
    expect(ACTION_IDS[Action.kind[eid]]).toBe('move');
    expect(Velocity.x[eid]).toBeGreaterThan(0);
  });

  function apart(map = createWorldMap(16, 4, 'grass'), walker = 'ada') {
    const world = createSimulationWorld(map);
    const place = (id: string, x: number) => {
      const eid = createCharacter(world, {
        id,
        x,
        y: 1.5,
        velocityX: 0,
        velocityY: 0,
        color: 0xffffff,
        sprite: 'wanderer',
      });

      Needs.hunger[eid] = 0.1;
      Needs.thirst[eid] = 0.1;
      Needs.fatigue[eid] = 0.1;
      for (const trait of PERSONALITY_TRAITS) Personality[trait][eid] = 0;
      Personality.honesty[eid] = 0.5;
      Personality.curiosity[eid] = 0.2;
      Action.elapsed[eid] = 0;

      return eid;
    };
    const ada = place(walker, 1.5);
    const bea = place('bea', 13.5);
    Personality.loyalty[ada] = 1;
    rememberMeeting(world, walker, 'bea', 'met', 0);

    return { world, ada, bea };
  }

  it('walks only when what they would do on arrival beats wandering', () => {
    const outcomes = new Set<string>();

    for (const walker of ['ada', 'cal', 'dot', 'eve', 'fay', 'gus', 'hal', 'ivy']) {
      const { world, ada } = apart(undefined, walker);
      Personality.loyalty[ada] = WANDER_WEIGHT * (1 - Personality.curiosity[ada]);
      const bias = actionBias(world.seed, walker);
      const walks = bias.keep >= bias.idle;

      for (let i = 0; i < 300 && ACTION_IDS[Action.kind[ada]] !== 'keep'; i++) {
        updateActions(world, 0.1);
        updateMovement(world, 0.1);
      }

      expect(ACTION_IDS[Action.kind[ada]]).toBe(walks ? 'keep' : 'idle');
      if (!walks) expect(Position.x[ada]).toBe(1.5);
      outcomes.add(ACTION_IDS[Action.kind[ada]]);
    }

    expect(outcomes).toEqual(new Set(['keep', 'idle']));
  });

  it('gives the same next step toward a tile as a full route field', () => {
    const map = generateWorldMap(12345);
    const count = map.width * map.height;

    for (let i = 0; i < 40; i++) {
      const start = (i * 1543) % count;
      const goal = (i * 2971 + 17) % count;
      const field = routesToward(map, (index) => index === goal);

      expect(routeToTile(map, start % map.width, Math.floor(start / map.width), goal % map.width, Math.floor(goal / map.width)))
        .toEqual(field[start]);
    }
  });

  it('walks across the map to someone they know, then keeps them', () => {
    const { world, ada } = apart();

    for (let i = 0; i < 300 && ACTION_IDS[Action.kind[ada]] !== 'keep'; i++) {
      updateActions(world, 0.1);
      updateMovement(world, 0.1);
    }

    expect(ACTION_IDS[Action.kind[ada]]).toBe('keep');
    expect(Action.target[ada]).toBe('bea');
  });

  it('follows the person they are walking to when that person moves', () => {
    const { world, ada, bea } = apart();

    for (let i = 0; i < 10; i++) {
      updateActions(world, 0.1);
      updateMovement(world, 0.1);
    }

    expect(Velocity.x[ada]).toBeGreaterThan(0);

    Position.x[bea] = Math.floor(Position.x[ada]) + 0.5;
    Position.y[bea] = 3.5;
    updateActions(world, 0.1);

    expect(ACTION_IDS[Action.kind[ada]]).toBe('move');
    expect(Velocity.y[ada]).toBeGreaterThan(Math.abs(Velocity.x[ada]));
  });

  it('does not walk to someone they know when rock leaves no way through', () => {
    const map = createWorldMap(16, 4, 'grass');
    for (let y = 0; y < 4; y++) map.tiles[nodeKey(16, 8, y)] = TERRAIN_TYPES.indexOf('rock');
    const { world, ada } = apart(map);

    updateActions(world, 0.1);

    expect(companionRoute(world, ada, 'ada')).toBeUndefined();
    expect(ACTION_IDS[Action.kind[ada]]).toBe('idle');
  });

  it('walks to whoever they have met most, passing over the dead', () => {
    const { world, ada } = apart();
    const cy = createCharacter(world, {
      id: 'cy',
      x: 8.5,
      y: 3.5,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'wanderer',
    });
    rememberMeeting(world, 'ada', 'cy', 'met', 0);
    rememberMeeting(world, 'ada', 'cy', 'met', 1);

    expect(companionRoute(world, ada, 'ada')?.id).toBe('cy');

    Lifecycle.state[cy] = LIFECYCLE_STATES.indexOf('dead');

    expect(companionRoute(world, ada, 'ada')?.id).toBe('bea');
  });

  it('does not count food on the body as food nearby for mercy', () => {
    const { world, left, right } = sellerDies();
    const clock = createSimulationClock();
    updateLifecycle(world, 0.1);
    Needs.hunger[left] = 0.9;

    const checkAt = (seconds: number) => {
      clock.tick = Math.round(seconds / clock.fixedDeltaSeconds);
      clock.elapsedSeconds = seconds;
      world.tick = clock.tick;
      world.elapsedSeconds = seconds;
      updateDirector(world, clock);
    };

    checkAt(0);
    checkAt(directorDefaults.mercyAfterSeconds);

    expect(Lifecycle.state[right]).toBe(LIFECYCLE_STATES.indexOf('dead'));
    expect(world.log.filter((event) => event.type !== 'character.died')).toMatchObject([
      { type: 'intervention.gifted', payload: { reason: 'mercy', target: 'left' } },
    ]);
  });

  it('keeps a meal going past the resume line until hunger is met', () => {
    const { world, eid } = labourer(createWorldMap(8, 8, 'grass'), 'worker');
    Needs.hunger[eid] = 0.6;
    let eatingAtResume = false;

    for (let i = 0; i < 400 && Needs.hunger[eid] > HUNGER_RECOVERED_AT; i++) {
      updateActions(world, 0.1);
      updateNeeds(world, 0.1);
      if (Needs.hunger[eid] <= HUNGER_RESUME_AT && ACTION_IDS[Action.kind[eid]] === 'eat') eatingAtResume = true;
    }

    expect(eatingAtResume).toBe(true);
    expect(Needs.hunger[eid]).toBe(HUNGER_RECOVERED_AT);

    updateActions(world, 0.1);
    expect(readActionOutcome(eid)).toEqual({ action: 'eat', result: 'completed' });
  });

  it('gives everyone some drive to labour, and lets only the lazy and restless wander instead', () => {
    expect(LABOUR_BASE).toBe(0.5);
    expect(WANDER_WEIGHT).toBe(0.75);

    const scores = (industriousness: number, curiosity: number) => (
      actionUtilities({ hunger: 0, thirst: 0, fatigue: 0, industriousness, curiosity })
    );

    expect(scores(0, 0.5).work).toBeGreaterThan(Math.max(scores(0, 0.5).move, scores(0, 0.5).idle));
    expect(scores(0, 1).move).toBeGreaterThan(scores(0, 1).work);
    expect(scores(0, 0).idle).toBeGreaterThan(scores(0, 0).work);
    expect(scores(0.5, 0.9).work).toBeGreaterThan(scores(0.5, 0.9).move);
  });

  it('sets every social action aside for a while after finishing one', () => {
    expect(SOCIAL_ACTIONS).toEqual(['greet', 'comfort', 'keep', 'confide', 'bluff', 'give', 'buy', 'bring']);
    expect(SOCIAL_COOLDOWN_SECONDS).toBe(30);

    const { world, left } = beside();
    Personality.sociability[left] = 1;
    Personality.loyalty[left] = 1;
    updateActions(world, 0.1);
    Action.elapsed[left] = MIN_ACTION_SECONDS;
    updateActions(world, 0.1);

    expect(readActionOutcome(left)).toEqual({ action: 'greet', result: 'completed' });
    expect(ACTION_IDS[Action.kind[left]]).not.toBe('keep');
    for (const id of SOCIAL_ACTIONS) expect(Action.cooldown[id][left]).toBe(SOCIAL_COOLDOWN_SECONDS);

    let waited = 0;

    for (; waited < SOCIAL_COOLDOWN_SECONDS + 10 && ACTION_IDS[Action.kind[left]] !== 'keep'; waited += 0.1) {
      Needs.hunger[left] = 0;
      Needs.thirst[left] = 0;
      Needs.fatigue[left] = 0;
      updateActions(world, 0.1);
    }

    expect(ACTION_IDS[Action.kind[left]]).toBe('keep');
    expect(waited).toBeGreaterThanOrEqual(SOCIAL_COOLDOWN_SECONDS - 0.1);
  });

  it('tires only while walking or labouring', () => {
    const { world, eid } = labourer(createWorldMap(8, 8, 'grass'), 'worker');

    for (const [action, tires] of [['idle', false], ['keep', false], ['eat', false], ['move', true], ['gather', true]] as const) {
      Needs.fatigue[eid] = 0.1;
      Action.kind[eid] = ACTION_IDS.indexOf(action);
      updateNeeds(world, 1);

      expect(Needs.fatigue[eid] > 0.1).toBe(tires);
    }
  });

  it('crosses water on the way to a pile instead of turning back at the shore', () => {
    const map = createWorldMap(12, 5, 'grass');
    for (let y = 0; y < 5; y++) {
      for (const x of [4, 5, 6]) map.tiles[nodeKey(12, x, y)] = TERRAIN_TYPES.indexOf('water');
    }
    const { world, eid } = labourer(map, 'gatherer', 4.5);
    world.nodes.set(nodeKey(12, 10, 2), { x: 10, y: 2, item: 'material', quantity: 3 });

    for (let i = 0; i < 200 && ACTION_IDS[Action.kind[eid]] !== 'gather'; i++) {
      updateActions(world, 0.1);
      updateMovement(world, 0.1);
    }

    expect(ACTION_IDS[Action.kind[eid]]).toBe('gather');
    expect(Math.floor(Position.x[eid])).toBe(10);
  });

  it('appends bring, its memory, and the quest facts to the catalogs', () => {
    expect(ACTION_IDS.slice(16, 17)).toEqual(['bring']);
    expect(MEMORY_KINDS.slice(7)).toEqual(['bringing']);
    expect(SIMULATION_LOG_TYPES.slice(14, 18)).toEqual(['quest.started', 'quest.completed', 'quest.abandoned', 'character.encountered']);
    expect(QUEST_KINDS.slice(0, 1)).toEqual(['journey']);
    expect(QUEST_ABANDON_REASONS.slice(0, 2)).toEqual(['expired', 'died']);
    expect(ENCOUNTER_KINDS).toEqual(['cache', 'traveller']);
    expect(PERSISTED_WORLD_VERSION).toBeGreaterThanOrEqual(27);
  });

  function hungerApart(recipientHunger = 0.5) {
    const { world, ada, bea } = apart();
    Personality.loyalty[ada] = 0;
    Personality.empathy[ada] = 1;
    Needs.hunger[bea] = recipientHunger;
    grantItem(world, 'ada', 'food', 1);

    return { world, ada, bea };
  }

  it('carries food across the map to someone they know who wants it, and hands over one', () => {
    const { world, ada } = hungerApart();
    const cursor = world.nextLogId;

    for (let i = 0; i < 300 && ACTION_IDS[Action.kind[ada]] !== 'bring'; i++) {
      updateActions(world, 0.1);
      updateMovement(world, 0.1);
    }

    expect(ACTION_IDS[Action.kind[ada]]).toBe('bring');
    expect(Action.target[ada]).toBe('bea');

    Action.elapsed[ada] = MIN_ACTION_SECONDS;
    updateActions(world, 0.1);

    expect(readActionOutcome(ada)).toEqual({ action: 'bring', result: 'completed' });
    expect(heldQuantity(world, 'ada', 'food')).toBe(0);
    expect(heldQuantity(world, 'bea', 'food')).toBe(1);
    expect(world.log.filter((event) => event.type === 'item.transferred')).toMatchObject([
      { participants: ['ada', 'bea'], payload: { action: 'bring', initiator: 'ada', item: 'food', quantity: 1 } },
    ]);
    expect(world.memories.map((memory) => memory.kind)).toEqual(['bringing']);
    expect(chronicleSince(world, cursor).entries.map((entry) => entry.summary)).toEqual(['ada brought 1 food to bea']);
    expect(economyViolations(world)).toEqual([]);
  });

  it('does not carry food to someone who is not hungry, holds food, or has never met them', () => {
    const cases = [
      (world: SimulationWorld, bea: number) => { Needs.hunger[bea] = 0.1; },
      (world: SimulationWorld) => { grantItem(world, 'bea', 'food', 1); },
      (world: SimulationWorld) => { world.relationships.clear(); world.relationshipsByParticipant.clear(); },
    ];

    for (const setUp of cases) {
      const { world, ada, bea } = hungerApart();
      setUp(world, bea);
      updateActions(world, 0.1);

      expect(ACTION_IDS[Action.kind[ada]]).toBe('idle');
    }
  });

  it('counts practice only at their own job, and doubles that job once skilled', () => {
    expect(SKILLED_AT).toBe(10);
    expect(SKILLED_YIELD).toBe(2);

    const { world, eid } = labourer(createWorldMap(8, 8, 'camp'), 'worker');

    for (let i = 0; i < SKILLED_AT; i++) recordActionEnding(world, eid, 'maker', 'work', 'completed');

    expect(Profession.practice[eid]).toBe(SKILLED_AT);
    expect(heldQuantity(world, 'maker', 'goods')).toBe(SKILLED_AT);

    recordActionEnding(world, eid, 'maker', 'work', 'completed');
    expect(heldQuantity(world, 'maker', 'goods')).toBe(SKILLED_AT + SKILLED_YIELD);

    grantItem(world, 'maker', 'material', 1);
    recordActionEnding(world, eid, 'maker', 'craft', 'completed');
    expect(heldQuantity(world, 'maker', 'food')).toBe(1);
    expect(Profession.practice[eid]).toBe(SKILLED_AT + 1);
    expect(inspectCharacter(world, 'maker')).toMatchObject({ practice: SKILLED_AT + 1, skilled: true });

    const { world: restored } = restorePersistedWorld(structuredClone(capturePersistedWorld(world, createSimulationClock(), world.seed)));
    expect(inspectCharacter(restored, 'maker')).toMatchObject({ practice: SKILLED_AT + 1, skilled: true });
  });

  function traveller() {
    const map = createWorldMap(30, 4, 'grass');
    map.tiles[nodeKey(30, 25, 1)] = TERRAIN_TYPES.indexOf('camp');
    for (let y = 0; y < 4; y++) map.tiles[nodeKey(30, 0, y)] = TERRAIN_TYPES.indexOf('water');
    const world = createSimulationWorld(map, 12345);
    const eid = createCharacter(world, {
      id: 'ada',
      x: 1.5,
      y: 1.5,
      velocityX: 1,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'wanderer',
      profession: 'worker',
    });
    Needs.hunger[eid] = 0.1;
    Needs.thirst[eid] = 0.1;
    Needs.fatigue[eid] = 0;
    for (const trait of PERSONALITY_TRAITS) Personality[trait][eid] = 0;
    // Lazy and incurious, so only ambition sends them out of the village.
    Personality.ambition[eid] = 1;
    Attributes.constitution[eid] = 10;
    Lifecycle.ageSeconds[eid] = 0;

    return { world, eid, runner: createSimulationRunner(world, createSimulationClock()) };
  }

  it('sends an ambitious character out of the village, hidden, and brings them back', () => {
    expect(QUEST_AMBITION).toBe(0.6);
    expect(EXPEDITION_MIN_SECONDS).toBe(300);
    expect(EXPEDITION_MAX_SECONDS).toBe(600);
    expect(QUEST_REST_SECONDS).toBe(900);

    const { world, eid, runner } = traveller();
    const cursor = world.nextLogId;

    tickSimulation(runner);

    const quest = world.quests.get('ada')!;
    const hunger = Needs.hunger[eid];
    expect(quest).toMatchObject({ characterId: 'ada', kind: 'expedition' });
    expect(quest.expiresAt - quest.startedAt).toBeGreaterThanOrEqual(EXPEDITION_MIN_SECONDS);
    expect(quest.expiresAt - quest.startedAt).toBeLessThanOrEqual(EXPEDITION_MAX_SECONDS);
    expect(isAway(world, 'ada')).toBe(true);
    expect(inspectCharacter(world, 'ada')).toMatchObject({ away: true, quest });
    expect(createWorldSnapshot(world, runner.clock.tick, runner.clock.elapsedSeconds).entities).toEqual([]);

    const stood = { x: Position.x[eid], y: Position.y[eid] };
    for (let i = 0; i < 20; i++) tickSimulation(runner);

    expect(Position.x[eid]).toBe(stood.x);
    expect(Position.y[eid]).toBe(stood.y);
    expect(Needs.hunger[eid]).toBe(hunger);

    world.elapsedSeconds = quest.expiresAt;
    updateQuests(world, 0.1);

    const plan = quest.expedition!;
    const outcome = plannedExpeditionOutcome(world.seed, quest.questId, expeditionSuccessChance(eid, plan));
    const facts = world.log.filter((event) => event.type.startsWith('quest.'));

    expect(facts.map((event) => event.type)).toEqual(['quest.started', 'quest.completed']);
    expect(facts[1]!.payload).toMatchObject({ kind: 'expedition', outcome });
    expect(isAway(world, 'ada')).toBe(false);
    expect(world.questCooldowns.get('ada')).toBe(world.elapsedSeconds + QUEST_REST_SECONDS);
    if (outcome === 'success') {
      expect(plan.rewards.every((stack) => heldQuantity(world, 'ada', stack.item) >= stack.quantity)).toBe(true);
      expect(world.renown.get('ada')).toBe(plan.renown);
      expect(inspectCharacter(world, 'ada')?.effects).toMatchObject([{ kind: 'blessed' }]);
    } else {
      expect(heldQuantity(world, 'ada', 'food') + heldQuantity(world, 'ada', 'goods') + heldQuantity(world, 'ada', 'material')).toBe(0);
      expect(inspectCharacter(world, 'ada')?.effects.map((effect) => effect.kind).sort()).toEqual(['burdened', 'shunned']);
    }
    expect(chronicleSince(world, cursor).entries.map((entry) => entry.tier)).toEqual(['notable', 'significant']);
    expect(economyViolations(world)).toEqual([]);
  });

  it('does not work or walk while the expedition is under way', () => {
    const { world, eid, runner } = traveller();
    Personality.industriousness[eid] = 1;
    world.map.tiles[nodeKey(30, 3, 1)] = TERRAIN_TYPES.indexOf('camp');

    tickSimulation(runner);
    expect(world.quests.get('ada')).toMatchObject({ kind: 'expedition' });

    const stood = Position.x[eid];
    for (let i = 0; i < 100; i++) tickSimulation(runner);

    expect(Position.x[eid]).toBe(stood);
    expect(world.log.some((event) => event.type === 'action.ended' && event.payload.action === 'work')).toBe(false);
  });

  it('keeps an expedition under way through a save, and ends it on the time limit or death', () => {
    const { world, eid, runner } = traveller();
    tickSimulation(runner);

    const { world: restored } = restorePersistedWorld(structuredClone(capturePersistedWorld(world, runner.clock, world.seed)));
    expect(restored.quests.get('ada')).toEqual(world.quests.get('ada'));
    expect(isAway(restored, 'ada')).toBe(true);

    world.elapsedSeconds = world.quests.get('ada')!.expiresAt;
    updateQuests(world, 0.1);
    expect(world.quests.has('ada')).toBe(false);
    expect(world.log.some((event) => event.type === 'quest.completed' && event.payload.kind === 'expedition')).toBe(true);

    const dying = traveller();
    tickSimulation(dying.runner);
    Lifecycle.state[dying.eid] = LIFECYCLE_STATES.indexOf('dead');
    updateQuests(dying.world, 0.1);
    expect(dying.world.quests.has('ada')).toBe(false);
    expect(dying.world.log.filter((event) => event.type === 'quest.abandoned')).toMatchObject([{ payload: { reason: 'died', kind: 'expedition' } }]);
    expect(eid).toBeGreaterThan(0);
  });

  it('still finishes a journey that a save left under way', () => {
    const { world, eid, runner } = traveller();
    startQuest(world, eid, 'ada', { x: 25, y: 1 });

    for (let i = 0; i < 6000 && world.quests.has('ada'); i++) tickSimulation(runner);

    expect(world.log.filter((event) => event.type === 'quest.completed' || event.type === 'character.encountered').map((event) => event.type))
      .toEqual(['quest.completed', 'character.encountered']);
    expect(Math.floor(Position.x[eid])).toBe(25);
    expect(CACHE_QUANTITY).toBe(3);
    expect(QUEST_LIMIT_SECONDS).toBe(600);
  });

  it('upgrades a version 26 save with no practice, no bring cooldown and no quests', () => {
    const { world, runner } = traveller();
    const current = capturePersistedWorld(world, runner.clock, world.seed);
    const older = structuredClone(current) as unknown as Record<string, unknown> & { entities: Record<string, unknown>[] };

    older.version = 26;
    delete older.quests;
    delete older.questCooldowns;
    for (const entity of older.entities) {
      delete entity.practice;
      delete (entity.cooldowns as Record<string, unknown>).bring;
    }

    const upgraded = upgradePersistedWorld(older as unknown as Parameters<typeof upgradePersistedWorld>[0]);
    const expected = structuredClone(current);
    const map = fromWorldMapData(expected.map);
    const occupied = new Set<number>();
    for (const entity of expected.entities) {
      const tileX = Math.min(map.width - 1, Math.max(0, Math.floor(entity.x)));
      const tileY = Math.min(map.height - 1, Math.max(0, Math.floor(entity.y)));
      occupied.add(tileY * map.width + tileX);
    }
    stampBurials(map, expected.seed, occupied);
    expected.map = toWorldMapData(map);

    expect(upgraded).toEqual(expected);
  });
});

// Milestone 10 close-out, first cycle. A held action is checked against
// what it reads and nothing else, piles and the map are cached without
// changing any route, and a world below its floor gains newcomers.
describe('milestone 10 behaviour', () => {
  it('ends a held meal or company on the tick it can no longer hold', () => {
    const { world, left, right } = beside();
    world.map.tiles[2 * 8 + 5] = TERRAIN_TYPES.indexOf('water');
    rememberMeeting(world, 'left', 'right', 'log-0', 0);

    Action.kind[left] = ACTION_IDS.indexOf('eat');
    Action.elapsed[left] = 1;
    Needs.hunger[left] = 0.6;
    Action.kind[right] = ACTION_IDS.indexOf('keep');
    Action.elapsed[right] = 1;
    Action.target[right] = 'left';
    Personality.loyalty[right] = 1;

    updateActions(world, 0.1);
    expect(ACTION_IDS[Action.kind[left]]).toBe('eat');
    expect(ACTION_IDS[Action.kind[right]]).toBe('keep');

    Position.x[left] = 5.5;
    updateActions(world, 0.1);

    expect(readActionOutcome(left)).toEqual({ action: 'eat', result: 'failed' });
    expect(readActionOutcome(right)).toEqual({ action: 'keep', result: 'failed' });
  });

  it('routes to piles as they come and go, however the pile map is changed', () => {
    const world = createSimulationWorld(createWorldMap(10, 1, 'grass'));
    world.nodes.set(nodeKey(10, 9, 0), { x: 9, y: 0, item: 'material', quantity: 1 });
    expect(nearestNodeTile(world, 0.5, 0.5)?.distance).toBe(9);

    world.nodes.set(nodeKey(10, 2, 0), { x: 2, y: 0, item: 'material', quantity: 1 });
    expect(nearestNodeTile(world, 0.5, 0.5)?.distance).toBe(2);

    takeResource(world, 2.5, 0.5);
    expect(nearestNodeTile(world, 0.5, 0.5)?.distance).toBe(9);
  });

  it('shares one copy of the map across snapshots of a world', () => {
    const world = createSimulationWorld(generateWorldMap(12345), 12345);

    expect(createWorldSnapshot(world, 1, 0.1).map).toBe(createWorldSnapshot(world, 2, 0.2).map);
  });

  it('brings a newcomer when the living fall below the floor, at most once a minute, and only when asked', () => {
    const world = createSimulationWorld(generateWorldMap(12345), 12345);
    createPopulation(world, 2, 12345);
    for (const eid of world.entityIds.values()) Lifecycle.state[eid] = LIFECYCLE_STATES.indexOf('dead');

    const off = createSimulationRunner(world, createSimulationClock());
    for (let i = 0; i < 10; i++) tickSimulation(off);
    expect(world.entityIds.size).toBe(2);

    const runner = createSimulationRunner(world, off.clock, { population: true });
    for (let i = 0; i < 10 * 61; i++) tickSimulation(runner);

    const arrivals = world.log.filter((event) => event.type === 'character.arrived');
    expect(populationDefaults).toEqual({ floor: 20, arrivalSeconds: 60 });
    expect(arrivals.map((event) => event.participants[0])).toEqual(['character-0003', 'character-0004']);
    expect(arrivals[0]).toMatchObject({ payload: { reason: 'population_floor', living: 0, floor: 20 } });
    expect(arrivals[1].elapsedSeconds - arrivals[0].elapsedSeconds).toBeCloseTo(60, 5);
    expect(Lifecycle.ageSeconds[world.entityIds.get('character-0004')!]).toBeLessThan(1);
    expect(chronicleSince(world, 1).entries.map((entry) => entry.summary)).toContain('character-0003 arrived in the world');

    const { world: restored } = restorePersistedWorld(structuredClone(capturePersistedWorld(world, runner.clock, world.seed)));
    expect(restored.population.lastArrivalAt).toBe(world.population.lastArrivalAt);
    expect(restored.entityIds.has('character-0004')).toBe(true);
  });

  it('appends the arrival to the catalogs and upgrades a version 27 save with no arrival yet', () => {
    expect(SIMULATION_LOG_TYPES.slice(18, 22)).toEqual([
      'character.arrived',
      'character.created',
      'character.removed',
      'director.configured',
    ]);
    expect(ARRIVAL_REASONS).toEqual(['population_floor', 'join_queue']);
    expect(PERSISTED_WORLD_VERSION).toBeGreaterThanOrEqual(28);

    const world = createSimulationWorld(generateWorldMap(7), 7);
    createPopulation(world, 2, 7);
    const current = capturePersistedWorld(world, createSimulationClock(), 7);
    const older = structuredClone(current) as unknown as Record<string, unknown>;
    older.version = 27;
    delete older.population;

    expect(upgradePersistedWorld(older as unknown as Parameters<typeof upgradePersistedWorld>[0])).toEqual(current);
  });
});

// Milestone 12 Feedback. Bodies leave after corpseSeconds; stacks vanish
// with them. Death still leaves the body until that timer.
describe('milestone 12 feedback behaviour', () => {
  it('decays a corpse after the tuned wait and upgrades a version 28 save with diedAt', () => {
    expect(PERSISTED_WORLD_VERSION).toBeGreaterThanOrEqual(30);
    expect(SIMULATION_LOG_TYPES).toContain('character.decayed');

    const world = createSimulationWorld(generateWorldMap(7), 7);
    createPopulation(world, 1, 7);
    const current = capturePersistedWorld(world, createSimulationClock(), 7);
    const older = structuredClone(current) as unknown as Record<string, unknown>;
    older.version = 28;
    for (const entity of older.entities as Record<string, unknown>[]) {
      delete entity.diedAt;
    }

    const upgraded = upgradePersistedWorld(older as unknown as Parameters<typeof upgradePersistedWorld>[0]);
    expect(upgraded).toEqual(current);
    expect(upgraded.entities[0]?.diedAt).toBeNull();
  });
});

// Milestone 14 Corpse rites. Burn in place with a thin pyre gathering.
describe('milestone 14 corpse rites', () => {
  it('appends burn and gatherings, and upgrades a version 31 save', () => {
    expect(ACTION_IDS.slice(17, 18)).toEqual(['burn']);
    expect(SIMULATION_LOG_TYPES.slice(22, 23)).toEqual(['character.burned']);
    expect(PERSISTED_WORLD_VERSION).toBeGreaterThanOrEqual(33);

    const world = createSimulationWorld(generateWorldMap(7), 7);
    createPopulation(world, 1, 7);
    const current = capturePersistedWorld(world, createSimulationClock(), 7);
    const older = structuredClone(current) as unknown as Record<string, unknown>;
    older.version = 31;
    delete older.gatherings;
    delete older.shelterOccupancy;
    for (const entity of older.entities as Record<string, unknown>[]) {
      const cooldowns = entity.cooldowns as Record<string, unknown>;
      delete cooldowns.burn;
    }

    const upgraded = upgradePersistedWorld(older as unknown as Parameters<typeof upgradePersistedWorld>[0]);
    expect(upgraded).toEqual(current);
    expect(upgraded.entities[0]?.cooldowns.burn).toBe(0);
    expect(upgraded.gatherings).toEqual([]);
  });
});

// Milestone 15 Shelter. Camp-adjacent sleep spots with occupancy.
describe('milestone 15 shelter', () => {
  it('claims a shelter for rest, upgrades a version 33 save, and restores occupancy', () => {
    expect(PERSISTED_WORLD_VERSION).toBeGreaterThanOrEqual(35);

    const map = createWorldMap(16, 16, 'grass');
    map.tiles[1 * 16 + 1] = TERRAIN_TYPES.indexOf('camp');
    const world = createSimulationWorld(map, 15);
    placeGeneratedShelters(world);
    const spot = [...world.shelters][0]!;
    const eid = createCharacter(world, {
      id: 'resting-one',
      x: (spot % map.width) + 0.5,
      y: Math.floor(spot / map.width) + 0.5,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'wanderer',
    });
    Needs.hunger[eid] = 0.1;
    Needs.thirst[eid] = 0.1;
    Needs.fatigue[eid] = 0.85;
    Personality.curiosity[eid] = 0;
    Action.elapsed[eid] = 0;
    updateActions(world, 0.1);

    expect(ACTION_IDS[Action.kind[eid]]).toBe('rest');
    expect([...world.shelterOccupancy.values()]).toEqual(['resting-one']);

    const current = capturePersistedWorld(world, createSimulationClock(), 15);
    const older = structuredClone(current) as unknown as Record<string, unknown>;
    older.version = 33;
    delete older.shelterOccupancy;

    const upgraded = upgradePersistedWorld(older as unknown as Parameters<typeof upgradePersistedWorld>[0]);
    expect(upgraded.version).toBe(PERSISTED_WORLD_VERSION);
    expect(upgraded.shelterOccupancy).toEqual([]);

    const withOccupancy = {
      ...current,
      shelterOccupancy: current.shelterOccupancy,
    };
    const restored = restorePersistedWorld(withOccupancy).world;
    expect([...restored.shelterOccupancy.values()]).toEqual(['resting-one']);
    expect(createWorldSnapshot(restored, 0, 0).shelters.length).toBe(36);
  });
});

// Milestone 16 close-out. Small quests are local errands that finish on the
// real action, pay renown and one item, stay quiet in the feed, and survive a
// save. An expedition hides the villager and returns with a saved tale.
// The detailed cases are in `quests/quests.test.ts`.
describe('milestone 16 quest tiers', () => {
  it('adds the small quest kinds, the expedition, and the effect kinds', () => {
    expect(QUEST_KINDS).toEqual(['journey', 'greet', 'explore', 'visit', 'expedition']);
    expect(QUEST_ABANDON_REASONS).toEqual(['expired', 'died', 'target_lost']);
    expect(EFFECT_KINDS).toEqual(['blessed', 'burdened', 'shunned']);
    // The catalog is append-only; the original tales keep their place.
    expect(EXPEDITION_TALES.success.slice(0, 15)).toEqual(LEGACY_EXPEDITION_TALES.success);
    expect(EXPEDITION_TALES.failure.slice(0, 15)).toEqual(LEGACY_EXPEDITION_TALES.failure);
    expect(PERSISTED_WORLD_VERSION).toBeGreaterThanOrEqual(37);
  });

  it('hides an expedition and brings the villager back with a saved tale', () => {
    const world = createSimulationWorld(createWorldMap(12, 4, 'grass'), 12345);
    const eid = createCharacter(world, {
      id: 'ada', x: 1.5, y: 1.5, velocityX: 0, velocityY: 0,
      color: 0xffffff, sprite: 'wanderer', profession: 'worker',
    });
    Needs.hunger[eid] = 0.1;
    Needs.thirst[eid] = 0.1;
    Needs.fatigue[eid] = 0;
    for (const trait of PERSONALITY_TRAITS) Personality[trait][eid] = 0;

    expect(assignQuest(world, 'ada', 'expedition', { source: 'admin', id: 'ops' }).status).toBe('applied');
    expect(createWorldSnapshot(world, 0, 0).entities).toEqual([]);
    expect(inspectCharacter(world, 'ada')).toMatchObject({ away: true });

    const quest = world.quests.get('ada')!;
    world.elapsedSeconds = quest.expiresAt;
    updateQuests(world, 0.1);

    const plan = quest.expedition!;
    const outcome = plannedExpeditionOutcome(world.seed, quest.questId, expeditionSuccessChance(eid, plan));
    const tale = EXPEDITIONS[plan.id][outcome];
    expect(world.log.at(-1)).toMatchObject({ type: 'quest.completed', payload: { kind: 'expedition', outcome, tale } });
    expect(inspectCharacter(world, 'ada')?.away).toBe(false);
    expect(inspectCharacter(world, 'ada')?.effects.length).toBeGreaterThan(0);

    const restored = restorePersistedWorld(structuredClone(capturePersistedWorld(world, createSimulationClock(), world.seed))).world;
    expect(inspectCharacter(restored, 'ada')?.effects).toEqual(inspectCharacter(world, 'ada')?.effects);
  });

  it('sends a sociable character to greet a stranger and records the reward', () => {
    const world = createSimulationWorld(createWorldMap(30, 4, 'grass'), 12345);
    const place = (id: string, x: number, sociability: number) => {
      const eid = createCharacter(world, {
        id, x: x + 0.5, y: 1.5, velocityX: sociability > 0 ? 1 : 0, velocityY: 0,
        color: 0xffffff, sprite: 'wanderer', profession: 'worker',
      });
      Needs.hunger[eid] = 0.1;
      Needs.thirst[eid] = 0.1;
      Needs.fatigue[eid] = 0;
      for (const trait of PERSONALITY_TRAITS) Personality[trait][eid] = 0;
      Personality.sociability[eid] = sociability;
    };
    place('ada', 1, 0.9);
    place('bob', 9, 0);
    const runner = createSimulationRunner(world, createSimulationClock());

    for (let i = 0; i < 3000 && !world.log.some((event) => event.type === 'quest.completed'); i++) {
      tickSimulation(runner);
    }

    expect(world.log.filter((event) => event.type === 'quest.started')).toMatchObject([{ payload: { kind: 'greet', target: 'bob' } }]);
    expect(world.log.filter((event) => event.type === 'quest.completed')).toMatchObject([{ payload: { kind: 'greet', renown: 1 } }]);
    expect(world.renown.get('ada')).toBe(1);

    const restored = restorePersistedWorld(structuredClone(capturePersistedWorld(world, runner.clock, world.seed))).world;
    expect(restored.renown.get('ada')).toBe(1);
  });
});

// Circadian sleep close-out. The clock is derived from elapsedSeconds, which
// is already saved. Night gathers rest, slows hunger and thirst, and holds
// new quests. The detailed cases are in the circadian, action, need, and
// quest tests.
describe('circadian sleep', () => {
  it('starts at morning, reaches night, and restores the same phase', () => {
    expect(circadianAt(0).phase).toBe('dawn');
    expect(circadianAt(DAY_SECONDS).phase).toBe('night');
    expect(circadianAt(CYCLE_SECONDS).phase).toBe('dawn');
    expect(tuning.restNeedGainMultiplier).toBe(0.5);

    const world = createSimulationWorld(createWorldMap(8, 8, 'grass'), 12345);
    const clock = createSimulationClock();
    clock.elapsedSeconds = DAY_SECONDS + 30;
    world.elapsedSeconds = clock.elapsedSeconds;

    const restored = restorePersistedWorld(
      structuredClone(capturePersistedWorld(world, clock, world.seed)),
    );
    expect(restored.world.elapsedSeconds).toBe(DAY_SECONDS + 30);
    expect(circadianAt(restored.world.elapsedSeconds).phase).toBe('night');
  });

  it('sends a night sleeper to shelter and refuses a new quest until dawn', () => {
    const map = createWorldMap(16, 16, 'grass');
    map.tiles[1 * 16 + 1] = TERRAIN_TYPES.indexOf('camp');
    const world = createSimulationWorld(map, 3);
    placeGeneratedShelters(world);
    const spot = [...world.shelters][0]!;
    const eid = createCharacter(world, {
      id: 'nightowl',
      x: (spot % map.width) + 0.5,
      y: Math.floor(spot / map.width) + 0.5,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'wanderer',
    });
    Needs.hunger[eid] = 0.2;
    Needs.thirst[eid] = 0.2;
    Needs.fatigue[eid] = 0.5;
    Personality.curiosity[eid] = 0;
    Action.elapsed[eid] = 0;
    world.elapsedSeconds = DAY_SECONDS;

    updateActions(world, 0.1);
    expect(ACTION_IDS[Action.kind[eid]]).toBe('rest');

    const hunger = Needs.hunger[eid]!;
    Condition.resting[eid] = 1;
    updateNeeds(world, 10);
    const restedGain = Needs.hunger[eid]! - hunger;
    expect(restedGain).toBeCloseTo(tuning.hungerGainPerSecond * tuning.restNeedGainMultiplier * 10);

    expect(assignQuest(world, 'nightowl', 'explore', { source: 'admin', id: 'ops' })).toMatchObject({
      status: 'rejected',
      reason: 'night',
    });
  });
});

// Milestone 17 Social depth. Pairs store valence and trust, listeners keep
// beliefs, and a few choices read that state. The detailed cases are in
// `social/social.test.ts`. A later social rewrite must migrate this
// contract; it must not drop it quietly.
describe('milestone 17 social depth', () => {
  it('stores pair meaning, upgrades older pairs, and restores beliefs', () => {
    expect(PERSISTED_WORLD_VERSION).toBeGreaterThanOrEqual(39);

    const { world, left } = beside();
    Personality.sociability[left] = 1;
    updateActions(world, 0.1);
    Action.elapsed[left] = MIN_ACTION_SECONDS;
    updateActions(world, 0.1);

    expect([...world.relationships.values()][0]).toMatchObject({
      meetings: 1,
      valence: 0.05,
      trust: 0.52,
    });
    expect(inspectCharacter(world, 'left')?.relationships[0]).toMatchObject({
      otherId: 'right',
      valence: 0.05,
      trust: 0.52,
    });

    const current = capturePersistedWorld(world, createSimulationClock(), world.seed);
    const older = {
      ...structuredClone(current),
      version: 37 as const,
      relationships: current.relationships.map(({ valence: _valence, trust: _trust, ...record }) => record),
    };
    delete (older as { beliefs?: unknown }).beliefs;

    const upgraded = upgradePersistedWorld(older as unknown as Parameters<typeof upgradePersistedWorld>[0]);
    expect(upgraded.version).toBe(PERSISTED_WORLD_VERSION);
    expect(upgraded.relationships[0]).toMatchObject({ valence: 0, trust: 0.5 });
    expect(upgraded.beliefs).toEqual([]);

    rememberBelief(world, 'right', 'left', { hunger: 0.6, thirst: 0.1, fatigue: 0.1 }, 'told', 0, 'confide');
    const restored = restorePersistedWorld(structuredClone(capturePersistedWorld(world, createSimulationClock(), world.seed))).world;
    expect(inspectCharacter(restored, 'right')?.beliefs).toEqual(inspectCharacter(world, 'right')?.beliefs);
  });

  it('cools a pair on a bluff, and a give still writes the pair', () => {
    const { world, left } = beside();
    Personality.sociability[left] = 1;
    updateActions(world, 0.1);
    Action.elapsed[left] = MIN_ACTION_SECONDS;
    updateActions(world, 0.1);
    afterSocialBreak(left);
    Personality.sociability[left] = 0;
    Personality.honesty[left] = 0;
    Needs.hunger[left] = 0.2;
    updateActions(world, 0.1);
    Action.elapsed[left] = MIN_ACTION_SECONDS;
    updateActions(world, 0.1);

    expect(readActionOutcome(left)).toEqual({ action: 'bluff', result: 'completed' });
    expect([...world.relationships.values()][0]).toMatchObject({
      valence: 0.01,
      trust: 0.48,
    });

    const gift = beside();
    rememberMeeting(gift.world, 'left', 'right', 'met', 0);
    grantItem(gift.world, 'left', 'goods', 1);
    Action.kind[gift.left] = ACTION_IDS.indexOf('give');
    Action.target[gift.left] = 'right';
    Action.elapsed[gift.left] = MIN_ACTION_SECONDS;
    updateActions(gift.world, 0.1);

    expect(gift.world.relationships.get('left\tright')).toMatchObject({
      meetings: 2,
      valence: 0.05,
      trust: 0.54,
    });
  });

  it('reads valence, trust, and a kept belief when choosing', () => {
    const world = createSimulationWorld(createWorldMap(16, 8, 'grass'));
    const ada = createCharacter(world, {
      id: 'ada',
      x: 1.5,
      y: 2.5,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'wanderer',
    });
    createCharacter(world, {
      id: 'bea',
      x: 6.5,
      y: 2.5,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'wanderer',
    });
    createCharacter(world, {
      id: 'cy',
      x: 8.5,
      y: 3.5,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'wanderer',
    });
    Needs.hunger[ada] = 0.2;
    Needs.thirst[ada] = 0.2;
    Needs.fatigue[ada] = 0.2;
    Personality.curiosity[ada] = 0;
    Personality.industriousness[ada] = 0;
    Personality.loyalty[ada] = 1;
    Personality.sociability[ada] = 0;
    rememberMeeting(world, 'ada', 'bea', 'warm', 0);
    rememberMeeting(world, 'ada', 'cy', 'met', 0);
    rememberMeeting(world, 'ada', 'cy', 'met', 1);
    world.relationships.get('ada\tbea')!.valence = 0.2;
    world.relationships.get('ada\tcy')!.valence = 0.05;
    expect(companionRoute(world, ada, 'ada')?.id).toBe('bea');

    const keep = beside();
    rememberMeeting(keep.world, 'left', 'right', 'prior', 0);
    createCharacter(keep.world, {
      id: 'zed',
      x: 1.5,
      y: 2.5,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'wanderer',
    });
    rememberMeeting(keep.world, 'left', 'zed', 'prior-zed', 0);
    keep.world.relationships.get('left\tzed')!.trust = 0.8;
    keep.world.relationships.get('left\tright')!.trust = 0.5;
    Personality.loyalty[keep.left] = 1;
    Personality.sociability[keep.left] = 0;
    updateActions(keep.world, 0.1);
    expect(ACTION_IDS[Action.kind[keep.left]]).toBe('keep');
    expect(Action.target[keep.left]).toBe('zed');

    const care = beside();
    Personality.empathy[care.left] = 1;
    rememberMeeting(care.world, 'left', 'right', 'prior', 0);
    rememberBelief(care.world, 'left', 'right', { hunger: 0.6, thirst: 0.1, fatigue: 0.1 }, 'told', 0, 'confide');
    updateActions(care.world, 0.1);
    expect(ACTION_IDS[Action.kind[care.left]]).toBe('comfort');
    expect(Action.target[care.left]).toBe('right');
  });

  it('eases a comforted need, seeks company when alone, and tints speech from the pair', () => {
    const comfort = beside();
    Personality.empathy[comfort.left] = 1;
    Needs.hunger[comfort.right] = 0.6;
    updateActions(comfort.world, 0.1);
    expect(ACTION_IDS[Action.kind[comfort.left]]).toBe('comfort');
    const before = Needs.hunger[comfort.right]!;
    Needs.thirst[comfort.right] = 0.1;
    Needs.fatigue[comfort.right] = 0.1;
    Action.kind[comfort.right] = ACTION_IDS.indexOf('idle');
    Condition.eating[comfort.right] = 0;
    updateNeeds(comfort.world, 1);
    expect(Needs.hunger[comfort.right]).toBeLessThan(before);

    const lonely = createSimulationWorld(createWorldMap(16, 8, 'grass'));
    const seeker = createCharacter(lonely, {
      id: 'seeker',
      x: 1.5,
      y: 2.5,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'wanderer',
    });
    createCharacter(lonely, {
      id: 'near',
      x: 6.5,
      y: 2.5,
      velocityX: 0,
      velocityY: 0,
      color: 0xffffff,
      sprite: 'wanderer',
    });
    Needs.hunger[seeker] = 0.2;
    Needs.thirst[seeker] = 0.2;
    Needs.fatigue[seeker] = 0.2;
    Personality.curiosity[seeker] = 0;
    Personality.industriousness[seeker] = 0;
    Personality.sociability[seeker] = 1;
    Personality.loyalty[seeker] = 0;
    expect(companyRoute(lonely, seeker, 'seeker')?.id).toBe('near');

    const pair = beside();
    rememberMeeting(pair.world, 'left', 'right', 'log-0', 0);
    const greet = {
      eventId: 'log-1',
      type: 'character.greeted' as const,
      tick: 1,
      elapsedSeconds: 1,
      participants: ['left', 'right'],
      location: { x: 2.5, y: 2.5 },
      payload: { action: 'greet' as const, result: 'completed' as const, initiator: 'left' },
    };
    expect(chronicleEntryFromEvent(greet, { world: pair.world })?.tint).toBeUndefined();
    pair.world.relationships.get('left\tright')!.meetings = 4;
    expect(chronicleEntryFromEvent(greet, { world: pair.world })?.tint).toBe('warm');
    pair.world.relationships.get('left\tright')!.valence = -0.01;
    expect(chronicleEntryFromEvent(greet, { world: pair.world })?.tint).toBe('cool');
  });
});

// Milestone 18 economy depth. Logistics, corpse disposal and profession
// change are part of the world's contract.
describe('milestone 18 economy depth', () => {
  function village() {
    const map = createWorldMap(16, 6, 'grass');
    map.tiles[2 * 16 + 14] = TERRAIN_TYPES.indexOf('burial');
    map.tiles[5 * 16 + 0] = TERRAIN_TYPES.indexOf('camp');
    const world = createSimulationWorld(map, 1);
    const make = (id: string, x: number, profession: ProfessionId = 'worker') => {
      const eid = createCharacter(world, {
        id, x, y: 2.5, velocityX: 1, velocityY: 0, color: 0xffffff, sprite: 'wanderer', profession,
      });
      Needs.hunger[eid] = 0.2;
      Needs.thirst[eid] = 0.2;
      Needs.fatigue[eid] = 0.2;
      Personality.curiosity[eid] = 0;
      Personality.industriousness[eid] = 0;
      Personality.sociability[eid] = 0;
      Personality.empathy[eid] = 0;
      Personality.loyalty[eid] = 0;
      Personality.honesty[eid] = 0.5;
      Personality.greed[eid] = 0;
      return eid;
    };
    const die = (eid: number) => {
      Lifecycle.state[eid] = LIFECYCLE_STATES.indexOf('dead');
      Lifecycle.diedAt[eid] = world.elapsedSeconds;
    };
    return { world, make, die };
  }

  function run(world: SimulationWorld, seconds: number, done: () => boolean = () => false) {
    for (let i = 0; i < seconds * 10 && !done(); i++) {
      updateActions(world, 0.1);
      updateMovement(world, 0.1);
    }
  }

  const roundTrip = (world: SimulationWorld) =>
    restorePersistedWorld(structuredClone(capturePersistedWorld(world, createSimulationClock(), world.seed))).world;

  it('keeps the economy catalogs and upgrades a version 39 world', () => {
    expect(PERSISTED_WORLD_VERSION).toBeGreaterThanOrEqual(42);
    expect(ITEM_IDS.slice(0, 3)).toEqual(['goods', 'material', 'food']);
    expect(ACTION_IDS.slice(18, 21)).toEqual(['loot', 'haul', 'bury']);
    expect(TERRAIN_TYPES.slice(0, 7)).toEqual(['grass', 'dirt', 'water', 'rock', 'camp', 'shelter', 'burial']);
    const burned = SIMULATION_LOG_TYPES.indexOf('character.burned');
    expect(SIMULATION_LOG_TYPES.slice(burned, burned + 4)).toEqual([
      'character.burned', 'character.hauled', 'character.buried', 'character.professionChanged',
    ]);
    expect(generateWorldMap(12345).tiles.filter((tile) => tile === TERRAIN_TYPES.indexOf('burial'))).toHaveLength(16);

    const { world, make } = village();
    make('ada', 2.5);
    grantItem(world, 'ada', 'food', 2);
    const older = structuredClone(capturePersistedWorld(world, createSimulationClock(), world.seed)) as unknown as Record<string, unknown>;
    older.version = 39;
    delete older.hauling;
    delete older.otherPractice;
    const olderMap = older.map as { tiles: number[] };
    olderMap.tiles = olderMap.tiles.map((tile) => tile === TERRAIN_TYPES.indexOf('burial') ? TERRAIN_TYPES.indexOf('grass') : tile);
    for (const entity of older.entities as Array<{ cooldowns: Record<string, number> }>) {
      delete entity.cooldowns.loot;
      delete entity.cooldowns.haul;
      delete entity.cooldowns.bury;
    }

    const upgraded = upgradePersistedWorld(older as unknown as Parameters<typeof upgradePersistedWorld>[0]);
    expect(upgraded.version).toBe(PERSISTED_WORLD_VERSION);
    expect(upgraded.hauling).toEqual([]);
    expect(upgraded.otherPractice).toEqual([]);
    expect(upgraded.map.tiles).toContain(TERRAIN_TYPES.indexOf('burial'));
    const restored = restorePersistedWorld(upgraded).world;
    expect(heldQuantity(restored, 'ada', 'food')).toBe(2);
    expect(economyViolations(restored)).toEqual([]);
  });

  it('walks to a known living holder of a named item and buys food', () => {
    const { world, make, die } = village();
    const buyer = make('buyer', 1.5);
    const stranger = make('stranger', 3.5);
    const seller = make('seller', 8.5);
    const dead = make('dead', 2.5);
    die(dead);
    Personality.greed[buyer] = 1;
    grantItem(world, 'buyer', 'goods', FOOD_PRICE);
    grantItem(world, 'stranger', 'food', 1);
    grantItem(world, 'seller', 'food', 1);
    grantItem(world, 'dead', 'food', 1);
    rememberMeeting(world, 'buyer', 'seller', 'met', 0);
    rememberMeeting(world, 'buyer', 'dead', 'met-dead', 0);

    expect(stackRoute(world, buyer, 'buyer', 'food', { knownOnly: true, livingOnly: true })?.id).toBe('seller');
    expect(stackRoute(world, buyer, 'buyer', 'material')).toBeUndefined();

    removeCharacter(world, 'dead');
    Position.y[stranger] = 5.5;
    run(world, 30, () => heldQuantity(world, 'buyer', 'food') > 0);

    expect(heldQuantity(world, 'buyer', 'food')).toBe(1);
    expect(heldQuantity(world, 'buyer', 'goods')).toBe(0);
    expect(heldQuantity(world, 'seller', 'food')).toBe(0);
    expect(world.log.some((event) => event.type === 'item.traded')).toBe(true);
    expect(economyViolations(world)).toEqual([]);
  });

  it('loots one unit from a body and leaves the rest until the body is burned', () => {
    const { world, make, die } = village();
    const taker = make('taker', 2.5);
    const dead = make('bod', 3.5);
    die(dead);
    Personality.greed[taker] = 1;
    grantItem(world, 'bod', 'goods', 2);
    grantItem(world, 'bod', 'material', 1);

    run(world, 10, () => heldQuantity(world, 'taker', 'goods') > 0);

    expect(heldQuantity(world, 'taker', 'goods')).toBe(1);
    expect(heldQuantity(world, 'bod', 'goods')).toBe(1);
    expect(heldQuantity(world, 'bod', 'material')).toBe(1);
    expect(world.relationships.size).toBe(0);

    const restored = roundTrip(world);
    expect(heldQuantity(restored, 'bod', 'goods')).toBe(1);
    const host = restored.entityIds.get('taker')!;
    expect(recordBurning(restored, host, 'taker', 'bod')).toBeDefined();
    expect(restored.entityIds.has('bod')).toBe(false);
    expect(restored.inventories.has('bod')).toBe(false);
    expect(heldQuantity(restored, 'taker', 'goods')).toBe(1);
    expect(economyViolations(restored)).toEqual([]);
  });

  it('reserves a carried body across a save and buries it with its remaining stacks', () => {
    const { world, make, die } = village();
    const hauler = make('ada', 2.5);
    const dead = make('bod', 3.5);
    die(dead);
    Personality.industriousness[hauler] = 1;
    grantItem(world, 'bod', 'material', 2);

    run(world, 10, () => world.hauling.has('ada'));
    expect(carriedCorpseId(world, 'ada')).toBe('bod');

    const restored = roundTrip(world);
    expect(carriedCorpseId(restored, 'ada')).toBe('bod');
    expect(heldQuantity(restored, 'bod', 'material')).toBe(2);
    const carrier = restored.entityIds.get('ada')!;
    expect(recordBurning(restored, carrier, 'ada', 'bod')).toBeUndefined();
    expect(lootRoute(restored, carrier, 'ada')).toBeUndefined();

    run(restored, 40, () => !restored.entityIds.has('bod'));
    expect(restored.entityIds.has('bod')).toBe(false);
    expect(restored.inventories.has('bod')).toBe(false);
    expect(restored.hauling.size).toBe(0);
    expect(heldQuantity(restored, 'ada', 'material')).toBe(0);
    expect(restored.log.some((event) => event.type === 'character.buried')).toBe(true);
    expect(economyViolations(restored)).toEqual([]);
  });

  it('drops a carried body when its hauler is removed, and burns when empathy wins', () => {
    const { world, make, die } = village();
    make('ada', 2.5);
    const mourner = make('cora', 3.5);
    const dead = make('bod', 2.5);
    die(dead);
    Personality.empathy[mourner] = 1;
    Personality.industriousness[mourner] = 0.2;

    startHaul(world, 'ada', 'bod');
    removeCharacter(world, 'ada');
    expect(world.hauling.size).toBe(0);
    expect(world.entityIds.has('bod')).toBe(true);

    updateActions(world, 0.1);
    expect(ACTION_IDS[Action.kind[mourner]]).toBe('burn');
  });

  it('changes profession after repeated work at another job and resets practice', () => {
    const { world, make } = village();
    const ada = make('ada', 0.5, 'gatherer');
    Position.y[ada] = 5.5;
    Profession.practice[ada] = SKILLED_AT;

    for (let i = 0; i < 4; i++) recordActionEnding(world, ada, 'ada', 'work', 'completed');
    recordActionEnding(world, ada, 'ada', 'work', 'interrupted');
    expect(Profession.id[ada]).toBe('gatherer');

    const restored = roundTrip(world);
    const again = restored.entityIds.get('ada')!;
    expect(inspectCharacter(restored, 'ada')?.otherPractice).toEqual([{ profession: 'worker', count: 4 }]);
    recordActionEnding(restored, again, 'ada', 'work', 'completed');

    expect(Profession.id[again]).toBe('worker');
    expect(Profession.practice[again]).toBe(0);
    expect(inspectCharacter(restored, 'ada')?.otherPractice).toEqual([]);
    expect(restored.log.filter((event) => event.type === 'character.professionChanged')).toMatchObject([
      { participants: ['ada'], payload: { from: 'gatherer', to: 'worker' } },
    ]);
    expect(economyViolations(restored)).toEqual([]);
  });
  it('keeps a carrier from leaving on an expedition before the burial', () => {
    const { world, make, die } = village();
    const ada = make('ada', 2.5);
    const dead = make('bod', 2.5);
    die(dead);
    Personality.ambition[ada] = 1;
    startHaul(world, 'ada', 'bod');

    world.tick = 0;
    updateQuests(world, 0.1);
    expect(isAway(world, 'ada')).toBe(false);
    expect(carriedCorpseId(world, 'ada')).toBe('bod');

    expect(assignQuest(world, 'ada', 'expedition', { source: 'admin', id: 'ops' }).status).toBe('applied');
    expect(isAway(world, 'ada')).toBe(true);
    expect(world.hauling.size).toBe(0);
    expect(world.entityIds.has('bod')).toBe(true);
  });
});

// Milestone 19 close-out. Named expeditions pay the tale's reward, choice
// reads more than the Milestone 16 gates, and a success unlocks the next
// expedition only for that villager. Detailed cases stay in the expedition tests.
describe('milestone 19 quest depth', () => {
  const admin = { source: 'admin', id: 'ops' } as const;

  function villager(world: SimulationWorld, id: string, x: number) {
    const eid = createCharacter(world, {
      id, x, y: 1.5, velocityX: 0, velocityY: 0,
      color: 0xffffff, sprite: 'wanderer', profession: 'gatherer',
    });
    Needs.hunger[eid] = 0.1;
    Needs.thirst[eid] = 0.1;
    Needs.fatigue[eid] = 0;
    for (const trait of PERSONALITY_TRAITS) Personality[trait][eid] = 0.5;
    return eid;
  }

  function finish(world: SimulationWorld, id: string) {
    world.elapsedSeconds = world.quests.get(id)!.expiresAt;
    updateQuests(world, 0.1);
    world.elapsedSeconds = 0;
    world.questCooldowns.delete(id);
  }

  it('keeps named expeditions, difficulty rules, and save format 44', () => {
    expect(PERSISTED_WORLD_VERSION).toBeGreaterThanOrEqual(44);
    expect(EXPEDITION_IDS.length).toBeGreaterThanOrEqual(16);
    expect(EXPEDITION_IDS).toContain('old_mine');
    expect(EXPEDITION_IDS).toContain('collapsed_shaft');
    expect(expeditionRewards('old_mine', 'medium')).toEqual([{ item: 'material', quantity: 4 }]);
    expect(EXPEDITION_DIFFICULTY_RULES.easy.successChance).toBeGreaterThan(EXPEDITION_DIFFICULTY_RULES.medium.successChance);
    expect(EXPEDITION_DIFFICULTY_RULES.medium.successChance).toBeGreaterThan(EXPEDITION_DIFFICULTY_RULES.hard.successChance);
    expect(expeditionWeights(0).personality).toBeGreaterThan(expeditionWeights(0).experience);
    expect(expeditionWeights(4).experience).toBeGreaterThan(expeditionWeights(4).personality);
  });

  it('returns the saved tale, the difficulty, and that tale reward', () => {
    const world = createSimulationWorld(createWorldMap(12, 4, 'grass'), 12345);
    villager(world, 'ada', 1.5);
    expect(assignQuest(world, 'ada', 'expedition', admin, { id: 'old_mine', successChance: 1 }).status).toBe('applied');
    const quest = world.quests.get('ada')!;
    finish(world, 'ada');

    expect(world.log.at(-1)).toMatchObject({
      type: 'quest.completed',
      payload: {
        outcome: 'success',
        tale: 'mine_mapped',
        expedition: { id: 'old_mine', difficulty: 'medium' },
        expeditionResult: { rewards: [{ item: 'material', quantity: 4 }] },
      },
    });
    expect(heldQuantity(world, 'ada', 'material')).toBe(4);
    expect(chronicleEntryFromEvent(world.log.at(-1)!, { world })?.summary).toContain('mapping the old mine');

    const restored = restorePersistedWorld(structuredClone(capturePersistedWorld(world, createSimulationClock(), world.seed))).world;
    expect(restored.expeditionHistory.get('ada')?.completed).toEqual(['old_mine']);
    expect(inspectCharacter(restored, 'ada')?.details.requiredExpedition).toBe('collapsed_shaft');
    expect(quest.expedition?.id).toBe('old_mine');
  });

  it('requires the follow-on only for the villager who succeeded, and keeps it after a failure', () => {
    const world = createSimulationWorld(createWorldMap(12, 4, 'grass'), 12345);
    const ada = villager(world, 'ada', 1.5);

    expect(assignQuest(world, 'ada', 'expedition', admin, { id: 'collapsed_shaft', successChance: 1 }).status).toBe('applied');
    finish(world, 'ada');
    expect(requiredExpedition(world.expeditionHistory.get('ada')!.completed)).toBeUndefined();

    expect(assignQuest(world, 'ada', 'expedition', admin, { id: 'old_mine', successChance: 1 }).status).toBe('applied');
    finish(world, 'ada');
    expect(chooseExpedition(world, ada, 'ada')).not.toBe('collapsed_shaft');

    const again = createSimulationWorld(createWorldMap(12, 4, 'grass'), 7);
    const miner = villager(again, 'ada', 1.5);
    villager(again, 'bob', 3.5);
    expect(assignQuest(again, 'ada', 'expedition', admin, { id: 'old_mine', successChance: 1 }).status).toBe('applied');
    finish(again, 'ada');
    expect(chooseExpedition(again, miner, 'ada')).toBe('collapsed_shaft');
    expect(chooseExpedition(again, again.entityIds.get('bob')!, 'bob')).not.toBe('collapsed_shaft');

    expect(assignQuest(again, 'ada', 'expedition', admin, { id: 'dragon', successChance: 1 }).status).toBe('applied');
    finish(again, 'ada');
    expect(chooseExpedition(again, miner, 'ada')).toBe('collapsed_shaft');

    expect(assignQuest(again, 'ada', 'expedition', admin, { id: 'collapsed_shaft', successChance: 0 }).status).toBe('applied');
    finish(again, 'ada');
    expect(chooseExpedition(again, miner, 'ada')).toBe('collapsed_shaft');
  });
});
