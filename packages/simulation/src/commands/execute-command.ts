import { DOMAIN_EVENT_VERSION, VIEWER_ID_PATTERN } from '@simsand/shared';
import type {
  CommandResult,
  DomainEvent,
  SimulationCommand,
} from '@simsand/shared';

import type { SimulationClock } from '../core/clock.js';
import type { SimulationRunner } from '../core/runner.js';
import type { SimulationWorld } from '../core/world.js';
import { generateCharacterProfile, spriteIdFor } from '../characters/profile.js';
import { configureDirector } from '../director/configure.js';
import { createCharacter } from '../entities/create-character.js';
import { removeCharacter } from '../entities/remove-character.js';
import { blessCharacter } from '../interventions/bless.js';
import { placeBounty } from '../interventions/bounty.js';
import { curseCharacter } from '../interventions/curse.js';
import { giftCharacter } from '../interventions/gift.js';
import type { InterventionCause, InterventionOutcome } from '../interventions/outcome.js';
import { recordLifecycleEvent } from '../log/events.js';
import { assignQuest } from '../quests/quests.js';
import { enqueueViewer, isQueued, leaveQueue } from '../population/join-queue.js';
import { beginRite, spawnCorpse } from '../rites/demo.js';
import { Position } from '../components/position.js';

const DEFAULT_COLOR = 0xffffff;

type EventFor<TType extends DomainEvent['type']> = Extract<DomainEvent, { type: TType }>;

function event<TType extends DomainEvent['type']>(
  type: TType,
  payload: EventFor<TType>['payload'],
  clock: SimulationClock,
  command: SimulationCommand,
): EventFor<TType> {
  return {
    eventId: crypto.randomUUID(),
    type,
    version: DOMAIN_EVENT_VERSION,
    tick: clock.tick,
    elapsedSeconds: clock.elapsedSeconds,
    causedByCommandId: command.commandId,
    payload,
  } as EventFor<TType>;
}

// Only a viewer create is owned. The id is the one the server put on the
// issuer. A request cannot supply it. Undefined means the id is unusable.
function viewerFor(command: SimulationCommand): string | null | undefined {
  if (command.issuer.source !== 'viewer') return null;

  return VIEWER_ID_PATTERN.test(command.issuer.id) ? command.issuer.id : undefined;
}

function rejected(
  command: SimulationCommand,
  reason: Extract<CommandResult, { status: 'rejected' }>['reason'],
  message: string,
): CommandResult {
  return { commandId: command.commandId, status: 'rejected', reason, message };
}

function causeOf(command: SimulationCommand): InterventionCause {
  const cause: InterventionCause = { commandId: command.commandId, issuer: command.issuer };

  if (command.reason) cause.reason = command.reason;

  return cause;
}

function interventionResult(
  command: SimulationCommand,
  clock: SimulationClock,
  outcome: InterventionOutcome,
): CommandResult {
  if (outcome.status === 'rejected') return rejected(command, outcome.reason, outcome.message);

  return {
    commandId: command.commandId,
    status: 'applied',
    tick: clock.tick,
    events: [
      event('intervention.applied', { logEventId: outcome.event.eventId, logType: outcome.event.type }, clock, command),
    ],
  };
}

// Gameplay validation happens here; the server has already checked syntax
// and permissions. Must run between ticks. Director configure needs the
// runner so it can replace the live settings object.
export function executeCommand(
  world: SimulationWorld,
  clock: SimulationClock,
  command: SimulationCommand,
  runner?: SimulationRunner,
): CommandResult {
  switch (command.type) {
    case 'director.configure': {
      if (!runner) {
        return rejected(command, 'simulation_unavailable', 'Director settings are not available');
      }

      return configureDirector(runner, command);
    }

    case 'character.create': {
      const { characterId, x, y, velocityX = 0, velocityY = 0, color = DEFAULT_COLOR } = command.params;
      const viewerId = viewerFor(command);

      if (typeof viewerId !== 'string' && viewerId !== null) {
        return rejected(command, 'invalid_issuer', 'Viewer id is not a server-issued id');
      }

      // Viewers join through viewer.join so they wait under the living cap.
      if (viewerId !== null) {
        return rejected(
          command,
          'forbidden',
          'Viewers join the queue with viewer.join',
        );
      }

      if (world.entityIds.has(characterId)) {
        return rejected(command, 'character_exists', `Character ${characterId} already exists`);
      }

      if (x < 0 || x > world.map.width || y < 0 || y > world.map.height) {
        return rejected(command, 'out_of_bounds', `Position (${x}, ${y}) is outside the world`);
      }

      createCharacter(world, {
        id: characterId,
        x,
        y,
        velocityX,
        velocityY,
        color,
        sprite: spriteIdFor(world.seed, characterId),
        ...generateCharacterProfile(world.seed, characterId),
        viewerId,
      });

      world.tick = clock.tick;
      world.elapsedSeconds = clock.elapsedSeconds;
      const logged = recordLifecycleEvent(world, 'character.created', characterId, { x, y }, () => ({
        x,
        y,
        commandId: command.commandId,
        issuer: command.issuer,
      }));

      return {
        commandId: command.commandId,
        status: 'applied',
        tick: clock.tick,
        events: [event('character.created', { logEventId: logged.eventId }, clock, command)],
      };
    }

    case 'viewer.join': {
      if (command.issuer.source !== 'viewer') {
        return rejected(command, 'forbidden', 'Only a viewer can join the queue');
      }

      const viewerId = viewerFor(command);

      if (typeof viewerId !== 'string') {
        return rejected(command, 'invalid_issuer', 'Viewer id is not a server-issued id');
      }

      if (world.characterByViewer.has(viewerId)) {
        return rejected(
          command,
          'viewer_has_character',
          `Viewer ${viewerId} already has a character in the world`,
        );
      }

      if (isQueued(world, viewerId)) {
        return rejected(command, 'viewer_queued', `Viewer ${viewerId} is already in the join queue`);
      }

      const entry = enqueueViewer(world, viewerId, command.params.displayName);

      return {
        commandId: command.commandId,
        status: 'applied',
        tick: clock.tick,
        events: [
          event('viewer.queued', {
            viewerId,
            displayName: entry.displayName,
            lifeIndex: entry.lifeIndex,
            position: world.joinQueue.length,
          }, clock, command),
        ],
      };
    }

    case 'viewer.leaveQueue': {
      const { viewerId } = command.params;

      if (!leaveQueue(world, viewerId)) {
        return rejected(command, 'not_queued', `Viewer ${viewerId} is not in the join queue`);
      }

      return {
        commandId: command.commandId,
        status: 'applied',
        tick: clock.tick,
        events: [event('viewer.left_queue', { viewerId }, clock, command)],
      };
    }

    case 'character.remove': {
      const { characterId } = command.params;
      const eid = world.entityIds.get(characterId);

      if (eid === undefined) {
        return rejected(command, 'character_not_found', `Character ${characterId} does not exist`);
      }

      const location = { x: Position.x[eid], y: Position.y[eid] };

      world.tick = clock.tick;
      world.elapsedSeconds = clock.elapsedSeconds;
      const logged = recordLifecycleEvent(world, 'character.removed', characterId, location, () => ({
        commandId: command.commandId,
        issuer: command.issuer,
      }));

      if (!removeCharacter(world, characterId)) {
        return rejected(command, 'character_not_found', `Character ${characterId} does not exist`);
      }

      return {
        commandId: command.commandId,
        status: 'applied',
        tick: clock.tick,
        events: [event('character.removed', { logEventId: logged.eventId }, clock, command)],
      };
    }

    case 'character.spawnCorpse': {
      world.tick = clock.tick;
      world.elapsedSeconds = clock.elapsedSeconds;
      const outcome = spawnCorpse(world, command.commandId, command.issuer, command.params);

      if (outcome.status === 'rejected') {
        return rejected(command, outcome.reason, outcome.message);
      }

      return {
        commandId: command.commandId,
        status: 'applied',
        tick: clock.tick,
        events: [event('character.created', { logEventId: outcome.logEventId }, clock, command)],
        focus: { x: outcome.x, y: outcome.y },
      };
    }

    case 'rite.begin': {
      world.tick = clock.tick;
      world.elapsedSeconds = clock.elapsedSeconds;
      const outcome = beginRite(world, command.commandId, command.issuer);

      if (outcome.status === 'rejected') {
        return rejected(command, outcome.reason, outcome.message);
      }

      return {
        commandId: command.commandId,
        status: 'applied',
        tick: clock.tick,
        events: [event('character.created', { logEventId: outcome.logEventId }, clock, command)],
        focus: { x: outcome.x, y: outcome.y, characterId: outcome.hostId },
      };
    }

    case 'quest.assign': {
      world.tick = clock.tick;
      world.elapsedSeconds = clock.elapsedSeconds;
      const { characterId, kind, expedition } = command.params;
      const outcome = assignQuest(world, characterId, kind, command.issuer, expedition);

      if (outcome.status === 'rejected') return rejected(command, outcome.reason, outcome.message);

      const eid = world.entityIds.get(characterId)!;

      return {
        commandId: command.commandId,
        status: 'applied',
        tick: clock.tick,
        events: [
          event('quest.assigned', {
            logEventId: outcome.event.eventId,
            questId: outcome.quest.questId,
            kind: outcome.quest.kind,
          }, clock, command),
        ],
        focus: { x: Position.x[eid], y: Position.y[eid], characterId },
      };
    }

    case 'intervention.bless': {
      return interventionResult(command, clock, blessCharacter(world, command.params.characterId, causeOf(command)));
    }

    case 'intervention.curse': {
      const { characterId, need } = command.params;

      return interventionResult(command, clock, curseCharacter(world, characterId, need, causeOf(command)));
    }

    case 'intervention.bounty': {
      const { x, y, quantity } = command.params;

      return interventionResult(command, clock, placeBounty(world, x, y, quantity, causeOf(command)));
    }

    case 'intervention.gift': {
      const { characterId, item, quantity } = command.params;

      return interventionResult(command, clock, giftCharacter(world, characterId, item, quantity, causeOf(command)));
    }
  }
}
