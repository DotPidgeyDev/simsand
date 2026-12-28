import { randomUUID } from 'node:crypto';

import { z } from 'zod';

import { EXPEDITION_CUSTOM_MAX_ITEMS, EXPEDITION_CUSTOM_MAX_RENOWN, EXPEDITION_CUSTOM_MAX_SECONDS, EXPEDITION_DIFFICULTIES, EXPEDITION_IDS, BASIC_NEEDS, COMMAND_PROTOCOL_VERSION, INTERVENTION_COMMAND_TYPES, ITEM_IDS, QUEST_COMMAND_TYPES, ASSIGNABLE_QUEST_KINDS } from '@simsand/shared';
import type {
  CommandIssuer,
  CommandRejectionReason,
  CommandResult,
  CommandSource,
  CommandType,
  DomainEvent,
  SimulationCommand,
} from '@simsand/shared';

const characterId = z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/, 'Must be 1-64 lowercase letters, digits or hyphens');
const idempotencyKey = characterId;
const coordinate = z.number().finite();
const tile = z.number().int().min(0);
const item = z.enum(ITEM_IDS);
// Enough to matter on stream without flooding the economy.
const interventionQuantity = z.number().int().min(1).max(5);

// Strict objects reject unknown keys, so a request cannot smuggle in its own
// issuer or other fields the server is meant to set.
const commandRequestSchema = z.strictObject({
  protocolVersion: z.literal(COMMAND_PROTOCOL_VERSION),
  idempotencyKey: idempotencyKey.optional(),
  command: z.discriminatedUnion('type', [
    z.strictObject({
      type: z.literal('character.create'),
      params: z.strictObject({
        characterId,
        x: coordinate,
        y: coordinate,
        velocityX: z.number().min(-1).max(1).optional(),
        velocityY: z.number().min(-1).max(1).optional(),
        color: z.number().int().min(0).max(0xffffff).optional(),
      }),
    }),
    z.strictObject({
      type: z.literal('viewer.join'),
      params: z.strictObject({
        displayName: z.string().trim().min(1).max(64),
      }),
    }),
    z.strictObject({
      type: z.literal('viewer.leaveQueue'),
      params: z.strictObject({ viewerId: characterId }),
    }),
    z.strictObject({
      type: z.literal('character.remove'),
      params: z.strictObject({ characterId }),
    }),
    z.strictObject({
      type: z.literal('character.spawnCorpse'),
      params: z.strictObject({
        x: tile.optional(),
        y: tile.optional(),
      }).refine(
        (params) => (params.x === undefined) === (params.y === undefined),
        'x and y must both be set or both omitted',
      ),
    }),
    z.strictObject({
      type: z.literal('rite.begin'),
      params: z.strictObject({}),
    }),
    z.strictObject({
      type: z.literal('intervention.bless'),
      params: z.strictObject({ characterId }),
    }),
    z.strictObject({
      type: z.literal('intervention.curse'),
      params: z.strictObject({ characterId, need: z.enum(BASIC_NEEDS) }),
    }),
    z.strictObject({
      type: z.literal('intervention.bounty'),
      params: z.strictObject({ x: tile, y: tile, quantity: interventionQuantity.default(3) }),
    }),
    z.strictObject({
      type: z.literal('intervention.gift'),
      params: z.strictObject({ characterId, item, quantity: interventionQuantity }),
    }),
    z.strictObject({
      type: z.literal('quest.assign'),
      params: z.strictObject({
        characterId,
        kind: z.enum(ASSIGNABLE_QUEST_KINDS).optional(),
        expedition: z.strictObject({
          id: z.enum(EXPEDITION_IDS).optional(),
          difficulty: z.enum(EXPEDITION_DIFFICULTIES).optional(),
          durationSeconds: z.number().int().min(1).max(EXPEDITION_CUSTOM_MAX_SECONDS).optional(),
          successChance: z.number().finite().min(0).max(1).optional(),
          rewards: z.array(z.strictObject({
            item,
            quantity: z.number().int().min(1).max(EXPEDITION_CUSTOM_MAX_ITEMS),
          })).max(ITEM_IDS.length).refine(
            (rewards) => new Set(rewards.map((reward) => reward.item)).size === rewards.length,
            'Expedition rewards must name distinct items',
          ).optional(),
          renown: z.number().int().min(0).max(EXPEDITION_CUSTOM_MAX_RENOWN).optional(),
          failureLoss: z.number().finite().min(0).max(1).optional(),
        }).optional(),
      }).refine(
        (params) => params.expedition === undefined || params.kind === 'expedition',
        'Expedition parameters require kind expedition',
      ),
    }),
    z.strictObject({
      type: z.literal('director.configure'),
      params: z.strictObject({
        enabled: z.boolean().optional(),
        rules: z.strictObject({
          mercy: z.boolean().optional(),
          scarcity: z.boolean().optional(),
          kindness: z.boolean().optional(),
          hubris: z.boolean().optional(),
        }).optional(),
        checkSeconds: z.number().finite().optional(),
        actSeconds: z.number().finite().optional(),
        targetSeconds: z.number().finite().optional(),
        mercyAfterSeconds: z.number().finite().optional(),
        mercyRadius: z.number().finite().optional(),
        kindnessWindowSeconds: z.number().finite().optional(),
        kindnessActs: z.number().finite().optional(),
        hoardMinItems: z.number().finite().optional(),
        hoardFactor: z.number().finite().optional(),
        scarcityBounty: z.number().finite().optional(),
      }).refine(
        (params) => Object.keys(params).length > 0,
        'At least one director setting is required',
      ),
    }),
  ]),
});

// A viewer may create the one character they own. Removal and
// interventions stay with admin, streamer, and system; the world director
// will issue as system.
const PERMISSIONS: Record<CommandSource, readonly CommandType[]> = {
  admin: [
    'character.create', 'character.remove', 'character.spawnCorpse', 'rite.begin',
    'viewer.leaveQueue', ...INTERVENTION_COMMAND_TYPES, ...QUEST_COMMAND_TYPES, 'director.configure',
  ],
  streamer: [
    'character.create', 'character.remove', 'character.spawnCorpse', 'rite.begin',
    ...INTERVENTION_COMMAND_TYPES, ...QUEST_COMMAND_TYPES, 'director.configure',
  ],
  system: [
    'character.create', 'character.remove', 'character.spawnCorpse', 'rite.begin',
    'viewer.leaveQueue', ...INTERVENTION_COMMAND_TYPES, ...QUEST_COMMAND_TYPES, 'director.configure',
  ],
  viewer: ['viewer.join'],
};

export interface CommandDispatcher {
  executeCommand(command: SimulationCommand): Promise<CommandResult>;
}

export interface CommandReceipt {
  fingerprint: string;
  result: CommandResult;
}

// Remembered by issuer and key. A retry returns the stored result. The
// character log is a different record and is not this store.
export interface CommandReceiptStore {
  getReceipt(issuer: CommandIssuer, key: string, now: number): CommandReceipt | undefined;
  putReceipt(
    issuer: CommandIssuer,
    key: string,
    fingerprint: string,
    result: CommandResult,
    now: number,
  ): void;
}

export interface CommandRateLimit {
  limit: number;
  windowMs: number;
}

export interface CommandGatewayOptions {
  onEvents?: (events: DomainEvent[]) => void;
  now?: () => number;
  newId?: () => string;
  receipts?: CommandReceiptStore;
  rateLimit?: CommandRateLimit;
  // Milliseconds one issuer waits between applied commands of a type.
  cooldowns?: Partial<Record<CommandType, number>>;
}

export class CommandGateway {
  private readonly now: () => number;

  private readonly newId: () => string;

  private readonly attempts = new Map<string, number[]>();

  // When each issuer last had a command of each type applied.
  private readonly lastApplied = new Map<string, number>();

  constructor(
    private readonly dispatcher: CommandDispatcher,
    private readonly options: CommandGatewayOptions = {},
  ) {
    this.now = options.now ?? Date.now;
    this.newId = options.newId ?? randomUUID;
  }

  async submit(input: unknown, issuer: CommandIssuer): Promise<CommandResult> {
    const commandId = this.newId();

    const reject = (reason: CommandRejectionReason, message: string): CommandResult => ({
      commandId,
      status: 'rejected',
      reason,
      message,
    });

    const version = (input as { protocolVersion?: unknown } | null)?.protocolVersion;

    if (version !== undefined && version !== COMMAND_PROTOCOL_VERSION) {
      return reject('unsupported_version', `Unsupported command protocol version: ${String(version)}`);
    }

    const parsed = commandRequestSchema.safeParse(input);

    if (!parsed.success) {
      return reject('invalid_command', z.prettifyError(parsed.error));
    }

    const request = parsed.data.command;
    const key = parsed.data.idempotencyKey;
    const fingerprint = JSON.stringify(request);
    const submittedAt = this.now();

    if (key && this.options.receipts) {
      let existing: CommandReceipt | undefined;

      try {
        existing = this.options.receipts.getReceipt(issuer, key, submittedAt);
      } catch (error) {
        return reject('simulation_unavailable', error instanceof Error ? error.message : String(error));
      }

      if (existing) {
        if (existing.fingerprint !== fingerprint) {
          return reject('idempotency_conflict', 'Idempotency key was already used for a different command');
        }

        return existing.result;
      }
    }

    if (!this.allow(issuer, submittedAt)) {
      return reject('rate_limited', `Too many commands from ${issuer.source} ${issuer.id}`);
    }

    if (!PERMISSIONS[issuer.source].includes(request.type)) {
      return reject('forbidden', `${issuer.source} issuers may not ${request.type}`);
    }

    const cooldownKey = `${issuer.source}\0${issuer.id}\0${request.type}`;
    const cooldownMs = this.options.cooldowns?.[request.type];
    const lastApplied = this.lastApplied.get(cooldownKey);

    if (cooldownMs !== undefined && lastApplied !== undefined && submittedAt - lastApplied < cooldownMs) {
      const seconds = Math.ceil((cooldownMs - (submittedAt - lastApplied)) / 1000);
      return reject('on_cooldown', `${request.type} is available again in ${seconds}s`);
    }

    const command = {
      ...request,
      commandId,
      issuer,
      submittedAt,
    } as SimulationCommand;

    let result: CommandResult;

    try {
      result = await this.dispatcher.executeCommand(command);
    } catch (error) {
      return reject('simulation_unavailable', error instanceof Error ? error.message : String(error));
    }

    if (key && this.options.receipts) {
      try {
        this.options.receipts.putReceipt(issuer, key, fingerprint, result, submittedAt);
      } catch (error) {
        return reject('simulation_unavailable', error instanceof Error ? error.message : String(error));
      }
    }

    if (result.status === 'applied' && cooldownMs !== undefined) {
      this.lastApplied.set(cooldownKey, submittedAt);
    }

    if (result.status === 'applied' && result.events.length > 0) {
      this.options.onEvents?.(result.events);
    }

    return result;
  }

  // Milliseconds until each cooled command type is free again for this issuer.
  remainingCooldowns(
    issuer: CommandIssuer,
    types: readonly CommandType[] = [...INTERVENTION_COMMAND_TYPES, ...QUEST_COMMAND_TYPES],
    at = this.now(),
  ): Record<string, number> {
    const remaining: Record<string, number> = {};

    for (const type of types) {
      const cooldownMs = this.options.cooldowns?.[type];
      const lastApplied = this.lastApplied.get(`${issuer.source}\0${issuer.id}\0${type}`);

      remaining[type] = cooldownMs !== undefined && lastApplied !== undefined
        ? Math.max(0, cooldownMs - (at - lastApplied))
        : 0;
    }

    return remaining;
  }

  // One window per issuer. A remembered retry does not take a slot.
  private allow(issuer: CommandIssuer, at: number): boolean {
    const policy = this.options.rateLimit;

    if (!policy) return true;

    const bucket = `${issuer.source}\0${issuer.id}`;
    const recent = (this.attempts.get(bucket) ?? []).filter((time) => at - time < policy.windowMs);

    if (recent.length >= policy.limit) {
      this.attempts.set(bucket, recent);
      return false;
    }

    recent.push(at);
    this.attempts.set(bucket, recent);
    return true;
  }
}
