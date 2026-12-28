# Communication Architecture

**Status:** Active implementation — foundational communication  
**Version:** 1.2  
**Last updated:** 2026-12-15

## 1. Purpose

Define how the application server, simulation worker, browser and future streaming-platform adapters communicate without sharing ownership of authoritative gameplay state.

The communication architecture separates simulation execution from networking and presentation.

The simulation worker owns authoritative gameplay state. The application server coordinates communication, while browser clients receive world state and render it.

The current implementation supports worker lifecycle messages, world snapshots, incremental deltas, browser WebSocket connections, and a validated command contract that produces domain events.

A local command API accepts a registered viewer's character create. Twitch IRC can ingest chat when configured. YouTube and Kick adapters remain future work.

---

## 2. Communication boundaries

| Boundary | Current mechanism | Responsibility | Status |
|---|---|---|---|
| Server ↔ simulation worker | Node.js worker message channel | Lifecycle, snapshots, deltas and errors | Implemented |
| Browser ↔ server | WebSockets (`ws`) | Initial state and incremental updates | Implemented |
| Local tools ↔ server | HTTP (Fastify), `127.0.0.1:8767` | Read-only inspection of status and entities | Implemented |
| Local tools ↔ server | HTTP (Fastify), `127.0.0.1:8768` | Register a viewer and submit that viewer's commands | Implemented |
| Browser ↔ server APIs | HTTP | Configuration and non-streaming operations | Planned |
| Platform ↔ server | Twitch IRC (optional); HTTP normalized chat | Receive chat and map platform identities | Partially implemented |
| Server ↔ persistence | `node:sqlite` in the server process | Save and restore the world, and retain the character log | Implemented |

The browser never communicates directly with the worker.

Platform adapters must never directly mutate simulation state.

The server distributes simulation updates but does not own or modify authoritative gameplay state.

### Inspection API

`apps/server/src/inspection-server.ts` is a read-only Fastify server on `127.0.0.1:8767` (`SIMSAND_INSPECT_PORT`). It has no authentication, so it must not be bound to a public interface.

| Route | Source | Response |
|---|---|---|
| `GET /status` | Worker `world.status.request`, plus server state | Uptime, browser clients, last save, and the `SimulationStatus` |
| `GET /entities` | The server's cached snapshot | Tick, count, and each entity's id, position, name, profession, action, lifecycle, sprite, condition flags, inventory, destination, and viewerId. Query: `near=x,y` with optional `radius` (Chebyshev tiles, default 1), `lifecycle=alive\|dead`, `q` fuzzy name or id |
| `GET /entities/:id` | Worker `world.inspect.request` | `EntityInspection` (movement, appearance, profile, action, relationships, viewer id, and further per-character `details`), or 404 |
| `GET /entities/:id/history` | Retained page plus the worker's live page, merged by id | That character's log newest first. Same paging as `/events` (`before`, `limit`, `type`); response includes `next` and optional `summary`. 404 if the entity is missing |
| `GET /entities/:id/chronicle` | Full retained+live history for that character, scored | Chronicle entries over the full window (not the paged history), or 404 |
| `GET /economy` | The server's cached snapshot | Live piles, returning sites, and held/piled item tallies |
| `GET /chronicle` | The server's in-memory feed | The newest 50 feed-tier entries since the server started, oldest first |
| `GET /events` | Retained page plus the worker's live page, merged by id | World-wide log newest first. Query: `before` (sequence), `limit` (1–500, default 50), `type` (comma-separated), `participant`. Response includes `next` (pass back as `before`) or null, and a `summary` when the chronicle scores the event |
| `GET /admin` | Static HTML | Localhost log browser over `/events` |
| `GET /dashboard` | Static HTML | Localhost inspection overview: timer, save version, characters, health graphs, event counts, same-version checkpoint comparison, and a selected-character panel with a tracking view of that villager and their needs, personality, attributes, profession, inventory, quests, expeditions, location, relationships, beliefs, memories, and actions |
| `GET /village` | The server's cached snapshot | Map, piles, shelters, and in-village entities for the dashboard tracking view |
| `GET /overview` | Worker overview + status + retained/live event counts | Current iteration health for the dashboard |
| `GET /overview/history` | In-memory samples, seeded from `inspection_samples` | Time series for the dashboard graphs |
| `GET /iterations` | Live overview plus latest save and backups | Checkpoints tagged comparable when the save version matches |
| `GET /entities/:id/stats` | Retained counts plus unsaved live events, and the inspected character | Event totals and relationship averages for one character |

The worker sends `world.chronicle` with entries scored from log events written since its previous batch. The server forwards feed-tier entries to every browser and sends the current feed to a browser right after its first snapshot.

If the worker doesn't answer within 2 seconds, the routes that query it return 503 with `simulation_unavailable`.

### Logging

The server writes timestamped log lines through `apps/server/src/logger.ts`, filtered by `SIMSAND_LOG_LEVEL` (default `info`). Every minute (`SIMSAND_STATUS_INTERVAL_MS`) it logs one status line: tick, population, browser clients, mean and maximum tick time, and last save. If ticks were dropped since the previous report, it also logs a warning. Periodic saves and snapshot receipt are logged at `debug`.

---

## 3. Message categories

Keep these concepts distinct:

- **Command:** A request for the simulation to attempt an action.
- **Domain event:** A fact that the simulation says occurred.
- **State delta:** A compact description of changed state for clients.
- **Snapshot:** A consistent representation of current state.
- **Lifecycle message:** Worker readiness, shutdown or failure.

A command can fail. A domain event describes an outcome, not an intention.

### Current implementation

The current protocol supports:

- Worker lifecycle messages.
- Simulation startup configuration.
- Pause and resume.
- Snapshot requests.
- Full world snapshots.
- Incremental world deltas.
- Simulation errors.
- Commands (`character.create`, `character.remove`, interventions, and `director.configure`) with an applied or rejected result.
- Thin `DomainEvent` receipts on applied results (distinct from the durable simulation log).

---

## 4. Worker protocol

**Status: Implemented — foundational protocol**

Worker communication uses Node.js `worker_threads` message passing.

The message contracts are defined in `packages/shared`.

### Server to worker

| Message | Purpose |
|---|---|
| `world.start` | Initialize and start the simulation |
| `world.pause` | Pause simulation advancement |
| `world.resume` | Resume simulation advancement |
| `world.snapshot.request` | Request a full world snapshot |
| `world.persist.request` | Request the complete state needed to save the world, tagged with a `requestId` |
| `world.command` | A validated `SimulationCommand` for the simulation to apply or reject |
| `world.status.request` | Request the current `SimulationStatus`, tagged with a `requestId` |
| `world.inspect.request` | Request full details for one entity by stable ID, tagged with a `requestId` |
| `world.inspect.history.request` | Request the participant-indexed log for one entity, tagged with a `requestId` |
| `world.inspect.log.request` | Paged world log query (`LogQuery`), tagged with a `requestId` |
| `world.persist.ack` | Confirms which event ids from the last save are durably stored; clears worker `pendingLog` |

The `world.start` message optionally includes:

- `seed`
- `population`
- `restore`: a `PersistedWorld` to resume instead of generating a new one

Without `restore`, the worker uses `seed` and `population` to generate a new world.

### Worker to server

| Message | Purpose |
|---|---|
| `world.ready` | Indicates that the simulation has initialized |
| `world.snapshot` | Full world state |
| `world.delta` | Incremental entity updates |
| `world.chronicle` | Chronicle entries scored from log events since the previous publish batch |
| `world.persisted` | The `PersistedWorld` for a `world.persist.request`, with the same `requestId`, plus `pendingEvents` overflow from the live log cap |
| `world.command.result` | The `CommandResult` for a `world.command`, matched by `commandId` |
| `world.status` | Tick, clock, pause state, population and tick timing for a `world.status.request` |
| `world.inspected` | An `EntityInspection`, or `null` if no entity has that ID |
| `world.inspected.history` | Log events for one entity, or `null` if no entity has that ID |
| `world.inspected.log` | Paged log slice for a `world.inspect.log.request`, or an error when the query is invalid |
| `world.error` | Simulation error information |

The current message types are represented as TypeScript discriminated unions.

### Current message contracts

The shared package currently defines the following concepts:

- `ServerToWorkerMessage`
- `WorkerToServerMessage`
- `EntitySnapshot`
- `WorldSnapshot`
- `WorldDelta`
- `PersistedWorld` and `PersistedEntity`
- `CommandRequest`, `SimulationCommand` and `CommandResult`
- `DomainEvent`
- `SimulationStatus` and `EntityInspection`
- `WorldMapData` and `TERRAIN_TYPES`

The exact definitions are maintained in:

`packages/shared/src/index.ts`

The simulation worker and server import these shared types rather than duplicating message definitions.

---

## 5. Message envelope and protocol versioning

**Status: Planned**

The original architecture proposes a standard message envelope:

```ts
type MessageEnvelope<TType extends string, TPayload> = {
  protocolVersion: number;
  type: TType;
  messageId: string;
  correlationId?: string;
  sentAt: number;
  payload: TPayload;
};
```

This standard envelope has not yet been implemented.

For the current foundational implementation, messages use a simpler structure containing:

- `type`
- `data`

A versioned envelope should be introduced when the communication protocol becomes more complex or requires compatibility across independently deployed clients and services.

Use timestamps for diagnostics and transport context, not as the authoritative simulation clock.

TypeScript types alone do not validate runtime data. External command input is validated at runtime (section 6). Other boundaries should add validation when they start accepting untrusted messages.

---

## 6. External command lifecycle

**Status: Implemented — local viewer create, Twitch IRC, moderation basics**

External callers will submit commands through the application server.

The intended lifecycle is:

```text
Platform event / browser request
              |
       Normalize input
              |
     Authenticate identity
              |
 Validate syntax and parameters
              |
  Check permissions and limits
              |
      Create command envelope
              |
       Send to simulation
              |
   Simulation checks world state
              |
        Apply or reject
              |
      Emit result / domain event
              |
    Persist, notify and present result
```

The server performs transport, identity, syntax, permission and abuse checks.

The simulation performs gameplay validation and determines the actual outcome.

### Current implementation

`CommandGateway` (`apps/server/src/command-gateway.ts`) is the server-side entry point. Its `submit(input, issuer)` takes untrusted input plus an issuer identity that the server has already established:

```json
{
  "protocolVersion": 1,
  "command": {
    "type": "character.create",
    "params": { "characterId": "visitor-0001", "x": 32, "y": 32 }
  }
}
```

The gateway checks, in order:

1. `protocolVersion` equals `COMMAND_PROTOCOL_VERSION` (currently 1). Otherwise `unsupported_version`.
2. The command matches a strict Zod schema. Unknown fields, unknown types, malformed IDs and out-of-range values are rejected as `invalid_command`. An optional `idempotencyKey` uses the same id shape as a character id.
3. A remembered `idempotencyKey` for this issuer returns the stored `CommandResult` without contacting the simulation. The same key with a different command is `idempotency_conflict`. A remembered retry does not count against the rate limit.
4. The issuer is over the rate limit (`SIMSAND_COMMAND_RATE_LIMIT` commands per `SIMSAND_COMMAND_RATE_WINDOW_MS`, both defaulting to 10 and 60 seconds). Otherwise `rate_limited`. The window is kept in memory and starts again when the process restarts.
5. The issuer's source is permitted to issue the command type. Otherwise `forbidden`.
6. The issuer is not cooling down from an applied command of the same type. Each intervention has a cooldown of `SIMSAND_INTERVENTION_COOLDOWN_MS` (default 30 seconds) per issuer. Otherwise `on_cooldown`. Only an applied command starts the cooldown. Cooldowns are kept in memory and reset when the process restarts.

It then adds a `commandId`, the issuer and `submittedAt`, and sends the command to the worker. The worker handles it between ticks and either applies it or rejects it with a gameplay reason (`character_exists`, `character_not_found`, `character_dead`, `out_of_bounds`, `tile_unavailable`, `viewer_has_character`, `invalid_issuer`). If the worker is unavailable or does not reply within 2 seconds, the result is `simulation_unavailable`.

When the request carried an idempotency key, the server stores that result in `command_receipts` for `SIMSAND_COMMAND_RECEIPT_MS` (default one day). The stored row is the command result, not a character-log event. A later retry, including after a restart inside that day, receives the same result.

The command types are:

| Command | Parameters | Allowed sources |
|---|---|---|
| `character.create` | `characterId`, `x`, `y`, optional `velocityX`, `velocityY`, `color` | admin, streamer, system |
| `viewer.join` | `displayName` | viewer |
| `viewer.leaveQueue` | `viewerId` | admin, streamer, system |
| `character.remove` | `characterId` | admin, streamer, system |
| `intervention.bless` | `characterId` | admin, streamer, system |
| `intervention.curse` | `characterId`, `need` (`hunger`, `thirst` or `fatigue`) | admin, streamer, system |
| `intervention.bounty` | `x`, `y` (integer tile), optional `quantity` 1–5 (default 3) | admin, streamer, system |
| `intervention.gift` | `characterId`, `item`, `quantity` 1–5 | admin, streamer, system |
| `director.configure` | Optional `enabled`, `rules`, and threshold numbers | admin, streamer, system |
| `quest.assign` | `characterId`, optional `kind` (`greet`, `explore`, `visit`, `expedition`), optional `expedition` overrides (see below) | admin, streamer, system |

With `kind: 'expedition'`, `quest.assign` accepts an optional `expedition` object: `id`, `difficulty` (`easy`, `medium`, `hard`), `durationSeconds` (1–3600), `successChance` (0–1), `rewards` (distinct items, 1–10 each), `renown` (0–5), and `failureLoss` (0–1). Omitted fields use the villager's choice and the selected difficulty's defaults. An explicit expedition id may send a follow-on the villager has not yet unlocked. The streamer panel exposes these controls.

The world director issues interventions as `{ source: 'system', id: 'world-director' }` from inside the simulation, through `executeCommand` rather than the gateway. Only it sets the command's `reason`; the gateway schema has no such field. `director.configure` changes the running settings only; process restart reloads `SIMSAND_DIRECTOR*`.

A viewer joins with `viewer.join` (chat `!join`). That enqueues under the permanent living cap; spawn happens later via repopulation. One viewer may hold at most one living or queued character (`viewer_has_character` / `viewer_queued`). Requeue is allowed only after the body is gone. Ban drops the queue entry. Viewers cannot create or remove characters directly.

`createCommandServer` (`apps/server/src/command-server.ts`) is a Fastify server on `SIMSAND_COMMAND_HOST` (default `127.0.0.1`) port `SIMSAND_COMMAND_PORT` (default `8768`). Viewer and moderation routes stay unauthenticated and should stay on loopback or behind another gate. Streamer routes accept an optional shared secret: when `SIMSAND_STREAMER_TOKEN` is set, every `/streamer/*` request needs `Authorization: Bearer <token>` (compared with `timingSafeEqual`). When unset, streamer routes stay open for the local Vite proxy. `SIMSAND_COMMAND_CORS_ORIGIN`, when set, adds CORS allow-origin/methods/headers and answers `OPTIONS` so a separately hosted static client can call the API. The production client reads `VITE_SIMSAND_COMMAND_URL` as the command base (empty keeps relative `/streamer…` paths), takes `?token=` once into `sessionStorage`, and sends the bearer on streamer fetches.

| Route | What it does |
|---|---|
| `POST /viewers` | Stores a viewer with a server-issued id and the display name from the body. Returns that record. |
| `POST /viewers/:id/commands` | Submits the body to `CommandGateway` as `{ source: 'viewer', id }`. Unknown viewers are 404. The response is the `CommandResult`. |
| `POST /streamer/commands` | Submits the body to `CommandGateway` as `{ source: 'streamer', id: 'local-streamer' }`. Bearer token required when configured. The response is the `CommandResult`. |
| `GET /streamer/cooldowns` | Remaining intervention cooldown ms for the local streamer. Bearer token required when configured. |
| `GET /streamer/director` | Live director config from the simulation worker. Bearer token required when configured. |
| `POST /platform/chat` | Accepts a `NormalizedChatMessage`. Maps the platform user to a viewer when needed, parses `!join`, and submits through the gateway. Returns the outcome plus a `feedback` string (or null when ignored). |
| `POST /moderation/bans` | Bans a viewer or platform account. Writes an audit row. Does not remove the character. |
| `POST /moderation/unbans` | Clears a ban for a viewer or platform account. |
| `GET /moderation/actions` | Lists recent moderation audit rows. |

The command body cannot set the issuer. It may set `idempotencyKey`. Normalized chat uses `POST /platform/chat` or the optional Twitch IRC adapter.

---

## 7. Command properties

**Status: Partially implemented**

`SimulationCommand` currently carries the command ID, issuer source and ID, target stable entity ID, typed parameters and submission timestamp. The request may also carry an idempotency key, which the server stores with the result and does not pass into the simulation. Expiry and voting windows are not yet implemented.

Commands should eventually support:

- Unique command ID.
- Issuer identity and source.
- Target stable entity ID where relevant.
- Typed parameters.
- Submission timestamp.
- Optional expiry or voting-window identifier.
- Permission context or server-validated actor role.
- Idempotency/deduplication key where duplicate delivery is possible.

Do not trust a client-provided role or permission claim.

The server must derive authorization from authenticated platform or application identity.

---

## 8. Domain events

**Status: Partially implemented — initial contracts**

Events are emitted after an authoritative outcome occurs.

Example event names:

```text
character.created
character.joined
character.moved
character.stole
character.died
relationship.formed
item.transferred
settlement.founded
faction.created
```

An event should identify:

- Event type.
- Stable event ID.
- Simulation tick.
- Simulation time.
- Relevant entity IDs.
- Event-specific payload.

Only selected events need durable storage. Transient movement updates should not become an unbounded event log.

### Current implementation

`DomainEvent` in `packages/shared` defines thin command receipts: `character.created`, `character.removed`, `intervention.applied`, `director.configured`, and `quest.assigned` each carry a `logEventId` pointing at the simulation log fact (create/remove also write `character.created` / `character.removed` log types). Queue receipts (`viewer.queued`, `viewer.left_queue`) stay receipt-only. Each event has an `eventId`, `type`, `version` (`DOMAIN_EVENT_VERSION`, currently 1), `tick`, `elapsedSeconds`, `causedByCommandId` when a command caused it, and a typed `payload`.

The simulation attaches these receipts only when a command is applied, and returns them in the applied `CommandResult`. They are not the durable character log.

Authoritative world facts are `SimulationLogEvent` records. The worker writes them during play; the server retains them in SQLite and merges them with the live log for inspection, chronicle scoring, and the `/admin` browser. Chronicle and inspection consume log events; browsers receive scored `world.chronicle` batches and state deltas, not every log row.

---

## 9. WebSocket client protocol

**Status: Implemented — foundational protocol**

Browser clients communicate with the server using WebSockets.

The current browser WebSocket endpoint listens on port `8766`.

### Connection lifecycle

When a browser connects:

1. The WebSocket server accepts the connection.
2. The server checks whether a cached world snapshot exists.
3. If available, the server sends the latest full snapshot.
4. The client initializes or updates its renderer.
5. Subsequent incremental deltas are broadcast to connected clients.

When a client disconnects, the server logs the disconnection.

The simulation continues independently of browser connections.

### Initial snapshots

A full snapshot includes the static tile map, which the client draws as terrain. Deltas never carry the map.

The server caches the latest full snapshot received from the simulation worker, then folds each broadcast delta into that cache. Deltas carry absolute entity positions, so the cache stays aligned with the worker without a new full snapshot on every tick.

A client that connects later receives this current snapshot, then the same subsequent deltas as every other client. It does not have to reconstruct the world from the startup snapshot plus a partial delta history.

### Reconnection

When the connection closes, the browser client reconnects automatically. Retries start at 500 ms and double up to a 5 second cap. The delay resets after a successful connection.

On each new connection the client ignores deltas until the server's snapshot arrives. It then replaces its whole entity set with that snapshot, so sprites for entities that no longer exist are removed, and resumes applying deltas.

Restarting the server restores the last saved world, and reconnecting clients receive its snapshot.

### Incremental updates

The worker periodically generates deltas containing changed entities.

The server broadcasts these updates to connected browser clients.

The current delta format includes:

- Simulation tick.
- World time (`elapsedSeconds`), so a client can follow the day clock.
- Changed entity snapshots, including newly created entities.
- `removed`: stable IDs of entities that no longer exist.

The browser applies these updates to the PixiJS renderer, destroying the sprites of removed entities. The server applies the same updates to its cached snapshot, so later clients never receive removed entities.

### Current limitations

The following remain future improvements:

- WebSocket authentication and authorization.
- Subscription management for multiple worlds.
- Client-originated commands.
- Protocol version negotiation.
- Sequence numbers and missed-update detection.
- Explicit resynchronization requests.
- Event notifications separate from state deltas.

The client currently assumes that received messages follow the expected protocol.

---

## 10. Platform adapters

**Status: Partially implemented — Twitch IRC and normalized chat ingest**

Each streaming platform adapter should convert platform-specific payloads into platform-independent messages.

For example:

```ts
type NormalizedChatMessage = {
  platform: "twitch" | "youtube" | "kick";
  platformUserId: string;
  platformUsername: string;
  displayName: string;
  messageId: string;
  text: string;
  receivedAt: number;
};
```

The command processor should not contain platform-specific parsing logic.

Adding a platform should primarily mean implementing an adapter and mapping its identities.

Twitch is the intended initial integration, with YouTube and Kick potentially supported later.

`NormalizedChatMessage` is defined in `packages/shared`. `POST /platform/chat` on the command API validates that shape and runs the shared chat-command parser. `TwitchIrcAdapter` (`apps/server/src/twitch/adapter.ts`) connects to Twitch IRC when `SIMSAND_TWITCH_CHANNEL`, `SIMSAND_TWITCH_NICK`, and `SIMSAND_TWITCH_TOKEN` are all set. IRC PRIVMSG lines are parsed in `apps/server/src/twitch/parse-irc.ts`. The adapter does not call the simulation; it only emits normalized messages and can send a channel reply. The first supported chat command is bare `!join` (legacy args are ignored). It submits `viewer.join` with the viewer's display name. After processing, `viewerFeedback` builds a short `@username` reply for queued, rejected, banned, and invalid joins. Twitch posts that reply; the local chat route returns it as `feedback`.

---

## 11. Validation and versioning

**Status: Partially implemented**

The current implementation uses shared TypeScript contracts to keep worker and browser message structures consistent.

External command input is validated with Zod and carries a `protocolVersion`. Domain events carry a `version`. Persisted worlds are checked against their schema version on load. Worker and browser messages are still trusted without runtime validation.

Future requirements:

- Use Zod schemas for runtime validation at boundaries.
- Version message contracts.
- Reject malformed or unsupported messages clearly.
- Keep internal ECS component layouts out of public contracts.
- Prefer stable IDs and domain-level payloads over runtime ECS handles.
- Add compatibility rules before changing persisted or externally consumed formats.

TypeScript provides compile-time checks but does not validate arbitrary runtime data.

This distinction becomes particularly important when accepting browser requests, platform events and persisted data.

---

## 12. Error handling

**Status: Partially implemented**

The current implementation supports basic worker error reporting.

The worker can send a `world.error` message containing an error message.

The server receives and logs worker errors.

The server also listens for worker runtime errors and exit events.

Future error classifications should include:

- Invalid message.
- Unsupported protocol version.
- Unauthenticated or unauthorized request.
- Rate limited or duplicate command.
- Invalid gameplay request.
- Worker unavailable.
- Internal simulation failure.
- Persistence failure.

Return useful, safe feedback to the requester.

Keep diagnostic detail in server logs rather than exposing internal stack traces to viewers.

---

## 13. Initial implementation scope

The initial communication milestone focused on:

- Worker lifecycle messages.
- Simulation startup.
- Pause and resume.
- Snapshot request and response.
- Entity deltas.
- Worker error reporting.
- Browser WebSocket connections.
- Initial snapshots for newly connected clients.
- Broadcasting incremental updates.

### Progress

The foundational communication layer is implemented.

The server can start the simulation worker, receive snapshots and deltas, cache the latest snapshot and broadcast updates to browser clients.

The browser receives the initial snapshot and subsequent deltas and uses them to update the PixiJS renderer.

An end-to-end test (`apps/server/src/headless.e2e.test.ts`) runs the real server on random ports with a temporary database. With no browser attached, it checks that the tick advances. It then connects a WebSocket client, receives the snapshot, disconnects, and checks that the tick keeps advancing. Finally it checks for a clean save and exit on SIGTERM.

Remaining communication work (aligned with post–Milestone 10 deferrals):

- A versioned envelope for worker and browser messages.
- Runtime validation for trusted worker/browser WebSocket payloads (external commands already use Zod).
- YouTube and Kick adapters beside Twitch IRC and `POST /platform/chat`.
- Deeper public auth for inspection, viewer, and moderation routes beyond localhost-trust and the optional streamer bearer token.

Command entry (local command API, Twitch, normalized chat), the retained simulation log, and chronicle delivery are implemented.

---

## 14. Communication principles

1. Keep authoritative simulation state inside the worker.
2. Keep browser clients and platform adapters separate from simulation internals.
3. Use shared contracts for communication across process boundaries.
4. Distinguish commands, domain events, deltas and snapshots.
5. Send full snapshots for initialization and incremental updates for ongoing state changes.
6. Validate external data at runtime boundaries.
7. Keep protocol complexity proportional to actual requirements.
8. Never treat a requested action as a successful gameplay outcome until the simulation confirms it.
9. Keep network operations outside the simulation tick loop.
10. Version public or persisted contracts before compatibility becomes a problem.

The communication layer should remain simple while the simulation foundation is being developed, but must provide clear boundaries for future commands, events, platform integrations and persistence.