import { describe, expect, it } from 'vitest';

import { commandRequestBody, parseChatCommand } from './chat-command.js';

describe('parseChatCommand', () => {
  it('parses a bare join into the queue command', () => {
    expect(parseChatCommand('!join', 'msg-1')).toEqual({
      idempotencyKey: 'msg-1',
      command: { type: 'viewer.join', params: { displayName: 'Viewer' } },
    });
    expect(commandRequestBody(parseChatCommand('!join', 'msg-1')!)).toEqual({
      protocolVersion: 1,
      idempotencyKey: 'msg-1',
      command: { type: 'viewer.join', params: { displayName: 'Viewer' } },
    });
  });

  it('accepts legacy join args and ignores them', () => {
    expect(parseChatCommand('!join ada 32 45', 'msg-legacy')).toEqual({
      idempotencyKey: 'msg-legacy',
      command: { type: 'viewer.join', params: { displayName: 'Viewer' } },
    });
  });

  it('ignores other chat', () => {
    expect(parseChatCommand('hello world', 'msg-3')).toBeUndefined();
  });
});
