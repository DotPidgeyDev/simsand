import { timingSafeEqual } from 'node:crypto';

import type { FastifyReply, FastifyRequest } from 'fastify';

// Compares the Authorization bearer to the configured streamer token.
// When no token is configured, streamer routes stay open for local/dev.
export function streamerAuthorized(
  request: FastifyRequest,
  token: string | undefined,
): boolean {
  if (!token) return true;

  const header = request.headers.authorization;
  if (typeof header !== 'string') return false;

  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  if (!match) return false;

  const provided = Buffer.from(match[1]!);
  const expected = Buffer.from(token);

  return provided.length === expected.length && timingSafeEqual(provided, expected);
}

export function unauthorized(reply: FastifyReply) {
  return reply.code(401).send({
    error: 'unauthorized',
    message: 'Streamer token required',
  });
}

// Optional CORS for a separately hosted production client.
export function applyCommandCors(
  _request: FastifyRequest,
  reply: FastifyReply,
  origin: string | undefined,
): void {
  if (!origin) return;

  reply.header('Access-Control-Allow-Origin', origin);
  reply.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  reply.header('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  reply.header('Vary', 'Origin');
}
