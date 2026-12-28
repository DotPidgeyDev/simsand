import { describe, expect, it } from 'vitest';

import {
  EXPEDITIONS,
  EXPEDITION_CATALOG,
  GENERAL_EXPEDITION_ARRIVAL_MESSAGES,
  EXPEDITION_DIFFICULTIES,
  EXPEDITION_DIFFICULTY_RULES,
  EXPEDITION_IDS,
  EXPEDITION_TALES,
  ITEM_IDS,
  expeditionCatalogError,
  requiredExpedition,
  expressionLineFor,
  isExpressionEntry,
  isInventoryStacks,
  LIFECYCLE_STATES,
  PERSONALITY_TRAITS,
} from '@simsand/shared';
import type { ExpeditionAssignment, ExpeditionCatalogEntry, ExpeditionId } from '@simsand/shared';

import { executeCommand } from '../commands/execute-command.js';
import { Lifecycle } from '../components/lifecycle.js';
import { Needs } from '../components/needs.js';
import { Personality } from '../components/personality.js';
import { Profession } from '../components/profession.js';
import { createSimulationClock } from '../core/clock.js';
import { createWorldMap } from '../core/map.js';
import { capturePersistedWorld, restorePersistedWorld, upgradePersistedWorld } from '../core/persistence.js';
import { createSimulationWorld } from '../core/world.js';
import type { SimulationWorld } from '../core/world.js';
import { grantItem, heldQuantity, inventoryFor } from '../economy/inventory.js';
import { createCharacter } from '../entities/create-character.js';
import { removeCharacter } from '../entities/remove-character.js';
import { inspectCharacter } from '../inspection/inspect-character.js';
import { chronicleEntryFromEvent, chronicleSince } from '../storytelling/chronicle.js';
import { chooseExpedition, expeditionScore, expeditionWeights } from './expeditions/choice.js';
import { assignQuest, expeditionOutcome, expeditionTale, updateQuests } from './quests.js';

const ADMIN = { source: 'admin', id: 'ops' } as const;

function setup(seed = 12345): { world: SimulationWorld; eid: number } {
  const world = createSimulationWorld(createWorldMap(30, 4, 'grass'), seed);
  const eid = createCharacter(world, {
    id: 'ada', x: 1.5, y: 1.5, velocityX: 0, velocityY: 0,
    color: 0xffffff, sprite: 'wanderer', profession: 'worker',
  });

  Needs.hunger[eid] = 0.1;
  Needs.thirst[eid] = 0.1;
  Needs.fatigue[eid] = 0;
  for (const trait of PERSONALITY_TRAITS) Personality[trait][eid] = 0.5;

  return { world, eid };
}

function send(world: SimulationWorld, custom?: ExpeditionAssignment) {
  const result = assignQuest(world, 'ada', 'expedition', ADMIN, custom);

  if (result.status !== 'applied') throw new Error(result.message);

  return result.quest;
}

function finish(world: SimulationWorld) {
  world.elapsedSeconds = world.quests.get('ada')!.expiresAt;
  updateQuests(world, 0.1);
  const event = world.log.filter((entry) => entry.type === 'quest.completed').at(-1)!;

  if (event.type !== 'quest.completed') throw new Error('No return');

  return event;
}

// Several returns in one test would otherwise walk the clock into dusk.
function readyAgain(world: SimulationWorld, characterId = 'ada') {
  world.elapsedSeconds = 0;
  world.questCooldowns.delete(characterId);
}

describe('milestone 19 quest depth', () => {
  it('gives every existing tale to exactly one expedition', () => {
    expect(EXPEDITION_IDS.map((id) => EXPEDITIONS[id].success).sort()).toEqual([...EXPEDITION_TALES.success].sort());
    expect(EXPEDITION_IDS.map((id) => EXPEDITIONS[id].failure).sort()).toEqual([...EXPEDITION_TALES.failure].sort());

    for (const difficulty of EXPEDITION_DIFFICULTIES) {
      const rewards = new Set(
        EXPEDITION_IDS
          .filter((id) => EXPEDITIONS[id].difficulty === difficulty)
          .map((id) => {
            const { world } = setup();
            return JSON.stringify(send(world, { id }).expedition!.rewards);
          }),
      );
      expect(rewards.size).toBeGreaterThan(1);
    }
  });

  it('raises risk, reward, duration and loss with difficulty', () => {
    const [easy, medium, hard] = EXPEDITION_DIFFICULTIES.map((difficulty) => EXPEDITION_DIFFICULTY_RULES[difficulty]);

    expect(easy!.successChance).toBeGreaterThan(medium!.successChance);
    expect(medium!.successChance).toBeGreaterThan(hard!.successChance);
    expect(easy!.renown).toBeLessThan(medium!.renown);
    expect(medium!.renown).toBeLessThan(hard!.renown);

    const totals: number[] = [];

    for (const difficulty of EXPEDITION_DIFFICULTIES) {
      const rules = EXPEDITION_DIFFICULTY_RULES[difficulty];
      const won = setup().world;
      const quest = send(won, { id: 'dragon', difficulty, successChance: 1 });

      expect(quest.expiresAt - quest.startedAt).toBeGreaterThanOrEqual(rules.minSeconds);
      expect(quest.expiresAt - quest.startedAt).toBeLessThanOrEqual(rules.maxSeconds);
      finish(won);
      totals.push(inventoryFor(won, 'ada').reduce((sum, stack) => sum + stack.quantity, 0));
      expect(won.renown.get('ada')).toBe(rules.renown);

      const lost = setup().world;
      grantItem(lost, 'ada', 'food', 4);
      send(lost, { id: 'dragon', difficulty, successChance: 0 });
      const event = finish(lost);

      expect(heldQuantity(lost, 'ada', 'food')).toBe(4 - Math.round(4 * rules.failureLoss));
      expect(event.payload.tale).toBe('dragon_trail_lost');
      expect(event.payload.expeditionResult?.lost).toEqual([{ item: 'food', quantity: Math.round(4 * rules.failureLoss) }]);
    }

    expect(totals).toEqual([2, 4, 6]);
  });

  it('keeps the departure, saved quest, inspection, return and chronicle in agreement', () => {
    const { world } = setup();
    const cursor = world.nextLogId;
    const quest = send(world, { id: 'old_mine', successChance: 1 });

    expect(inspectCharacter(world, 'ada')?.quest?.expedition).toEqual(quest.expedition);
    expect(world.log.at(-1)).toMatchObject({
      type: 'quest.started',
      payload: { expedition: { id: 'old_mine', difficulty: 'medium' }, expeditionPlan: quest.expedition },
    });

    const restored = restorePersistedWorld(structuredClone(capturePersistedWorld(world, createSimulationClock(), world.seed))).world;
    const event = finish(restored);

    expect(event.payload).toMatchObject({
      outcome: 'success',
      tale: 'mine_mapped',
      expedition: { id: 'old_mine', difficulty: 'medium' },
      expeditionResult: { rewards: [{ item: 'material', quantity: 4 }], lost: [] },
    });
    expect(heldQuantity(restored, 'ada', 'material')).toBe(4);
    expect(chronicleSince(restored, cursor).entries.map((entry) => entry.summary)).toEqual([
      'ada left the village on a medium expedition to map the old mine, sent by admin ops',
      'ada returned after mapping the old mine the surveyors had lost, with 4 material, and is blessed (medium expedition, renown 2)',
    ]);

    const again = restorePersistedWorld(structuredClone(capturePersistedWorld(restored, createSimulationClock(), restored.seed))).world;
    expect(inspectCharacter(again, 'ada')?.expeditionHistory).toMatchObject({
      successes: 1,
      failures: 0,
      recent: [{ id: 'old_mine', difficulty: 'medium', outcome: 'success', tale: 'mine_mapped' }],
    });

    removeCharacter(again, 'ada');
    expect(again.expeditionHistory.has('ada')).toBe(false);
  });

  it('unlocks a follow-on only for the villager who succeeded, and retries it after a failure', () => {
    const { world, eid } = setup();

    expect(chooseExpedition(world, eid, 'ada')).not.toBe('collapsed_shaft');
    expect(assignQuest(world, 'ada', 'expedition', ADMIN, { id: 'collapsed_shaft', successChance: 1 }).status).toBe('applied');
    finish(world);
    readyAgain(world);
    expect(world.expeditionHistory.get('ada')?.completed).toEqual(['collapsed_shaft']);

    send(world, { id: 'old_mine', successChance: 1 });
    finish(world);
    readyAgain(world);
    expect(requiredExpedition(world.expeditionHistory.get('ada')!.completed)).toBeUndefined();

    const again = setup();
    send(again.world, { id: 'old_mine', successChance: 1 });
    finish(again.world);
    readyAgain(again.world);
    const other = createCharacter(again.world, {
      id: 'bob', x: 2.5, y: 1.5, velocityX: 0, velocityY: 0,
      color: 0xffffff, sprite: 'wanderer', profession: 'gatherer',
    });

    expect(chooseExpedition(again.world, again.eid, 'ada')).toBe('collapsed_shaft');
    expect(chooseExpedition(again.world, other, 'bob')).not.toBe('collapsed_shaft');
    expect(inspectCharacter(again.world, 'ada')?.details.requiredExpedition).toBe('collapsed_shaft');
    expect(inspectCharacter(again.world, 'bob')?.details.requiredExpedition).toBeNull();

    expect(assignQuest(again.world, 'ada', 'expedition', ADMIN, { id: 'dragon', successChance: 1 }).status).toBe('applied');
    finish(again.world);
    readyAgain(again.world);
    expect(chooseExpedition(again.world, again.eid, 'ada')).toBe('collapsed_shaft');

    send(again.world, { id: 'collapsed_shaft', successChance: 0 });
    finish(again.world);
    readyAgain(again.world);
    expect(again.world.expeditionHistory.get('ada')?.completed).toEqual(['old_mine', 'dragon']);
    expect(chooseExpedition(again.world, again.eid, 'ada')).toBe('collapsed_shaft');

    send(again.world, { id: 'collapsed_shaft', successChance: 1 });
    finish(again.world);
    readyAgain(again.world);
    expect(requiredExpedition(again.world.expeditionHistory.get('ada')!.completed)).toBeUndefined();
    expect(chooseExpedition(again.world, again.eid, 'ada')).not.toBe('collapsed_shaft');

    const saved = capturePersistedWorld(again.world, createSimulationClock(), again.world.seed);
    const restored = restorePersistedWorld(structuredClone(saved)).world;
    expect(restored.expeditionHistory.get('ada')?.completed).toEqual(['old_mine', 'dragon', 'collapsed_shaft']);

    const older = structuredClone(saved) as unknown as Record<string, unknown>;
    older.version = 43;
    for (const entry of older.expeditionHistory as Array<Record<string, unknown>>) delete entry.completed;
    const upgraded = upgradePersistedWorld(older as unknown as Parameters<typeof upgradePersistedWorld>[0]);
    expect(upgraded.version).toBe(44);
    expect(upgraded.expeditionHistory.find((entry) => entry.characterId === 'ada')?.completed).toEqual(
      expect.arrayContaining(['old_mine', 'collapsed_shaft', 'dragon']),
    );
  });

  it('keeps a required follow-on waiting when the away cap is full, and still lets an assignment send it', () => {
    const { world, eid } = setup();
    Personality.ambition[eid] = 1;
    const bob = createCharacter(world, {
      id: 'bob', x: 2.5, y: 1.5, velocityX: 0, velocityY: 0,
      color: 0xffffff, sprite: 'wanderer', profession: 'gatherer',
    });
    for (const trait of PERSONALITY_TRAITS) Personality[trait][bob] = 0.2;
    Needs.hunger[bob] = 0.1;
    Needs.thirst[bob] = 0.1;
    Needs.fatigue[bob] = 0;

    send(world, { id: 'old_mine', successChance: 1 });
    finish(world);
    readyAgain(world);
    expect(chooseExpedition(world, eid, 'ada')).toBe('collapsed_shaft');

    expect(assignQuest(world, 'bob', 'expedition', ADMIN, { id: 'dragon' }).status).toBe('applied');
    Personality.sociability[eid] = 0.2;
    Personality.curiosity[eid] = 0.2;
    world.tick = 0;
    updateQuests(world, 0.1);

    expect(world.quests.get('ada')).toBeUndefined();
    expect(assignQuest(world, 'ada', 'expedition', ADMIN, { id: 'collapsed_shaft' }).status).toBe('applied');
    expect(world.quests.get('ada')?.expedition?.id).toBe('collapsed_shaft');
  });

  it('lets personality lead early choices and experience lead later ones', () => {
    const early = expeditionWeights(0);
    const mature = expeditionWeights(4);

    expect(early.personality).toBeGreaterThan(Math.max(early.experience, early.inventory, early.profession));
    expect(mature.experience).toBeGreaterThan(mature.inventory);
    expect(mature.inventory).toBeGreaterThan(mature.profession);
    expect(mature.profession).toBeGreaterThan(mature.personality);

    const { world, eid } = setup();

    for (const trait of PERSONALITY_TRAITS) Personality[trait][eid] = 0;
    Personality.curiosity[eid] = 1;
    Personality.empathy[eid] = 1;
    const caring = chooseExpedition(world, eid, 'ada');

    expect(['witch_cat', 'millers']).toContain(caring);

    for (const trait of PERSONALITY_TRAITS) Personality[trait][eid] = 0;
    Personality.courage[eid] = 1;
    Personality.aggression[eid] = 1;
    expect(chooseExpedition(world, eid, 'ada')).toBe('dragon');

    world.renown.set('ada', 4);
    const before = expeditionScore(world, eid, 'ada', 'dragon');
    send(world, { id: 'dragon', successChance: 1 });
    finish(world);
    expect(expeditionScore(world, eid, 'ada', 'dragon')).toBeLessThan(before);
    expect(chooseExpedition(world, eid, 'ada')).not.toBe('dragon');
  });

  it('favours rewards the villager lacks and expeditions matching their profession', () => {
    const { world, eid } = setup();
    const mine = expeditionScore(world, eid, 'ada', 'old_mine');
    const grain = expeditionScore(world, eid, 'ada', 'winter_grain');

    grantItem(world, 'ada', 'material', 5);
    expect(expeditionScore(world, eid, 'ada', 'old_mine')).toBeLessThan(mine);
    expect(expeditionScore(world, eid, 'ada', 'winter_grain')).toBe(grain);

    world.renown.set('ada', 4);
    Profession.id[eid] = 'worker';
    const unsuited = expeditionScore(world, eid, 'ada', 'old_mine');
    Profession.id[eid] = 'gatherer';
    Profession.practice[eid] = 0;
    const suited = expeditionScore(world, eid, 'ada', 'old_mine');
    Profession.practice[eid] = 10;
    const skilled = expeditionScore(world, eid, 'ada', 'old_mine');

    expect(suited).toBeGreaterThan(unsuited);
    expect(skilled).toBeGreaterThan(suited);

    send(world, { id: 'old_mine' });
    expect(finish(world).payload.expeditionResult?.successChance).toBeCloseTo(0.55);
  });

  it('sends a manual expedition with customized parameters through the command path', () => {
    const { world } = setup();
    const clock = createSimulationClock();
    const result = executeCommand(world, clock, {
      type: 'quest.assign',
      params: {
        characterId: 'ada',
        kind: 'expedition',
        expedition: {
          id: 'witch_cat',
          difficulty: 'hard',
          durationSeconds: 20,
          successChance: 1,
          rewards: [{ item: 'food', quantity: 7 }],
          renown: 4,
          failureLoss: 0,
        },
      },
      commandId: 'command-1',
      issuer: { ...ADMIN },
      submittedAt: 0,
    });

    expect(result.status).toBe('applied');
    const quest = world.quests.get('ada')!;
    expect(quest.expiresAt - quest.startedAt).toBe(20);
    finish(world);
    expect(inventoryFor(world, 'ada')).toEqual([{ item: 'food', quantity: 7 }]);
    expect(world.renown.get('ada')).toBe(4);

    const other = setup().world;
    const hard = send(other, { difficulty: 'hard' });
    expect(EXPEDITIONS[hard.expedition!.id].difficulty).toBe('hard');

    const automatic = setup().world;
    const plain = setup().world;
    expect(send(automatic).expedition).toEqual(send(plain, {}).expedition);
  });

  it('refuses invalid manual parameters without sending the villager', () => {
    const { world } = setup();
    const invalid: ExpeditionAssignment[] = [
      { id: 'nowhere' as ExpeditionId },
      { durationSeconds: 0 },
      { successChance: 1.5 },
      { rewards: [{ item: 'food', quantity: 1 }, { item: 'food', quantity: 2 }] },
      { rewards: [{ item: 'food', quantity: 11 }] },
      { failureLoss: -0.1 },
    ];

    for (const custom of invalid) {
      expect(assignQuest(world, 'ada', 'expedition', ADMIN, custom)).toMatchObject({ status: 'rejected', reason: 'invalid_command' });
    }

    expect(assignQuest(world, 'ada', 'greet', ADMIN, { id: 'dragon' })).toMatchObject({ status: 'rejected', reason: 'invalid_command' });
    expect(world.quests.has('ada')).toBe(false);
  });

  it('finishes expeditions from a version 42 save under the old rules', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { world } = setup(seed);
      grantItem(world, 'ada', 'food', 2);
      const quest = send(world);
      const saved = structuredClone(capturePersistedWorld(world, createSimulationClock(), seed)) as unknown as Record<string, unknown>;

      saved.version = 42;
      delete saved.expeditionHistory;
      for (const entry of saved.quests as Array<Record<string, unknown>>) delete entry.expedition;

      const upgraded = upgradePersistedWorld(saved as unknown as Parameters<typeof upgradePersistedWorld>[0]);
      const restored = restorePersistedWorld(upgraded).world;
      const event = finish(restored);
      const outcome = expeditionOutcome(seed, quest.questId);

      expect(event.payload.outcome).toBe(outcome);
      expect(event.payload.tale).toBe(expeditionTale(seed, quest.questId, outcome));
      expect(event.payload.expedition).toBeUndefined();

      if (outcome === 'success') {
        for (const item of ITEM_IDS) expect(heldQuantity(restored, 'ada', item)).toBe(item === 'food' ? 3 : 1);
      } else {
        expect(inventoryFor(restored, 'ada')).toEqual([]);
      }
    }
  });

  it('rebuilds expedition history from the log when upgrading a version 42 save', () => {
    const { world } = setup();
    send(world, { id: 'tourney', successChance: 1 });
    finish(world);

    const saved = structuredClone(capturePersistedWorld(world, createSimulationClock(), world.seed)) as unknown as Record<string, unknown>;
    saved.version = 42;
    delete saved.expeditionHistory;

    const upgraded = upgradePersistedWorld(saved as unknown as Parameters<typeof upgradePersistedWorld>[0]);

    expect(upgraded.expeditionHistory).toEqual([{
      characterId: 'ada',
      successes: 1,
      failures: 0,
      recent: [{ id: 'tourney', outcome: 'success', tale: 'tourney_won' }],
      completed: ['tourney'],
    }]);
  });

  it('records the expedition when the villager dies away', () => {
    const { world, eid } = setup();
    send(world, { id: 'dragon' });
    Lifecycle.state[eid] = LIFECYCLE_STATES.indexOf('dead');
    updateQuests(world, 0.1);

    expect(world.log.at(-1)).toMatchObject({
      type: 'quest.abandoned',
      payload: { reason: 'died', expedition: { id: 'dragon', difficulty: 'hard' } },
    });
    expect(world.expeditionHistory.has('ada')).toBe(false);
  });

  it('uses expedition-specific arrival messages and falls back to the general pool', () => {
    const catalog = EXPEDITION_CATALOG as unknown as Record<ExpeditionId, ExpeditionCatalogEntry>;
    const original = catalog.dragon;
    const speaker = { ageBand: 'adult' as const, profession: 'worker' as const };

    try {
      catalog.dragon = {
        ...original,
        arrivalMessages: {
          success: ['The dragon is slain!'],
          failure: { elder: ['The dragon escaped us.'] },
        },
      };

      for (const outcome of ['success', 'failure'] as const) {
        const { world } = setup();
        send(world, { id: 'dragon', successChance: outcome === 'success' ? 1 : 0 });
        const returned = chronicleEntryFromEvent(finish(world), { world })!;

        expect(returned.expeditionId).toBe('dragon');

        if (outcome === 'success') {
          expect(expressionLineFor(returned, speaker)).toBe('The dragon is slain!');
          expect(expressionLineFor(returned, { ...speaker, ageBand: 'youth' })).toBe('The dragon is slain!');
        } else {
          expect(expressionLineFor(returned, { ...speaker, ageBand: 'elder' })).toBe('The dragon escaped us.');
          expect(GENERAL_EXPEDITION_ARRIVAL_MESSAGES.failure.adult).toContain(expressionLineFor(returned, speaker));
        }

        const other = { ...returned, expeditionId: 'tourney' as const };
        expect(GENERAL_EXPEDITION_ARRIVAL_MESSAGES[outcome].adult).toContain(expressionLineFor(other, speaker));
        const unknown = { ...returned, expeditionId: undefined };
        expect(GENERAL_EXPEDITION_ARRIVAL_MESSAGES[outcome].adult).toContain(expressionLineFor(unknown, speaker));
      }

      catalog.dragon = { ...original, arrivalMessages: { success: [] } };
      const { world } = setup();
      send(world, { id: 'dragon', successChance: 1 });
      const returned = chronicleEntryFromEvent(finish(world), { world })!;
      expect(GENERAL_EXPEDITION_ARRIVAL_MESSAGES.success.adult).toContain(expressionLineFor(returned, speaker));
    } finally {
      catalog.dragon = original;
    }
  });

  it('keeps every catalog entry valid and its tale ids unique', () => {
    const tales: string[] = [];
    const checkLines = (lines: readonly string[]) => {
      for (const line of lines) {
        expect(line.trim().length).toBeGreaterThan(0);
        expect(line.trim().split(/\s+/).length).toBeLessThanOrEqual(6);
      }
    };

    for (const id of EXPEDITION_IDS) {
      const entry: ExpeditionCatalogEntry = EXPEDITION_CATALOG[id];
      expect(isInventoryStacks(entry.rewards)).toBe(true);
      expect(entry.rewards.length).toBeGreaterThan(0);

      for (const outcome of ['success', 'failure'] as const) {
        tales.push(entry[outcome].id);
        expect(entry[outcome].text.trim().length).toBeGreaterThan(0);
        const messages = entry.arrivalMessages?.[outcome];

        if (messages) {
          if (Array.isArray(messages)) checkLines(messages);
          else for (const lines of Object.values(messages)) checkLines(lines ?? []);
        }
      }
    }

    expect(new Set(tales).size).toBe(tales.length);
    expect(expeditionCatalogError()).toBeUndefined();

    for (const outcome of ['success', 'failure'] as const) {
      for (const age of ['youth', 'adult', 'elder'] as const) {
        const pool = GENERAL_EXPEDITION_ARRIVAL_MESSAGES[outcome][age];
        expect(pool.length).toBeGreaterThan(0);
        checkLines(pool);
      }
    }
  });

  it('gives returning villagers age-based speech for success and failure', () => {
    const successLines: Record<string, string[]> = {
      youth: ['I did it!', 'Home, and victorious!', 'What a grand adventure!'],
      adult: ['Home with good fortune.', 'The road favoured me.', 'A journey well won.'],
      elder: ['Fortune brought me home.', 'A fine tale for home.', 'The old road was kind.'],
    };
    const failureLines: Record<string, string[]> = {
      youth: ['That went all wrong!', 'I will try again!', 'What a dreadful journey!'],
      adult: ['The road turned against me.', 'A bitter journey home.', 'Fortune failed me today.'],
      elder: ['Even old roads betray us.', 'A hard lesson, this.', 'Not every road is kind.'],
    };

    for (const outcome of ['success', 'failure'] as const) {
      const { world } = setup();
      const cursor = world.nextLogId;
      send(world, { id: 'dragon', successChance: outcome === 'success' ? 1 : 0 });
      finish(world);

      const entries = chronicleSince(world, cursor).entries;
      const started = entries.find((entry) => entry.type === 'quest.started')!;
      const returned = entries.find((entry) => entry.type === 'quest.completed')!;

      expect(isExpressionEntry(started)).toBe(false);
      expect(returned).toMatchObject({ speakerId: 'ada', expeditionOutcome: outcome });
      expect(isExpressionEntry(returned)).toBe(true);

      for (const ageBand of ['youth', 'adult', 'elder'] as const) {
        const speaker = { ageBand, profession: 'worker' as const };
        const line = expressionLineFor(returned, speaker);

        expect(outcome === 'success' ? successLines[ageBand] : failureLines[ageBand]).toContain(line);
        expect(expressionLineFor(returned, speaker)).toBe(line);
        expect(line!.split(/\s+/).length).toBeLessThanOrEqual(6);
      }

      for (let i = 1; i <= 12; i++) {
        const line = expressionLineFor({ ...returned, eventId: `log-${i}` }, { ageBand: 'adult', profession: 'worker' })!;
        expect(outcome === 'success' ? successLines.adult : failureLines.adult).toContain(line);
      }
    }

    const other = chronicleEntryFromEvent({
      eventId: 'log-99',
      type: 'quest.completed',
      tick: 1,
      elapsedSeconds: 0.1,
      participants: ['ada'],
      location: { x: 1, y: 1 },
      payload: { questId: 'log-98', kind: 'explore', destination: { x: 1, y: 1 } },
    })!;

    expect(isExpressionEntry(other)).toBe(false);
    expect(expressionLineFor(other, { ageBand: 'adult', profession: 'worker' })).toBeNull();
  });
});
