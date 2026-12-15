import { COMMAND_PROTOCOL_VERSION } from '@simsand/shared';
import type { CommandRequest } from '@simsand/shared';

export interface ParsedChatCommand {
  idempotencyKey: string;
  command: CommandRequest;
}

const joinPattern = /^!join(?:\s.*)?$/iu;

// The first viewer command channel. Platform adapters stay out of gameplay
// rules and only turn chat text into the shared command request shape.
// Display name is filled in by processChatMessage from the viewer record.
export function parseChatCommand(text: string, messageId: string): ParsedChatCommand | undefined {
  const trimmed = text.trim();

  if (!joinPattern.test(trimmed)) return undefined;

  // Bare !join, or !join with ignored legacy args.
  if (!trimmed.toLowerCase().startsWith('!join')) return undefined;

  return {
    idempotencyKey: messageId.slice(0, 64),
    command: {
      type: 'viewer.join',
      params: { displayName: 'Viewer' },
    },
  };
}

export function commandRequestBody(
  parsed: ParsedChatCommand,
): { protocolVersion: number; idempotencyKey: string; command: CommandRequest } {
  return {
    protocolVersion: COMMAND_PROTOCOL_VERSION,
    idempotencyKey: parsed.idempotencyKey,
    command: parsed.command,
  };
}
