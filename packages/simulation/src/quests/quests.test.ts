import { describe, expect, it } from 'vitest';

import { ACTION_IDS, EXPEDITIONS, EXPEDITION_TALES, ITEM_IDS, LEGACY_EXPEDITION_TALES, LIFECYCLE_STATES, PERSISTED_WORLD_VERSION, PERSONALITY_TRAITS, TERRAIN_TYPES } from '@simsand/shared';
import type { SimulationCommand } from '@simsand/shared';

import { Action } from '../components/action.js';
import { Lifecycle } from '../components/lifecycle.js';
import { Needs } from '../components/needs.js';
import { Personality } from '../components/personality.js';
import { Position } from '../components/position.js';
import { executeCommand } from '../commands/execute-command.js';
import { createSimulationClock } from '../core/clock.js';
import { createWorldMap } from '../core/map.js';
import { capturePersistedWorld, restorePersistedWorld, upgradePersistedWorld } from '../core/persistence.js';
import { createSimulationRunner, tickSimulation } from '../core/runner.js';
import { createSimulationWorld } from '../core/world.js';
import type { SimulationWorld } from '../core/world.js';
import { createCharacter } from '../entities/create-character.js';
import { grantItem, heldQuantity } from '../economy/inventory.js';
import { applyEffect, BLESSED_URGENT_AT, BURDENED_URGENT_AT, effectsFor, expireEffects, hasEffect, urgentLineFor } from '../effects/effects.js';
import { createWorldSnapshot } from '../systems/snapshot.js';
import { updateActions } from '../systems/actions.js';
import { nodeKey } from '../economy/nodes.js';
import { inspectCharacter } from '../inspection/inspect-character.js';
import { rememberMeeting } from '../social/relationships.js';
import { chronicleSince } from '../storytelling/chronicle.js';
import {
  EXPEDITION_EFFECT_SECONDS,
  SMALL_QUEST_LIMIT_SECONDS,
  SMALL_QUEST_REST_SECONDS,
  assignQuest,
  expeditionSuccessChance,
  noteMeeting,
  plannedExpeditionOutcome,
  rewardFor,
  updateQuests,
} from './quests.js';

const ADMIN = { source: 'admin', id: 'ops' } as const;

// A target stands still, so the test is about the walk and not a chase.
function person(world: SimulationWorld, id: string, x: number, sociable = true): number {
  const eid = createCharacter(world, {
    id,
    x: x + 0.5,
    y: 1.5,
    velocityX: sociable ? 1 : 0,
    velocityY: 0,
    color: 0xffffff,
    sprite: 'wanderer',
    profession: 'worker',
  });

  Needs.hunger[eid] = 0.1;
  Needs.thirst[eid] = 0.1;
  Needs.fatigue[eid] = 0;
  for (const trait of PERSONALITY_TRAITS) Personality[trait][eid] = 0;
  Personality.sociability[eid] = sociable ? 0.9 : 0;
  Personality.curiosity[eid] = sociable ? 0 : 0.9;
  Personality.industriousness[eid] = 1;

  return eid;
}

// A grass strip. Ada starts at the left, the others wherever the test puts them.
function strip(width = 30): SimulationWorld {
  return createSimulationWorld(createWorldMap(width, 4, 'grass'), 12345);
}

function run(world: SimulationWorld, ticks: number): void {
  const runner = createSimulationRunner(world, createSimulationClock());

  for (let i = 0; i < ticks && world.quests.size > 0; i++) tickSimulation(runner);
}

describe('small quests', () => {
  it('walks to a stranger, greets them, and pays renown and one item', () => {
    const world = strip();
    person(world, 'ada', 1);
    person(world, 'bob', 9, false);
    const cursor = world.nextLogId;

    const outcome = assignQuest(world, 'ada', 'greet', ADMIN);

    expect(outcome.status).toBe('applied');
    expect(world.quests.get('ada')).toMatchObject({ kind: 'greet', targetId: 'bob' });

    run(world, 3000);

    const quest = outcome.status === 'applied' ? outcome.quest : undefined;
    const reward = rewardFor(world.seed, quest!.questId);

    expect(world.quests.has('ada')).toBe(false);
    expect(world.renown.get('ada')).toBe(1);
    expect(heldQuantity(world, 'ada', reward.item)).toBe(reward.quantity);
    expect(world.log.filter((event) => event.type === 'quest.completed')).toMatchObject([
      { payload: { kind: 'greet', target: 'bob', renown: 1, reward } },
    ]);
    expect(world.questCooldowns.get('ada')).toBe(world.elapsedSeconds + SMALL_QUEST_REST_SECONDS);
    expect(inspectCharacter(world, 'ada')).toMatchObject({ renown: 1, quest: null });

    const tiers = chronicleSince(world, cursor).entries
      .filter((entry) => entry.type.startsWith('quest.'))
      .map((entry) => [entry.tier, entry.summary]);

    expect(tiers).toEqual([
      ['minor', 'ada set out to meet bob, sent by admin ops'],
      ['notable', `ada greeted bob for the first time (renown 1, received ${reward.quantity} ${reward.item})`],
    ]);
  });

  it('visits the acquaintance seen longest ago, not the one met most', () => {
    const world = strip(40);
    person(world, 'ada', 1);
    person(world, 'old', 12, false);
    person(world, 'recent', 20, false);
    // Met most, but just now. The other was met once, long ago.
    rememberMeeting(world, 'ada', 'recent', 'log-1', 50);
    rememberMeeting(world, 'ada', 'recent', 'log-2', 60);
    rememberMeeting(world, 'ada', 'old', 'log-3', 5);

    const outcome = assignQuest(world, 'ada', 'visit', ADMIN);

    expect(outcome.status).toBe('applied');
    expect(world.quests.get('ada')).toMatchObject({ kind: 'visit', targetId: 'old' });

    run(world, 3000);

    expect(world.log.some((event) => event.type === 'quest.completed' && event.payload.kind === 'visit')).toBe(true);
    expect(world.renown.get('ada')).toBe(1);
  });

  it('explores a camp it has not used, finishing on the labour done there', () => {
    const world = strip();
    const eid = person(world, 'ada', 1, false);
    world.map.tiles[nodeKey(30, 10, 1)] = TERRAIN_TYPES.indexOf('camp');

    const outcome = assignQuest(world, 'ada', 'explore', ADMIN);

    expect(outcome.status).toBe('applied');
    expect(world.quests.get('ada')).toMatchObject({ kind: 'explore', x: 10, y: 1 });

    run(world, 3000);

    expect(world.log.some((event) => event.type === 'quest.completed' && event.payload.kind === 'explore')).toBe(true);
    expect(world.usedSites.get('ada')?.has(nodeKey(30, 10, 1))).toBe(true);
    expect(eid).toBeGreaterThan(0);

    // The only site is now used, so there is nothing left to explore.
    world.questCooldowns.clear();
    expect(assignQuest(world, 'ada', 'explore', ADMIN)).toMatchObject({ status: 'rejected', reason: 'no_quest_target' });
  });

  it('refuses an assignment that cannot work, and keeps one quest per character', () => {
    const world = strip();
    const eid = person(world, 'ada', 1);
    person(world, 'bob', 9, false);

    expect(assignQuest(world, 'nobody', undefined, ADMIN)).toMatchObject({ reason: 'character_not_found' });
    expect(assignQuest(world, 'ada', 'visit', ADMIN)).toMatchObject({ reason: 'no_quest_target' });

    expect(assignQuest(world, 'ada', 'greet', ADMIN).status).toBe('applied');
    expect(assignQuest(world, 'ada', 'greet', ADMIN)).toMatchObject({ reason: 'quest_active' });

    world.quests.delete('ada');
    world.questCooldowns.set('ada', world.elapsedSeconds + 30);
    expect(assignQuest(world, 'ada', 'greet', ADMIN)).toMatchObject({ reason: 'on_cooldown' });

    world.questCooldowns.clear();
    Lifecycle.state[eid] = LIFECYCLE_STATES.indexOf('dead');
    expect(assignQuest(world, 'ada', 'greet', ADMIN)).toMatchObject({ reason: 'character_dead' });
  });

  it('refuses a new quest at night and lets one already under way finish', () => {
    const world = strip();
    person(world, 'ada', 1);
    person(world, 'bob', 9, false);

    world.elapsedSeconds = 12 * 60;
    expect(assignQuest(world, 'ada', 'greet', ADMIN).status).toBe('applied');
    world.elapsedSeconds = 15 * 60;
    person(world, 'cyn', 4);
    expect(assignQuest(world, 'cyn', 'greet', ADMIN)).toMatchObject({ status: 'rejected', reason: 'night' });
    expect(world.quests.has('ada')).toBe(true);
    updateQuests(world, 0.1);
    expect(world.quests.has('ada')).toBe(true);
  });

  it('gives up when the person is gone or the time runs out', () => {
    for (const reason of ['target_lost', 'expired'] as const) {
      const world = strip();
      person(world, 'ada', 1);
      const bob = person(world, 'bob', 9, false);

      assignQuest(world, 'ada', 'greet', ADMIN);

      if (reason === 'target_lost') Lifecycle.state[bob] = LIFECYCLE_STATES.indexOf('dead');
      else world.elapsedSeconds += SMALL_QUEST_LIMIT_SECONDS;

      updateQuests(world, 0.1);

      expect(world.quests.has('ada')).toBe(false);
      expect(world.log.filter((event) => event.type === 'quest.abandoned')).toMatchObject([{ payload: { reason, target: 'bob' } }]);
      expect(world.renown.has('ada')).toBe(false);
    }
  });

  it('finishes a greet when the other person is the one who acts', () => {
    const world = strip();
    const ada = person(world, 'ada', 1);
    person(world, 'bob', 3, false);

    assignQuest(world, 'ada', 'greet', ADMIN);
    noteMeeting(world, 'bob', 'ada');

    expect(world.quests.has('ada')).toBe(false);
    expect(world.renown.get('ada')).toBe(1);
    expect(ada).toBeGreaterThan(0);
  });

  it('lets an admin assign through the command path, with a receipt that names the quest', () => {
    const world = strip();
    person(world, 'ada', 1);
    person(world, 'bob', 9, false);
    const clock = createSimulationClock();
    const command: SimulationCommand = {
      type: 'quest.assign',
      params: { characterId: 'ada', kind: 'greet' },
      commandId: 'command-1',
      issuer: { ...ADMIN },
      submittedAt: 0,
    };

    const result = executeCommand(world, clock, command);

    expect(result).toMatchObject({
      status: 'applied',
      events: [{ type: 'quest.assigned', payload: { kind: 'greet' } }],
    });
    expect(world.log.at(-1)).toMatchObject({ type: 'quest.started', payload: { assignedBy: ADMIN, target: 'bob' } });

    expect(executeCommand(world, clock, { ...command, commandId: 'command-2' })).toMatchObject({
      status: 'rejected',
      reason: 'quest_active',
    });
  });

  it('keeps renown, used sites and a quest under way through a save, and upgrades a version 35 save', () => {
    const world = strip();
    person(world, 'ada', 1);
    person(world, 'bob', 9, false);
    assignQuest(world, 'ada', 'greet', ADMIN);
    world.renown.set('bob', 2);
    world.usedSites.set('bob', new Set([7, 3]));

    const saved = capturePersistedWorld(world, createSimulationClock(), world.seed);
    const { world: restored } = restorePersistedWorld(structuredClone(saved));

    expect(restored.quests.get('ada')).toEqual(world.quests.get('ada'));
    expect(restored.renown.get('bob')).toBe(2);
    expect([...(restored.usedSites.get('bob') ?? [])]).toEqual([3, 7]);

    const older = structuredClone(saved) as unknown as Record<string, unknown>;
    older.version = 35;
    delete older.renown;
    delete older.usedSites;
    delete older.effects;

    const upgraded = upgradePersistedWorld(older as unknown as Parameters<typeof upgradePersistedWorld>[0]);

    expect(upgraded.version).toBe(PERSISTED_WORLD_VERSION);
    expect(upgraded.renown).toEqual([]);
    expect(upgraded.usedSites).toEqual([]);
    expect(upgraded.effects).toEqual([]);
  });
});

describe('expeditions', () => {
  it('keeps the original tales for each ending', () => {
    // The catalog is append-only; the original tales keep their place.
    expect(EXPEDITION_TALES.success.slice(0, 15)).toEqual(LEGACY_EXPEDITION_TALES.success);
    expect(EXPEDITION_TALES.failure.slice(0, 15)).toEqual(LEGACY_EXPEDITION_TALES.failure);
  });

  function ready(id: string, x: number) {
    const world = strip();
    const eid = person(world, id, x, false);
    Personality.ambition[eid] = 1;
    return { world, eid };
  }

  it('hides the traveller, freezes them, and brings them back changed', () => {
    const { world, eid } = ready('ada', 1);
    grantItem(world, 'ada', 'food', 2);
    const outcome = assignQuest(world, 'ada', 'expedition', ADMIN);

    expect(outcome.status).toBe('applied');
    expect(world.quests.get('ada')).toMatchObject({ kind: 'expedition' });
    expect(inspectCharacter(world, 'ada')).toMatchObject({ away: true });
    expect(createWorldSnapshot(world, 0, 0).entities).toEqual([]);

    const hunger = Needs.hunger[eid];
    const stood = Position.x[eid];
    run(world, 30);
    expect(Needs.hunger[eid]).toBe(hunger);
    expect(Position.x[eid]).toBe(stood);

    const quest = world.quests.get('ada')!;
    const saved = capturePersistedWorld(world, createSimulationClock(), world.seed);
    const { world: restored } = restorePersistedWorld(structuredClone(saved));
    expect(restored.quests.get('ada')).toEqual(quest);

    world.elapsedSeconds = quest.expiresAt;
    updateQuests(world, 0.1);

    const plan = quest.expedition!;
    const ended = plannedExpeditionOutcome(world.seed, quest.questId, expeditionSuccessChance(eid, plan));
    const tale = EXPEDITIONS[plan.id][ended];
    expect(world.log.at(-1)).toMatchObject({ type: 'quest.completed', payload: { kind: 'expedition', outcome: ended, tale } });
    expect(EXPEDITION_TALES[ended]).toContain(tale);
    expect(inspectCharacter(world, 'ada')?.away).toBe(false);

    if (ended === 'success') {
      for (const item of ITEM_IDS) {
        const paid = plan.rewards.find((stack) => stack.item === item)?.quantity ?? 0;
        expect(heldQuantity(world, 'ada', item)).toBe((item === 'food' ? 2 : 0) + paid);
      }
      expect(world.renown.get('ada')).toBe(plan.renown);
      expect(inspectCharacter(world, 'ada')?.effects).toMatchObject([{ kind: 'blessed', until: world.elapsedSeconds + EXPEDITION_EFFECT_SECONDS }]);
    } else {
      expect(heldQuantity(world, 'ada', 'food')).toBe(2 - Math.round(2 * plan.failureLoss));
      expect(world.renown.has('ada')).toBe(false);
      expect(inspectCharacter(world, 'ada')?.effects.map((effect) => effect.kind).sort()).toEqual(['burdened', 'shunned']);
    }
  });

  it('covers both endings, and keeps the effects through a save', () => {
    const seen = new Set<string>();

    for (let seed = 1; seed <= 40 && seen.size < 2; seed++) {
      const world = createSimulationWorld(createWorldMap(30, 4, 'grass'), seed);
      person(world, 'ada', 1, false);
      assignQuest(world, 'ada', 'expedition', ADMIN);
      const quest = world.quests.get('ada')!;
      world.elapsedSeconds = quest.expiresAt;
      updateQuests(world, 0.1);
      seen.add(plannedExpeditionOutcome(seed, quest.questId, quest.expedition!.successChance));

      const saved = capturePersistedWorld(world, createSimulationClock(), seed);
      const { world: restored } = restorePersistedWorld(structuredClone(saved));
      expect(inspectCharacter(restored, 'ada')?.effects).toEqual(inspectCharacter(world, 'ada')?.effects);
    }

    expect([...seen].sort()).toEqual(['failure', 'success']);
  });

  it('lets a shunned character keep to themselves, and moves the urgent line', () => {
    const world = strip();
    const ada = person(world, 'ada', 1);
    person(world, 'bob', 2, false);
    applyEffect(world, 'ada', 'shunned', 30);
    updateActions(world, 0.1);
    expect(ACTION_IDS[Action.kind[ada]]).not.toBe('greet');

    applyEffect(world, 'ada', 'blessed', 30);
    expect(urgentLineFor(world, 'ada')).toBe(BLESSED_URGENT_AT);
    applyEffect(world, 'ada', 'burdened', 30);
    expect(urgentLineFor(world, 'ada')).toBe(BURDENED_URGENT_AT);
    expect(hasEffect(world, 'ada', 'blessed')).toBe(false);

    world.elapsedSeconds = 30;
    expireEffects(world);
    expect(effectsFor(world, 'ada')).toEqual([]);
  });

  it('refuses a blessing for someone who is away', () => {
    const { world } = ready('ada', 1);
    assignQuest(world, 'ada', 'expedition', ADMIN);
    const clock = createSimulationClock();

    expect(executeCommand(world, clock, {
      type: 'intervention.bless',
      params: { characterId: 'ada' },
      commandId: 'command-away',
      issuer: { ...ADMIN },
      submittedAt: 0,
    })).toMatchObject({ status: 'rejected', reason: 'character_away' });
  });
});
