import type { CommandResult, NormalizedChatMessage } from '@simsand/shared';

import type { ChatCommandOutcome } from './process-chat.js';

// Short, safe replies for chat. Keep diagnostic detail out of the message.
export function viewerFeedback(
  outcome: ChatCommandOutcome,
  message: NormalizedChatMessage,
): string | undefined {
  const who = mention(message.platformUsername);

  switch (outcome.status) {
    case 'ignored':
      return undefined;
    case 'invalid_chat_command':
      return `${who} Usage: !join`;
    case 'banned':
      return `${who} You cannot join right now.`;
    case 'applied': {
      const queued = queuedFrom(outcome.result);
      if (queued) {
        return queued.position <= 1
          ? `${who} You're next in line to enter the world.`
          : `${who} You're #${queued.position} in the join queue.`;
      }

      return `${who} Welcome! Your character has entered the world.`;
    }
    case 'rejected':
      return outcome.result.status === 'rejected'
        ? `${who} ${friendlyRejection(outcome.result)}`
        : `${who} That join did not work. Try again.`;
  }
}

function mention(platformUsername: string): string {
  return `@${platformUsername.replace(/^@/, '')}`;
}

function queuedFrom(result: CommandResult): { position: number } | undefined {
  if (result.status !== 'applied') return undefined;

  const queued = result.events.find((event) => event.type === 'viewer.queued');

  return queued?.type === 'viewer.queued' ? { position: queued.payload.position } : undefined;
}

function friendlyRejection(result: Extract<CommandResult, { status: 'rejected' }>): string {
  switch (result.reason) {
    case 'viewer_has_character':
      return 'You already have a character in this world. Wait until they are gone to rejoin.';
    case 'viewer_queued':
      return 'You are already in the join queue.';
    case 'character_exists':
      return 'That character id is already taken. Try another.';
    case 'out_of_bounds':
      return 'That position is outside the world. Pick coordinates on the map.';
    case 'rate_limited':
      return 'Too many commands. Wait a moment and try again.';
    case 'idempotency_conflict':
      return 'That chat command was already used for something else.';
    case 'banned':
      return 'You cannot join right now.';
    case 'forbidden':
      return 'That command is not allowed.';
    case 'invalid_command':
    case 'unsupported_version':
    case 'invalid_issuer':
      return 'That join command could not be understood.';
    case 'simulation_unavailable':
      return 'The world is busy. Try again in a moment.';
    case 'character_not_found':
      return 'That character was not found.';
    case 'not_queued':
      return 'You are not in the join queue.';
    default:
      return 'That join did not work. Try again.';
  }
}
