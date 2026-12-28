# Implementation Roadmap

**Status:** Milestone 19 complete — Milestone 20 Emergence trials is next  
**Version:** 1.38  
**Last updated:** 2026-12-29  
**Next:** Milestone 20 Emergence trials (`docs/roadmap/notes/20-from-19.md`). Milestone 22 Village specialization and external trade can also start, since it depends only on Milestone 18.

## Guiding approach

Build a working vertical slice before implementing the full world. Each milestone should leave the project in a runnable, testable state.

Do not create every future package or directory in advance. Add structure when a real implementation boundary appears.

Prioritize a functioning implementation over speculative infrastructure. Establish clear architectural boundaries early, but only introduce complexity when there is a concrete requirement.

The roadmap is a sequence of development goals, not a commitment to implement every future system exactly as currently described.

---

## Milestone 01 — Simulation foundation

**Goal:** Start the server, open a browser and watch 20 independently simulated entities move around a top-down grid.

**Status: Complete**

### Scope

1. Create the pnpm workspace and shared TypeScript configuration. **Implemented**
2. Add the four initial packages: server, client, simulation and shared. **Implemented**
3. Initialize an ECS world using bitECS. **Implemented**
4. Add identity, position, velocity and appearance components. **Implemented**
5. Generate 20 seeded test entities. **Implemented**
6. Implement a fixed 100 ms simulation timestep. **Implemented**
7. Implement a basic simulation loop with fixed-timestep accumulation and catch-up limits. **Implemented**
8. Establish world dimensions and movement boundaries. **Implemented**
9. Run the simulation in a dedicated Node worker thread. **Implemented**
10. Define typed worker lifecycle, snapshot, delta and error messages. **Implemented**
11. Expose a WebSocket endpoint that sends an initial snapshot and subsequent deltas. **Implemented**
12. Render the world and moving placeholder entities using PixiJS. **Implemented**
13. Verify multiple browser clients observe the same authoritative world. **Verified**
14. Implement basic snapshot save/restore with SQLite. **Implemented**
15. Add headless simulation tests and a 1,000-entity performance test. **Implemented**

### Current implementation

The project currently has:

- A pnpm TypeScript monorepo.
- A Node.js application server.
- A dedicated simulation worker thread.
- A bitECS-based simulation world.
- Identity, position, velocity and appearance components.
- Seeded generation of 20 entities.
- A fixed 100 ms simulation timestep.
- A basic movement system in which entities bounce off the world boundaries.
- A simulation loop with bounded catch-up ticks.
- Full world snapshots and incremental entity deltas.
- Shared TypeScript message contracts.
- A WebSocket server on port 8766.
- Cached snapshots for newly connected browser clients.
- A PixiJS browser renderer displaying the moving entities.
- A seeded 64 × 64 tile map of grass, dirt, water, rock and camp, sent in snapshots and saved with the world.
- SQLite snapshot persistence with periodic and shutdown saves.
- A validated command contract (character create and remove) that produces domain events.
- Timestamped server logging with a status line every minute and a warning when ticks are dropped.
- A read-only inspection API on `127.0.0.1:8767` for status, the entity list and individual entities.
- An end-to-end test that runs the real server with no browser, connects and disconnects a client, and confirms the simulation keeps advancing.

### Carried forward

These were deliberately left out of Milestone 01:

- A public entry point for commands, rate limits and deduplication (Milestone 07).
- Durable storage of the simulation log (Milestone 06). Command receipts (`character.created`, `character.removed`) are still only returned on the command result.
- Terrain affecting movement, navigation and LDtk map loading.
- Inspection beyond the read-only API, such as an admin UI (Milestones 02 and 10).

### Definition of done

- [x] Workspace installs successfully.
- [x] Server and client run independently.
- [x] 20 entities are created from a known seed.
- [x] Entities move using a fixed timestep.
- [x] Simulation runs in a dedicated worker thread.
- [x] Simulation runs without a browser connected.
- [x] Browser receives an initial snapshot and subsequent deltas.
- [x] Browser renders the moving entities.
- [x] Two browser tabs observe the same authoritative world.
- [x] Reconnection receives current state and resumes updates.
- [x] Entity creation and removal are represented correctly in client updates.
- [x] A basic snapshot can be restored after restart.
- [x] Headless tests cover the foundational simulation behaviour.
- [x] A 1,000-entity test completes within an acceptable performance budget.
- [x] Standard external command contracts are defined and tested.
- [x] Initial domain-event contracts are defined.
- [x] A basic tile map represents the world.
- [x] An automated test confirms the simulation continues independently of browser connections.
- [x] Minimal simulation logging and inspection are available.

The milestone is complete when the foundational simulation can run independently, recover its state, and serve multiple browser clients without compromising authoritative state ownership.

---

## Milestone 02 — Character foundation

**Status: Complete**

Add character identity, appearance references, attributes, personality, needs and basic lifecycle.

Establish data ownership and validation before building complex AI.

### Current implementation

A character now has a profile stored on its entity and saved with the world:

- A seeded name, from the world seed and the character's stable ID.
- Seven attributes, integers from 1 to 10.
- Ten personality traits, each from 0 to 1.
- Three basic needs (hunger, thirst and fatigue), from 0 (satisfied) to 1 (critical). New characters start comfortable.
- A lifecycle state, `alive` or `dead`. Dead characters stay in the world but do not move, eat, drink or age.

The profile is generated inside the simulation, validated when a character is created or a save is loaded, and returned by the inspection API. Version 2 saves gain profiles on load, generated from the seed, and the next save stores them.

Fatigue rises while a character moves and falls while they rest. Constitution is the first derived statistic: it sets the fatigue rate, which inspection reports. A character rests at fatigue 0.8 and starts moving again at 0.3, shown as a circle. Hunger and thirst rise the same way, and the world feeds and waters a character once a need reaches 0.8, until it falls to 0.3. They stop while eating or drinking, drawn with a ring. The resting, eating and drinking flags are saved, because the same need value occurs on the way up and the way down. Seeking water, land and a camp, and choosing among the needs, is Milestone 03.

A character's age increases while they are alive. Constitution sets the lifespan: 6 hours for each point, so constitution 1 lives 6 hours and constitution 10 lives 60 hours. `SIMSAND_LIFESPAN_PER_CONSTITUTION_SECONDS` changes that length, and the hunger, thirst and fatigue speeds have matching variables in the same place. A new character's starting age is seeded, on its own stream, and is always short of the lifespan. Reaching the lifespan sets them to dead and clears rest, eating, drinking and working. The client draws a dead character as an X. Older saves gain a seeded age on load. Nothing replaces a character who has died. The current save format is version 12, described under Milestone 03.

Appearance stores a named sprite from a small catalog (`wanderer`, `scout`, `keeper`), chosen from the world seed and the character's ID on a stream that does not change the profile. The renderer draws them as a square, a diamond and a triangle. A resting character is still a circle, so the state stays readable. Older saves stored a numeric sprite that was always 1; loading one assigns the seeded name. Format 31 renames the former `elder` look to `keeper`.

Initial scope:

- Character identity and persistent identifiers.
- Character appearance and sprite references.
- Core attributes and derived statistics.
- Personality traits.
- Basic needs.
- Character lifecycle states.
- Character creation and initialization.
- Character data validation.
- Initial character-focused inspection tools.

Avoid implementing complex decision-making at this stage. The goal is to establish a reliable character model that future systems can build upon.

### Definition of done

- [x] Characters have stable IDs and seeded names.
- [x] Appearance uses named sprite references.
- [x] Core attributes are stored, validated and persisted.
- [x] Derived statistics are defined by a system that uses them.
- [x] Personality traits are stored, validated and persisted.
- [x] Basic needs are stored, validated and persisted.
- [x] Needs change over time and can recover.
- [x] Lifecycle state is stored, and dead characters do not move.
- [x] The simulation itself changes lifecycle state. A character dies on reaching the lifespan their constitution sets.
- [x] Character creation fills in a valid profile.
- [x] Character data is validated at creation and when a save is loaded.
- [x] Inspection shows a character's full profile.

---

## Milestone 03 — Autonomous behaviour

**Status: Complete**

Implement a small utility-based action system with a few actions such as idle, move, eat, rest and work.

### Current implementation

A living character chooses one action: `idle`, `move`, `eat`, `rest`, `drink` or `work`. Each is a definition giving its score, when it can be chosen, how long it continues, and the flag it sets. Eat, drink and rest also say when that need is urgent. The score for eat, rest and drink is that need. Work scores industriousness times the comfort that is left once every need is quiet, and it can be chosen only while standing on a camp. Idle and move share that same comfort, split by curiosity, so an incurious character stands and a curious one walks. Ties go to eat, then drink, then rest, then work, then move. The choice is kept for at least 5 seconds, and a meal, drink or rest continues until that need falls to 0.3. A visit at a camp ends as soon as any need rises past 0.3, and that ending is a completion, so the visit can start again once the need is quiet. A need at 0.8 interrupts immediately, and the action it cuts off cannot be chosen again for 20 seconds. Finishing a meal, drink, rest or visit does not start that cooldown. Only one of those recoveries happens at a time. The needs system applies the rates and no longer starts or stops the choice. Work does not change those rates. Each character also carries a stable bias of at most 0.05 on every score, taken from the world seed and their id, so two characters with the same needs can choose differently. A pressing need still outranks that bias. A meal, drink or rest can only be chosen while that need is still above 0.3, so the bias cannot start a recovery the character would not keep. Drink also requires standing on water. A meal or a rest happens on land, so neither can start in the water, and one already underway there ends immediately as a failure. While thirst is above 0.3 a living character will not idle when a water route exists: on dry ground they walk toward the nearest water, and in the water they can drink. Once thirst is back to 0.3 they walk toward the nearest land instead of standing in it. While every need is at or below 0.3, a camp route exists, and work outranks idle and move, they walk to the nearest camp and work there. A lazy incurious character stands instead, and a lazy curious one keeps walking. All three targets come from one route built for the map. The route walks around rock, and a step onto rock turns back. A map with no way through does not start that walk, and records the drink as failed. Thirst at 0.8 interrupts only when that drink is possible, and hunger or fatigue at 0.8 interrupts only on land. Idle stays available on land when they are not thirsty and have no camp to reach, and after death. Finishing an action records that it completed. An interruption records that it was interrupted, which is what starts the cooldown. A meal or rest that cannot continue where they stand, and a drink, meal or rest they would take but have no route to start, are recorded as failed and do not start that cooldown. Inspection shows the action, the biased scores, which actions are available, any cooldowns, and how the previous action ended. The bias is derived, not saved. The choice, the working flag and the outcome are saved (format version 12). A version 11 save gains camps on grass that nobody is standing on, a work cooldown of zero, and a clear working flag, and keeps its water, dirt and rock. A version 10 save gains rock on grass that nobody is standing on. A version 9 save has no outcome yet. A version 7 save takes the action that matches its flags, preferring whichever need is higher when more than one flag is set. What that visit yields is Milestone 05.

Initial scope:

- Utility-based action selection.
- Action definitions and execution.
- Action prerequisites.
- Action commitment and interruption.
- Cooldowns.
- Failure handling.
- Seeded variation.
- Basic need-driven behaviour.
- Behaviour inspection and debugging.

Characters should make autonomous decisions without relying on an LLM for the critical simulation loop.

The goal is to establish a small but convincing autonomous behaviour cycle before introducing more complex systems.

Closing this milestone defers the eight unread personality traits.
Sociability, empathy, loyalty and honesty wait for Milestone 04.
Aggression and courage wait for conflict, greed for Milestone 05,
ambition for goals. They stay stored stubs.

Regression for this cycle is in
`packages/simulation/src/regression.test.ts`. Notes for Milestone 04
are in `docs/roadmap/notes/04-from-03.md`. How to close a milestone is
in `docs/roadmap/closeout.md`.

### Definition of done

- [x] Characters choose among idle, move, eat, rest, drink and work.
- [x] Action definitions own score, prerequisites, duration and flags.
- [x] A choice is kept, and an urgent need can interrupt it.
- [x] Interrupted actions cool down; finished recoveries do not.
- [x] An action that cannot continue or cannot start is recorded as failed.
- [x] Seeded bias breaks ties between similar characters.
- [x] Needs and curiosity and industriousness drive the choice.
- [x] Inspection shows scores, availability, cooldowns and the last ending.

### Later, outside this milestone

The route is one shared field, and grass, dirt, water and camp cost the same number of steps. A later pathing pass can give a tile a higher cost, drink from the shore instead of standing in the water, refuse a walk that is too long, step around other people, aim at a private place, give a different body its own route, and hide a place a character has not seen. Seeking a person or a stack, and following a target that moves, is Milestone 09. The field today seeks water, land, camps, and piles.

What a visit produces, and anything a character can carry or trade, is Milestone 05. Relationships and memories arrived in Milestone 04.

---

## Milestone 04 — Interaction and social behaviour

**Status: Complete**

Add interactions, sparse relationships, meaningful memories and basic social actions.

This is also the first log/monitor pass: a queryable, character-indexed
history for debugging. Viewer-facing history comes later and is only a
window over the same records.

Start from `docs/roadmap/notes/04-from-03.md`. Social actions should
join the existing action list. Do not add a fourth need until a
preference among idle, move and a social action is not enough.

Initial scope:

- Character-to-character interactions.
- Relationship data and relationship changes.
- Social action selection.
- Memory creation and retrieval.
- Interaction outcomes.
- Social needs and motivations.
- Event generation from actual simulation outcomes.
- Read sociability, empathy, loyalty and honesty when those actions exist.
- Centralised simulation event log, indexed by participant, not duplicated per participant.
- Character-level history inspection (what happened, which actions and events involved this character).

Ensure events and relationships are generated from authoritative simulation outcomes rather than presentation-layer assumptions.

### Character history and log shape

Inspection today shows current state and the last action ending. That is
not enough once two characters can interact. Milestone 04 should emit a
single append-only log of simulation facts that can be filtered to one
character.

Keep three consumers on one record, not three parallel logs:

- **Debug history** (this milestone): every consequential action ending
  and interaction, enough to answer why a character did what they did.
- **Durable events** (Milestone 06): the same records persisted with
  retention, not a rewritten schema.
- **Viewer chronicle** (Milestone 08): a scored, filtered window for
  stream presentation and a character's public story. It must not be
  the only place history exists.

Avoid log bloat:

- One world fact is one event. An interaction between A and B has both
  as participants. Character history is a query over participants, not
  a copy written onto A and another onto B.
- Do not log both "A greeted B" and "B was greeted by A".
- Do not log every tick of proximity, utility scoring, or movement.
  Record action lifecycle endings (`completed`, `interrupted`,
  `failed`) and consequential interactions, matching the memory rule
  already in the Milestone 04 notes.
- Prefer stable event IDs, tick/time, type, participant IDs, location,
  and a small payload. Inspection lists events for one character in
  time order.

Memories stay a character's in-world recollection of selected events.
They are not a substitute for the log, and they should reference the
event rather than restating it.

### Current implementation

The first increment is in the world:

- `greet` is appended to `ACTION_IDS`. It scores `sociability * comfort`,
  is only ready while needs are quiet and another living character is on
  the same or neighbouring tile, and uses the same commitment and
  endings as the other actions. Alone they idle or move; a failed greet
  is only recorded when an in-progress greeting loses its target.
- Completing a greet writes one sparse relationship keyed by the two
  stable IDs and one `character.greeted` log event with both as
  participants. If both greet each other in the same tick, that is still
  one event and one meeting.
- The log also records failed and interrupted actions, and completed
  eat, drink, rest, work, greet, comfort, keep, confide and bluff. Idle and move completions are not
  stored. The in-memory log keeps the newest 10,000 events.
- Inspection shows relationships on the character and lists that
  character's events at `GET /entities/:id/history`.
- The first completed greet also writes one `greeting` memory that
  points at that log event. Both participants see the same memory.
  Later meetings update the relationship and log; they do not add
  another greeting memory.
- `comfort` is the second social action. It scores `empathy * comfort`
  and can start only while the actor's own needs are quiet and a living
  neighbour's hunger, thirst or fatigue is above 0.3. The target is the
  neighbour with the highest of those needs. Ties keep the lowest stable
  ID. The visit continues until that need falls to 0.3 or the actor's
  own needs rise past 0.3, and it fails if the neighbour leaves. An
  equal score with greet comforts the person in need. A less empathetic
  character still greets them.
- Completing a comfort writes one `character.comforted` log event with
  both participants, and counts as a meeting on the same relationship.
  The first comfort between a pair also writes one `comforting` memory
  that points at that event. A later comfort does not add another.
- `keep` reads loyalty. It can start only while the actor's own needs
  are quiet and a living neighbour has already met them. The target is
  the known neighbour with the lowest stable ID. The visit continues
  while that neighbour stays adjacent and the actor's needs stay quiet,
  and it fails if the neighbour leaves. A stranger is still greeted.
  An equal score with greet keeps the known person. Comfort still wins
  when that person is in need and empathy scores at least as high.
- Completing a keep writes one `character.kept` log event with both
  participants, and counts as a meeting on the same relationship. The
  first keep between a pair also writes one `keeping` memory. A later
  keep does not add another.
- `confide` scores `honesty * comfort` and `bluff` scores
  `(1 - honesty) * comfort`. Either can start only beside someone
  already met, while the actor's own needs are quiet, and each ends
  after the usual commitment unless the neighbour leaves. Confide
  reports the speaker's hunger, thirst and fatigue. Bluff reports every
  need tied for the highest as 0 and leaves the others unchanged. The
  listener's needs do not change. The first of each kind is one shared
  memory, `confiding` or `bluffing`.
- Saves are format version 16: keep, confide and bluff cooldowns,
  `actionTarget`, `relationships`, `log` and `memories`. A version 15
  save gains those three cooldowns at zero. A version 14 save gains a
  comfort cooldown of zero. Older saves gain empty collections.

Closing this milestone defers a belonging need. It waits until idle,
move, greet, comfort, keep, confide, and bluff are not enough, and it
belongs with later social depth (Milestone 09), not with inventory.
Memories and the character log stay a world-level list plus a linear
query until Milestone 06 indexes them.

Regression for this cycle is in
`packages/simulation/src/regression.test.ts`. Notes for Milestone 05
are in `docs/roadmap/notes/05-from-04.md`. How to close a milestone is
in `docs/roadmap/closeout.md`.

### Definition of done

- [x] Characters greet, comfort, keep, confide, and bluff from the same action list.
- [x] Sociability, empathy, loyalty, and honesty are read by those actions.
- [x] A completed social action updates one relationship and writes one log event for the pair.
- [x] The first of each kind is one shared memory pointing at that event.
- [x] A bluff understates the speaker's needs in the event and leaves the world unchanged.
- [x] Inspection lists one character's events from the shared log.

### Later, outside this milestone

A belonging need is not part of this cycle. Indexing the log, memories,
and relationships arrived in Milestone 06. A viewer-facing
chronicle over the same log is Milestone 08.

---

## Milestone 05 — Inventory and basic economy

**Status: Complete**

Add items, inventories, resource nodes, production, consumption and simple trade.

Start from `docs/roadmap/notes/05-from-04.md`. The first item is what a
completed camp visit yields.

### Current implementation

A completed camp visit adds one `goods` to a sparse inventory keyed by
the worker's stable ID. A second visit stacks on that same record.
An interrupted visit adds nothing. Inspection lists the stacks.
Removing a character drops their record.

`give` hands one goods to a neighbour they have already met. Greed
scores against that gift, so a greedy character keeps the stack. The
transfer is one `item.transferred` log event with both participants,
the item and the quantity, and the first gift between a pair is one
`giving` memory. It does not count as another meeting.

Grass tiles can hold a finite pile of `material`. `gather` takes one
when a visit on that tile ends, the same way a camp visit yields goods.
An empty pile fails the visit and adds nothing. The same tile returns
to stock 3 after 90 seconds, which is longer than the 75 seconds hunger
takes to rise from satisfied to the quiet line. Until then it is not a
pile and not a place to walk. An industrious character
walks to the nearer of a camp and a pile; a tie keeps the camp. Holding
material at a camp crafts one food and spends one material. The visit
with no input still yields goods. One food brings hunger down to the
quiet line. The meal with no food is unchanged. A greedy character
beside someone they have met pays two goods for one food. The purchase
is one `item.traded` event, and the first between a pair is one
`trading` memory. It does not count as another meeting. A stack or a
pile quantity is a positive integer, and an empty holder or pile is
absent. Work creates one goods. Gather moves one material from the pile
into the hand. Craft turns one material into one food. Dine spends one
food. Give moves goods. Buy moves food and goods and creates neither.
Saves are format version 23. A version 22 save gains an empty list of
piles waiting to return. A version 21 save gains a buy cooldown of
zero.

Initial scope:

- Item definitions.
- Character inventories.
- Item ownership.
- Resource nodes.
- Gathering and resource extraction.
- Production and consumption.
- Basic trade and exchange.
- Economy invariants.
- Item and resource lifecycle.

Greed is read by `give` and by `buy`. The price of food is two goods.
A depleted pile returns to stock 3 on the same tile after 90 seconds.
The camp visit with empty hands and the meal with no food both stay.
Basic trade stays beside someone already met. A route to a person or a
stack, and a declared preference when two jobs share a score, are
Milestone 09. Death already leaves a holder's stacks on the corpse.
Removing the character deletes them. What those stacks do on the day
someone dies is Milestone 09.

Regression for this cycle is in
`packages/simulation/src/regression.test.ts`. Notes for Milestone 06
are in `docs/roadmap/notes/06-from-05.md`. How to close a milestone is
in `docs/roadmap/closeout.md`.

### Definition of done

- [x] Goods, material, and food are the item catalog, held in a sparse inventory.
- [x] A camp visit with empty hands yields one goods. Holding material there crafts one food.
- [x] Gathering takes one material from the pile underfoot, and an industrious character walks to the nearer of a camp and a pile.
- [x] One food brings hunger down to the quiet line. A meal with no food is unchanged.
- [x] A generous character gives one goods. A greedy character pays two goods for one food from someone already met.
- [x] A depleted pile is absent until 90 seconds have passed, then the same tile holds stock 3.
- [x] Completed actions create one goods, spend one food, or move what they name, and the checker reports an empty holder, a non-positive quantity, or a pile on the wrong tile.

### Later, outside this milestone

Showing stacks and piles on the map snapshot is Milestone 08. A route
to a person or a stack, a dead holder's stacks, and a declared job
preference are Milestone 09. Indexing the log, memories, and
relationships arrived in Milestone 06.

---

## Milestone 06 — Durable world

**Status: Complete**

Start from `docs/roadmap/notes/06-from-05.md`.

### Current implementation

The log, memories, and relationships stay one record per fact. Reading
them no longer walks the whole list. Each event is filed under its
participants and, when it has two, under the pair, at the moment it is
written. The oldest events leave those indexes when the log drops them
at 10,000. A memory is filed under its participants and under its kind
and pair, which is how a second meeting finds the first memory. A
relationship is filed under both characters when it is created. The
indexes are derived. A save is still format version 23, and loading one
rebuilds them. Inspection and the same-tick pair check read the indexes.

The same log is stored in SQLite, one row per event. Participant and
pair rows point at that row. A save writes the live log and any events
the live log has dropped since the previous confirmed save. The store
keeps the newest 100,000 events (`SIMSAND_LOG_RETENTION`). Character
history is those rows plus anything still only in the live log. The
database schema is version 2. A version 1 database gains the event
tables on open and copies the log out of the snapshots it already holds.
`backupTo` writes a consistent copy. Restoring it means replacing the
database file while the server is stopped, and removing any `-wal` and
`-shm` files beside that path.

Restart resumes at the saved tick. Time the process was stopped is not
simulated, so a restart does not age needs or complete camp visits.
The running loop still catches up a few ticks when a frame runs long.

Regression for this cycle is in
`packages/simulation/src/regression.test.ts`. The retained log, the
schema migration, and backup are covered in
`apps/server/src/world-store.test.ts`. Notes for Milestone 07 are in
`docs/roadmap/notes/07-from-06.md`. How to close a milestone is in
`docs/roadmap/closeout.md`.

Initial scope:

- Complete world snapshot model.
- Persistence of implemented character and world state.
- Durable event storage where appropriate (the Milestone 04 log, retained and recovered, not a second event model).
- Indexed query of that log, memories and relationships by participant and by pair. Keep one record per fact; do not persist a copy on each character. Replace the Milestone 04 linear scans before the tick or inspection has to walk the whole list.
- Recovery and restart behaviour.
- Database migrations.
- Backup and restore procedures.
- Persistence validation.
- Offline progression policy.
- Recovery testing.

Persistence foundations should be introduced during Milestone 01. This milestone completes the robust persistence model rather than postponing all saving until later.

The persistence strategy should reflect the actual simulation requirements. Avoid storing every transient state change as a permanent event. Character history and memory queries should read this store through participant and pair indexes, the way relationships are already keyed, not by scanning an array or duplicating rows per character.

### Definition of done

- [x] The log, memories, and relationships are read by participant, and the log and memories by pair, from indexes built when the record is written.
- [x] One fact stays one record. A save does not copy it onto each character.
- [x] Restoring a save rebuilds those indexes.
- [x] The same log is retained in SQLite past the live cap, up to the newest 100,000 events.
- [x] An event the live log drops is stored on the next confirmed save.
- [x] A version 1 database gains the event tables on open.
- [x] A backup opens as its own database and returns the saved world and log.
- [x] A restart resumes at the saved tick. Time the process was stopped is not simulated.

### Later, outside this milestone

Scheduled backups are Milestone 10. A viewer-facing chronicle over this
log is Milestone 08. Command receipts for idempotency arrived in
Milestone 07. More than one world id is not part of this cycle.

---

## Milestone 07 — Viewer participation

**Status: Complete**

Start from `docs/roadmap/notes/07-from-06.md`.

Add viewer identity, platform identity, character creation and Twitch integration.

### Current implementation

A viewer is a row in the same SQLite database: a server-issued id, a
display name, and `active` or `banned`. The database schema is version
6. A version 2 database gains `viewers`, version 3 gains
`command_receipts`, version 5 gains `platform_identities`, and version
6 gains `moderation_actions`. The id is not a platform user id, and a
request cannot choose it or its role.

`POST /viewers` and `POST /viewers/:id/commands` listen on
`127.0.0.1:8768` (`SIMSAND_COMMAND_PORT`). The command body is the
existing gateway request. The server sets the issuer. Viewers may send
`character.create` and nothing else. An optional `idempotencyKey`
remembers the result for one day. Each issuer may submit 10 new
commands per minute. A remembered retry does not count.

The character is an ordinary world character. Its stable id is the
world's id, not the viewer id. Saves are format version 24 and store
`viewerId`. A second create is `viewer_has_character`, including after
death. `character.created` stays on the command result.

Twitch chat enters through IRC when the three `SIMSAND_TWITCH_*`
variables are set, or through `POST /platform/chat`. A platform user id
maps to one viewer. `!join <characterId> <x> <y>` becomes
`character.create`. Outcomes get a short `@user` reply in chat and as
`feedback` on the local route.

Local moderation bans a viewer or platform account without removing the
character or erasing history. An unknown platform ban creates a stub
banned viewer so later chat cannot mint a new one.

Regression for this cycle is in
`packages/simulation/src/regression.test.ts`. Command routes, receipts,
bans, Twitch parse, and feedback are covered under `apps/server/src/`.
Notes for Milestone 08 are in `docs/roadmap/notes/08-from-07.md`. How
to close a milestone is in `docs/roadmap/closeout.md`.

### Definition of done

- [x] Viewers have server-issued ids separate from platform user ids and character ids.
- [x] One viewer owns at most one character; death does not free the slot.
- [x] Viewer create goes through the existing command gateway; the request cannot name its issuer.
- [x] Twitch accounts map to viewers; normalized chat can submit `!join`.
- [x] Commands can be deduplicated and rate-limited without writing into the character log.
- [x] Ban and unban refuse later commands and leave the character in the world.
- [x] Chat outcomes produce safe viewer-facing feedback.
- [x] Ownership survives save and restore (format version 24).

### Later, outside this milestone

Deeper moderation tools, appeals, trusted-viewer roles, a public
authenticated command API, and YouTube or Kick adapters are Milestone
10. A viewer-facing chronicle over the character log is Milestone 08.

---

## Milestone 08 — World director and storytelling

**Status: Complete**

Start from `docs/roadmap/notes/08-from-07.md`.

Add significant-event detection, streamer interventions, notifications, chronicle entries and camera focus.

### Current implementation

Completed greetings, comfort, keep, confide, bluff, gifts, and trades
score into chronicle entries over the existing log.
`inspectCharacterChronicle` and `GET /entities/:id/chronicle` expose
that window. Ordinary action endings stay out.

The render snapshot carries each character's inventory stacks and the
live resource piles. Deltas include inventory changes and replace the
pile list when it changes. The browser draws piles on the map. Save
format is unchanged.

The worker scores new log events every 200 ms and sends them as
`world.chronicle`. The server keeps the newest 50 feed-tier entries,
sends them to a browser that connects, and lists them at
`GET /chronicle`. The browser shows a recent-events feed and pulses a
ring around the characters in a significant entry. Presentation tiers
are shared: notable feeds, significant notifies, dramatic focuses the
camera.

Log events are a union keyed by type: action events keep their payload,
and intervention events carry their own. Streamers bless, curse, place a
bounty, or gift through `POST /streamer/commands`, each with a 30-second
cooldown per issuer in the gateway. Each intervention is one log fact
naming the command and issuer. Blessings and curses are dramatic, so the
browser zooms toward them for a few seconds; bounties and gifts are
significant. Save format is unchanged.

The browser has a first streamer panel beside the feed: pick a character
from the list or by clicking near them, then bless, curse, or gift; arm
a bounty and click a pile or a grass tile. The Vite dev server proxies
`/streamer/commands` to the command server, which stays on localhost
with no CORS.

The world director runs inside the simulation every 5 simulated
seconds and issues the same intervention commands as `system`
(`world-director`), each with a reason that the log and the chronicle
summary carry. It reacts to recorded state, in priority order:

- Mercy: food for a character urgently hungry with no food for a
  minute, with nobody within 8 tiles holding any.
- Scarcity: when fewer than half the pile sites hold a pile, the site
  that would wait longest comes back early.
- Kindness: a blessing after 3 comforts, keeps, or gifts within 5
  minutes.
- Hubris: a fatigue curse for whoever holds at least 12 items and 3×
  everyone else's average, and again only once their hoard grows.

It acts at most once a minute, and on one character at most once in 5
minutes. Its memory is saved (format version 25). `SIMSAND_DIRECTOR=off`
disables it, `SIMSAND_DIRECTOR_RULES` keeps only the rules it lists,
and every number above has a `SIMSAND_DIRECTOR_*` override read at
startup (see the README). The settings are server config, not part of
the save. A two-hour soak of 20 characters gave one blessing and one
curse, with no economy violations.

Death is the first world event the simulation records on its own. When
a character reaches their lifespan, the lifecycle system writes one
`character.died` fact naming them, the cause (`old_age`), and their
age. It is a third kind of log event, beside action endings and
interventions. The chronicle scores it dramatic, so the feed says
"…died of old age" and the camera turns to where they fell.

A bounty on bare grass now starts a new pile site. When that pile runs
out it returns on its tile like a generated one. The site is saved as
that pile or its return entry, so the save format stays at version 25.
Other terrain is still refused.

Quests and special encounters moved to Milestone 09.

Regression for this cycle is in
`packages/simulation/src/regression.test.ts`. Notes for Milestone 09
are in `docs/roadmap/notes/09-from-08.md`. How to close a milestone is
in `docs/roadmap/closeout.md`.

Ensure presentation is grounded in recorded simulation events. The director should react to the world rather than dictate ordinary character behaviour.

Chronicle entries, recaps and a viewer's character history are a small
window over the Milestone 04 log: scored, abbreviated, and safe to show
on stream. Debugging still uses the full participant-indexed history.

### Definition of done

- [x] Completed social and economy log events score into chronicle entries that point at the source event. Ordinary action endings stay out.
- [x] Presentation tiers are one shared rule: notable feeds, significant notifies, dramatic takes camera focus.
- [x] New chronicle entries reach the browser live, and a browser that connects receives the newest 50.
- [x] Inventories and piles are on the render snapshot without a save format change.
- [x] Streamers bless, curse, place a bounty, or gift through the command gateway, with a cooldown per issuer. Each applied intervention is one log fact naming the command and issuer.
- [x] The world director reacts to recorded state, issues the same interventions as `system` with a reason, and its memory survives save and restore.
- [x] At least one world event beyond the four interventions comes from the simulation itself and reaches the chronicle.
- [x] Quests and special encounters exist, or that scope has moved to the milestone that will use it.
- [x] A bounty can create a pile site.

### Later, outside this milestone

Quests and special encounters, and what happens to a dead holder's
stacks on `character.died`, are Milestone 09. Streamer panel
refinements and director controls while the server runs are
Milestone 10. Piles that never deplete are not part of this cycle.

---

## Milestone 09 — Society and world depth

**Status: Complete**

Start from `docs/roadmap/notes/09-from-08.md`.

Expand settlements, professions, factions, families, combat, wildlife, weather and long-term economy as separate systems.

Potential areas:

- Settlement development.
- Professions and specializations.
- Factions and organizations.
- Families and generations.
- Combat and conflict.
- Wildlife and ecosystems.
- Weather and environmental systems.
- Advanced production and trade.
- Territorial development.
- Long-term social and economic simulation.
- A belonging need, deferred from Milestone 04 until the existing social actions are not enough.
- Quests and special encounters, deferred from Milestone 08. Like interventions, each should be a recorded fact the chronicle can score.

Introduce these systems incrementally. Each should have clear ownership, inputs, outputs and interactions with existing simulation systems.

Three rules the earlier milestones leave open have to exist before combat, trade across the map, or a family can use what someone is holding.

A route that seeks a person or a stack. Milestone 03's shared field seeks water, land, camps, and piles. Give, comfort, and the other social actions start only when someone is already beside the actor. Following a target that moves was left under that closed milestone. Bringing food to someone, taking it, and meeting them across the map all use this route. **First use done: meeting someone across the map.** `routeToTile` in `packages/simulation/src/core/map.ts` gives the next step toward one tile. It searches outward from the goal and stops on reaching the walker, which gives the same step as a full field, and it remembers steps by start and goal tile. A character whose needs are quiet, with nobody they know beside them, walks to someone they have met when keep, with their seeded bias, scores at least as high as idle and move with theirs. They pick whoever they have met most, the tie going to the lowest stable ID, passing over the dead and anyone rock cuts off. Labour takes the walk when the job they would do there scores at least as high as keep. The walk to a camp or a pile is decided the same way, against the job on arrival (craft with material in hand, otherwise work, or gather), so a character only walks somewhere to do what they would then choose. The route is read from where the person stands each tick, so the walker follows them. Once beside them, the walk ends and `keep` takes over. With all 1,000 characters walking to someone, a tick stays under the 10 ms budget (`performance.test.ts`). Bringing food to someone and taking from a body still need a stack goal and an action that uses it.

A dead holder's stacks. **Decided: they stay on the body.** `character.died` does not move or delete them, and they survive a save. The living cannot buy from or give to the body, and the director does not count it. A buy already underway fails when the seller dies. Removing the character still deletes the stacks. Taking from the body waits for a route to a stack. Inheritance, when families arrive, is a rule that moves them from the body.

A declared preference when two jobs share a score. **Done.** `ACTION_PREFERENCES` in `packages/simulation/src/systems/actions.ts` lists the jobs that share a score in the order they win: dine before eat, and craft before work before gather. When more than one in a group can start, the earlier one runs whatever the bias, and the group competes with other actions at that job's biased score. Work no longer refuses to start while material is in hand, and dine no longer carries a bonus. Without the bonus, a held meal no longer outranks a slightly higher thirst or fatigue. Craft, work and gather left the shared list when professions arrived.

Professions. **First step done: each character's labour order.** `PROFESSION_IDS` in `packages/shared` lists worker, gatherer and crafter. A new character gets one from the world seed and its ID on its own salt. It is stored on the character, so it can change later; a version 25 save is given the seeded one (format version 26). `PROFESSION_LABOUR` in `actions.ts` gives each its order: a worker works, then crafts, then gathers; a gatherer gathers, then crafts, then works; a crafter crafts, then gathers, then works. Craft needs material in hand. The character takes the first job in that order that can happen where they stand or at a camp or pile they can reach. Only that job can start, and only its place is walked to, whatever is nearer, so a gatherer walks past a camp to a pile and a crafter with material walks past a pile to a camp. The nearer-of-camp-and-pile rule is gone. A profession adds no score: the job still competes with other actions at the labour score (see rare labour, below), plus the seeded bias. Inspection reports the profession. Changing a profession, and specializations that make a job better rather than preferred, are still to come. In seeded 200-character worlds, labour of any kind was already rare before this change.

Rare labour. **Fixed.** Labour, social actions, and the walk to either need every need at or below 0.3, but a meal, drink or rest used to stop at 0.3, so a need passed the line again about a second later. In seeded 20-character worlds characters were in that state 1.5–3.4% of the time, with at most one labour completion and nine social events in 10 simulated minutes. Three changes fix it. A meal, drink or rest now continues until that need reaches 0 (`*_RECOVERED_AT` in `systems/needs.ts`), and a held food sets hunger to 0; a need still starts to matter above 0.3. Fatigue rises only while walking, working, gathering or crafting, as the Milestone 02 text already said. A walk to someone they know, or to a camp or pile, may cross water; before, the rule that sends a swimmer back to land turned them around at the shore, and the route sent them straight back in. The same worlds are now in that state 25–43% of the time, with 7–16 labour completions and 15–178 social events. Labour then had to outscore the better of idle and move, which split comfort by curiosity, so only characters whose industriousness beat both their curiosity and its opposite took it up. Now everyone has a base drive to labour: work, gather and craft score `0.5 + 0.5 × industriousness` (`LABOUR_BASE`), and idle and move are weighted by 0.75 (`WANDER_WEIGHT`). Only a lazy character who is strongly curious or incurious still prefers to wander. The lower wander weight also lets social actions win more often. Across seeds 12345, 7, 99 and 2024, labour completions rose from 39 to 150 in total, with crafted food now eaten in every seed, and social events from 334 to 809. In a 200-character world labour is still about 1% of time, because crowds keep characters beside someone and social actions win there. Save format is unchanged.

Social loops. **Fixed.** A completed social action started no cooldown, so two acquaintances standing together repeated greet, confide, bluff and keep: 71–88% of social events in seeded 20-character worlds repeated the same pair within 30 seconds. Finishing any of greet, comfort, keep, confide, bluff, give or buy now sets all seven aside for 30 seconds (`SOCIAL_ACTIONS`, `SOCIAL_COOLDOWN_SECONDS` in `actions.ts`). A cooldown on the finished action alone let pairs rotate through the others. Repeats fall to 12–32%. Freed from the loop, characters labour more: completions across seeds 12345, 7, 99 and 2024 rose from 139 to 180, and in a 200-character world from 62 to 136. Cooldowns are already saved, so the save format is unchanged. A belonging need stays deferred.

A depleted pile returns to stock 3 on the same tile after 90 seconds. Wildlife, weather, and farming here renew or replace that input. They start from that return, not from a pile that is gone for good.

Bringing food. **Done.** `bring` is appended to `ACTION_IDS`. A character holding food, with their own needs quiet, hands one to someone they have met who holds none and is hungry past 0.3 or already at the free meal (`wantsFood` in `social/provision.ts`). It scores empathy like comfort and is preferred to it when both can start. The handover is one `item.transferred` event with action `bring`, and the first between a pair is one `bringing` memory. With nobody like that beside them, they walk to the one they have met most, read from where that person stands each tick, when bringing outranks wandering and labour does not score higher. Bring joins the social actions that pause each other for 30 seconds. It stays rare: in seeded 20-character worlds the hungry stretch before a free meal ends is short, and only seed 12345 saw handovers (5 in 30 minutes). A route to a stack, and taking from a body, are not part of this cycle.

Specialization. **Done.** Practice counts completed visits at a character's own job, the first in their profession's order, and is saved. From 10 (`SKILLED_AT` in `economy/skill.ts`) that job yields twice (`SKILLED_YIELD`): two goods from work, two material from a pile that has them, two food from one material. Other jobs still yield one and add no practice. In the seeded worlds 16 of 80 characters were skilled after 30 minutes. Inspection reports practice and whether the character is skilled.

Quests and special encounters. **Done.** A journey (`QUEST_KINDS`) is the first quest. The quest system in `quests/quests.ts` runs after movement. Every 5 seconds up to three characters with ambition of at least 0.6, quiet needs, no journey and no rest pending set out for a camp at least 16 walking steps away. While their needs are quiet they walk it, and do not stop to labour or keep company on the way. Arriving writes `quest.completed`, then one `character.encountered` fact chosen from the world seed and the quest: a cache of two of one item, or a traveller who shares a meal and water. Death or 600 seconds without arriving writes `quest.abandoned`. Any ending rests that character for 900 seconds. The four facts are lifecycle events; the chronicle keeps setting out and abandoning out of the feed, scores arriving notable and the encounter significant. The director does not issue quests. Journeys under way and rests are saved. In the seeded worlds 5–11 journeys started per 10 minutes and about three in four arrived. Ambition is no longer a stub.

Saves are format version 27: `practice` and a bring cooldown on each character, plus `quests` and `questCooldowns`. A version 26 save gains zero practice, a zero cooldown and no journeys.

Regression for this cycle is in
`packages/simulation/src/regression.test.ts`. Quest facts and saved
journeys are validated in `apps/server/src/world-store.ts` and covered
in its tests. Notes for Milestone 10 are in
`docs/roadmap/notes/10-from-09.md`. How to close a milestone is in
`docs/roadmap/closeout.md`.

### Scope of this cycle

The potential areas above are more than one milestone. This cycle finishes the open rules it needs, then adds three things: bringing food to someone, getting better at your own job, and journeys that end in a special encounter. Settlements, factions, families and inheritance, combat, wildlife, weather, advanced trade, territory, and a belonging need move to the milestones that Milestone 11 plans. So do a route to a stack, taking from a body, and changing profession.

### Definition of done

- [x] A dead holder's stacks stay on the body through death and a save.
- [x] A declared preference decides between jobs that share a score.
- [x] Each character has a stored profession that orders their labour.
- [x] A character walks across the map to someone they know, and follows them while they move.
- [x] Labour and social actions are common in seeded 20-character worlds, and finishing a social action sets the others aside for a while.
- [x] A character carrying food walks to an acquaintance who wants food and hands them one with `bring`. The handover is one `item.transferred` event.
- [x] Practice at a character's own job is stored. A skilled character's own job yields twice.
- [x] An ambitious character sets out on a journey to a distant camp. Setting out, arriving and abandoning it are recorded facts, and a journey under way survives a save.
- [x] Arriving brings a special encounter, recorded as one fact the chronicle scores.
- [x] A version 26 save loads into the new save format.
- [x] Regression for this cycle is in `packages/simulation/src/regression.test.ts`, the suite passes, and notes for Milestone 10 are written.

### Later, outside this milestone

Settlements, factions, families and inheritance, combat, wildlife,
weather, territory, and settlements wait for later milestones. A
belonging need is **Milestone 17**. Route to a stack, taking from a
body, changing profession, and advanced trade are **Milestone 18**.
Making bring less rare, and quest kinds beyond a journey, are Feedback /
Milestone 16 respectively (bring rarity may also be reconsidered under
17 or 18 if care/economy stay invisible).

---

## Milestone 10 — Production readiness and expanded presentation

**Status: Complete**

Start from `docs/roadmap/notes/10-from-09.md`.

Improve operational reliability, administration, stream presentation and platform support.

Initial scope:

- Admin and inspection tools (including browsing the character-indexed event log).
- Operational monitoring.
- Simulation performance profiling and the cheap tick-path wins recorded after Milestone 07 (commitment-aware `updateActions`, pile-route generation counters instead of per-call key stamps, avoid copying the static map on every snapshot). Broader capacity levers (LOD / background tick rates, spatial partitioning, deep-AI caps) belong here only after those are measured.
- Error reporting and recovery.
- Backup automation.
- Moderation tools (appeals, trusted roles, name and appearance abuse tooling, moderator UI — deeper than Milestone 07's ban/unban basics).
- Stream presentation improvements.
- Streamer panel refinements, following the first panel from Milestone 08:
  - Keep the controls off the captured stream view, behind a query flag such as `?streamer` or on a separate page.
  - Mark the tiles where a bounty will work: piles that are there or waiting to return. This needs the waiting piles on the snapshot or a read-only route.
  - Show the cooldown remaining on each intervention.
  - Reach the command server outside the Vite dev proxy, with authentication, so the panel works in a production build.
  - Director controls: switch rules and adjust the `DirectorSettings` thresholds while the server runs. A change should go through the command path so it is audited, and the startup environment stays the default.
- Viewer-facing UI improvements.
- YouTube and Kick adapters.
- Deployment and operational documentation.
- Production security and configuration.

The goal is to make the simulation reliable to operate over extended periods, including periods with no active viewers.

### Scope of this cycle

The first cycle made an unattended world keep running. The second cycle finished the admin log browser, stream presentation, streamer panel polish, director controls, and production command auth. Deeper moderation, YouTube/Kick adapters, and broader deployment docs are deferred to work after Milestone 11; see `docs/roadmap/notes/11-from-10.md`.

### Definition of done (first cycle)

- [x] The tick is profiled at 1,000 characters, and the profile is recorded.
- [x] A character holding an action that is not ending skips rescoring that tick.
- [x] The pile route is invalidated by a counter, not a key rebuilt on each call.
- [x] Snapshots do not copy the static map on every publish.
- [x] The server writes scheduled backups of the database and keeps only the newest ones.
- [x] Restoring a backup and starting the server resumes the same world.
- [x] The server reports health and metrics over HTTP.
- [x] A simulation worker that crashes is restarted from the latest save.
- [x] When the living population falls below a floor, a newcomer arrives. This is a recorded fact and survives a save.
- [x] Regression for this cycle is in `packages/simulation/src/regression.test.ts`, the suite passes, and notes for the next cycle are written.

### What the first cycle built

Performance. **Done.** Before, a 1,000-character tick on the generated map took about 6.2 ms, 93% of it in `updateActions`. Now it takes about 3.2 ms. A held meal, drink, rest, job, or social action other than `buy` is checked against a small state; neighbours, routes and scores are built only once that action ends. The pile route rebuilds when `world.nodes.generation` changes. Every snapshot of a world shares one frozen copy of its map. Each character's bias is hashed once. Seeded 300- and 1,000-character worlds end 5 simulated minutes with identical entities, piles and log to before. The profile and method are in `docs/architecture/simulation.md` §14.

Backups and restore. **Done.** Every 6 hours the server saves, then copies the database to `backups` beside it, keeping 8 (`SIMSAND_BACKUP_*`). `pnpm --filter @simsand/server restore [file]` checks that the backup loads, moves the current database aside and puts the backup in its place. The end-to-end test restores a backup the running server wrote, and a second server resumes that world at the backup's tick.

Health and recovery. **Done.** `/health` on the inspection port reports the simulation, the last save, the last backup and the living population as ok, degraded or failing, and answers 503 when failing. `/metrics` serves the same numbers, tick timing and worker restarts in Prometheus text. `SimulationSupervisor` restarts a worker that exits unexpectedly from the latest save, backing off from 1 second to 1 minute, and stops after more than 5 crashes in 10 minutes. Requests waiting on a dead worker fail at once instead of timing out.

Repopulation. **Done.** While fewer than `SIMSAND_POPULATION_FLOOR` characters (20) are alive, one newcomer arrives at most every `SIMSAND_ARRIVAL_SECONDS` (60) simulated seconds. They take the next unused `character-NNNN` ID and start at age zero. Their profile and the land tile where they arrive are seeded from the world seed and that ID. Each arrival is a `character.arrived` lifecycle fact. The second cycle scores it notable so a refill stays in the feed without a pulse. Like the director, repopulation is off unless the runner is given settings, so test worlds keep their own rules. The dead stay in the world.

Saves are format version 28: `population.lastArrivalAt`. A version 27 save gains null. The database schema is still version 6. Notes for the next cycle are in `docs/roadmap/notes/10-second-cycle.md`.

### Definition of done (second cycle)

- [x] The retained log and the live window can be paged world-wide by sequence, type and participant.
- [x] `GET /events` on the inspection port returns that page with a `next` cursor and a chronicle summary when one exists.
- [x] `GET /admin` serves a localhost page that browses those events.
- [x] The streamer panel stays off the captured view unless `?streamer` is set.
- [x] Journeys under way appear on the render snapshot, and the browser draws the path to the destination.
- [x] A character holding at least 12 items is marked on the map so hoarding reads without inspection.
- [x] Arrivals stay in the chronicle feed but no longer pulse as significant.
- [x] Waiting pile sites are on the render snapshot, and the browser marks them for bounties.
- [x] The streamer panel shows remaining intervention cooldowns.
- [x] Streamer and admin can change live director rules and thresholds through `director.configure`; startup env stays the default.
- [x] Production command auth: `SIMSAND_STREAMER_TOKEN`, optional `SIMSAND_COMMAND_HOST` / `SIMSAND_COMMAND_CORS_ORIGIN`, and a client build that can call the API with a bearer token.
- [x] Deeper moderation, YouTube/Kick adapters and broader deployment documentation are deferred to work after Milestone 11.
- [x] Notes for Milestone 11 are in `docs/roadmap/notes/11-from-10.md`.

### What the second cycle built

Admin log browser. **Done.** `WorldStore.eventsPage` and `inspectLog` each return one page newest first. The server merges them in `mergeLogPage`. `GET /events` accepts `before`, `limit`, `type` and `participant`. `GET /admin` is a filterable table over that route. Save format and database schema are unchanged.

Stream presentation. **Done.** The default browser page hides the streamer form; open `?streamer` to show it. Entity snapshots carry `destination` while a journey is under way, and the client draws a line to that tile. Characters with 12 or more items get a gold rim (the same floor the director uses for hubris). Arrivals score as notable, so a refill still appears in the feed without a notify pulse. Waiting pile sites are on the snapshot as `returning` (hollow marks on the map). `GET /streamer/cooldowns` reports remaining intervention cooldowns for the local streamer, and the panel shows them on each button. Save format is unchanged.

Director controls. **Done.** `director.configure` patches the running `DirectorSettings` (or turns the director off) through the command gateway for admin and streamer. The result is one `director.configured` log fact and domain event; chronicle scores it minor. `GET /streamer/director` and `/status` expose the live config. Startup `SIMSAND_DIRECTOR*` env is still the default on process start. The `?streamer` panel edits enabled, rules, act/target/mercy gaps and hoard min.

Production command auth. **Done.** When `SIMSAND_STREAMER_TOKEN` is set, `/streamer/*` requires a bearer token. `SIMSAND_COMMAND_HOST` and `SIMSAND_COMMAND_CORS_ORIGIN` let a production deploy bind beyond loopback and allow a separate static origin. The client uses `VITE_SIMSAND_COMMAND_URL`, stores `?token=` in `sessionStorage`, and includes `Authorization` on streamer fetches. Local Vite proxy use stays unauthenticated when the token env is unset.

Deferred after Milestone 11. Deeper moderation (appeals, trusted roles, abuse tooling, moderator UI), YouTube and Kick adapters, and broader deployment/ops documentation.

---

## Milestone 11 — Review Milestone

**Status: Complete**

Review everything built in Milestones 01 to 10 before planning more work. This milestone adds no features. The project owner uses it to confirm they understand how the whole simulation works. It also records what this version of the simulation leaves unresolved and plans the milestones that follow.

Work through the review in this order. Each step builds on the one before it.

### 1. Basic summary

A short plain-language account of what the project is today: what a running world contains, what characters do on their own, what a viewer can do, and what the streamer sees. Note what each milestone added and what each one deliberately deferred.

### 2. Architectural overview

How the pieces fit together, before going into any one of them:

- The workspace: `apps/server`, `apps/client`, `packages/simulation` and `packages/shared`, and what each owns.
- The simulation worker thread and the main server process, and the typed messages between them.
- The flow of a tick, from the fixed timestep through the systems to snapshots, deltas and chronicle entries.
- The flow of a command, from Twitch chat or a local route through the gateway into the world and back as feedback.
- Where state lives: the ECS world, the in-memory log and its indexes, the SQLite database, and what a save contains.
- Check this against `docs/architecture/` and note where the documents and the code disagree.

### 3. Deep dive, one part at a time

Walk through each part of the code in turn. For each one, cover what it owns, its inputs and outputs, the data it keeps, how it is tested, and the decisions that shaped it. Confirm the owner's understanding before moving to the next part.

1. Shared contracts (`packages/shared`): messages, commands and events.
2. Simulation core: the ECS world, components, entities, the fixed-timestep loop and seeding.
3. Characters: profile, attributes, personality, needs and lifecycle.
4. Behaviour: utility scoring, action definitions, commitment, interruption, cooldowns, failure and routing.
5. Social behaviour: greet, comfort, keep, confide and bluff, relationships and memories.
6. Economy: items, inventories, piles, gathering, crafting, giving, trade and the economy checker.
7. The log and history: events, participant and pair indexes, and retention.
8. Storytelling: chronicle scoring, presentation tiers, and the director and interventions added in Milestone 08.
9. Inspection: the read-only API and what it exposes.
10. Persistence: the world store, save format versions, database migrations, backup and restart.
11. Server: the worker host, WebSocket server, snapshot cache, chronicle feed and logging.
12. Viewer participation: viewers, platform identities, the command server, receipts, rate limits, moderation and Twitch.
13. Client: the WebSocket connection, the PixiJS renderer and the recent-events feed.
14. Tests: unit, regression, performance, tuning and end-to-end coverage, and where coverage is thin.
15. Production work from Milestone 10: monitoring, backups, performance and deployment.

### 4. Outstanding outliers

List anything in this version that does not fit: behaviour that contradicts the docs, stubs nothing reads yet, special cases and one-off bonuses, untested paths, performance risks, and scope that was deferred and never picked up. Decide for each one whether to fix it now (only when the review cannot continue without the fix), move it to **Milestone 12 — Feedback** (small loop refinements), move it to a later feature milestone, or accept it.

### 5. Plan the next milestones

Using the review and the outliers, draft the milestones that follow this set. **Milestone 12 — Feedback** is the first: it collects every small tweak suggested during this review (including corpse time decay, needs balancing, and journey impact tweaks). **Milestone 13 — Character expression** covers personality-driven dialog and on-map cues. **Milestone 14 — Corpse rites** covers burial, burning, and mood pressure from bodies. **Milestone 15 — Shelter** covers a shared sleep area that concentrates night-time proximity. **Milestone 16 — Quest tiers** expands quests into small local errands (admin-startable) and later higher leave-the-village quests. **Milestone 17 — Social depth** assesses the current social loop, grows relationship state, then adds dimensions and verbs (claims belonging). **Milestone 18 — Economy depth** assesses the goods/material/food loop, then logistics (route to stack, loot), then catalog/jobs/trade enrichment. **Milestone 19 — Quest depth** ties expedition tales to rewards, difficulty, and which errand a villager takes. **Milestone 20 — Emergence trials** iterates the values that gate ordinary behaviour and records what tuning cannot produce. **Milestone 21 — Social architecture** replaces the shared pair record with directed bonds, social intents, and a short listener interaction, after those trials. Larger deferred systems (settlements, moderation depth, platform adapters, and anything Milestones 09 and 10 left open beyond what 17–18 claim) become milestones after those. Keep Feedback notes current under `docs/roadmap/notes/12-from-11.md` as suggestions appear.

### Current implementation

The review is recorded in `docs/roadmap/notes/11-from-10.md`: basic
summary (Step 1), architectural overview and doc-vs-code drift (Step 2),
deep dives 1–15 (Step 3), and outliers with decisions (Step 4). Save
format stays 28; database schema stays 6. No simulation behaviour was
added, so there is no new Milestone 11 group in
`packages/simulation/src/regression.test.ts`. Notes for Feedback are in
`docs/roadmap/notes/12-from-11.md`. How to close a milestone is in
`docs/roadmap/closeout.md`.

### Definition of done

- [x] The basic summary is written and agreed.
- [x] The architectural overview is walked through and matches the code, or the differences are recorded.
- [x] Every part in the deep dive has been reviewed and the owner confirms they understand it.
- [x] Outstanding outliers are listed, each with a decision.
- [x] The architecture and design docs are corrected where the review found them out of date.
- [x] The next milestones are drafted in this file, with notes for the first one (`docs/roadmap/notes/12-from-11.md`).
- [x] Every addition suggested during this review is recorded under Milestone 12 — Feedback, not implemented in Milestone 11.

---

## Milestone 12 — Feedback

**Status: Complete**

Refine the experience by applying small tweaks to the loop already shipped in Milestones 01–10. This milestone adds no major systems. It is the bucket for polish discovered during Milestone 11 and for later pass notes that tighten what already exists.

Start from `docs/roadmap/notes/12-from-11.md`. Grow that list during the review; do not invent large new features here. **Prioritise inspection polish early** so later Feedback items and milestones 13–18 can rely on better world-scale debugging.

### Scope

- Small adjustments to existing behaviour, presentation, inspection, ops, or docs that improve clarity, pacing, readability, or reliability of the current loop.
- Fixes and polish that came out of the Milestone 11 review and were explicitly filed here (see `docs/roadmap/notes/12-from-11.md`), including loop refinements such as a death-gated viewer join queue under a permanent villager cap (with **requeue after death**: FIFO, sim lock until body gone, sequential names), **forced corpse time decay**, **needs-system balancing experiments**, **journey/quest impact tweaks**, a **unified event vocabulary** (simulation log as the fact spine; thin command receipts; no general event bus), **arrival chronicle tiers** (initial notable; subsequent / viewer intros dramatic), **inspection polish** (paged character history, richer entity list, world piles/economy view, spatial query) before later milestones lean on it, **admin camera zoom/pan** for inspection (off the default stream capture), and a **pre-1.0 persistence policy** (document rollback; stop treating the eternal v1→current upgrade ladder as required until 1.0 declares a floor).
- Keep each change verifiable. Prefer refining what already exists over new major systems or platforms.

### Out of scope

- New major systems deferred from earlier milestones (settlements, factions, families, combat, wildlife, weather, deeper moderation, YouTube/Kick adapters, multi-world). Those wait for milestones after Feedback.
- Character dialog, speech bubbles, and personality-driven expression animations (**Milestone 13**).
- Active corpse handling — bury, burn, haul to a burial area, mood pressure from nearby bodies (**Milestone 14**). Time decay alone stays in Feedback as the backstop; loot/stack routing aligns with **Milestone 18**.
- Shared shelter / sleep areas and sleep-quality systems (**Milestone 15**).
- Two-tier quest expansion — small local quests and higher leave-the-village quests (**Milestone 16**). Measuring and retuning today's journey impact stays in Feedback.
- Fleshing out relationship meaning, speech consequences, and new social verbs (**Milestone 17**).
- Economy logistics and enrichment — route to stack, loot, profession change, advanced trade (**Milestone 18**). Needs pacing stays in Feedback.
- Save-format or schema bumps unless a Feedback tweak cannot ship without one. Format is **31** after the keeper sprite rename; prefer staying on schema 6.

### Definition of done

- [x] Every item filed in `docs/roadmap/notes/12-from-11.md` is done, deferred with a named later milestone, or explicitly dropped.
- [x] Regression covers any behaviour this milestone changed.
- [x] Notes for the next milestone are written under `docs/roadmap/notes/`.

---

## Milestone 13 — Character expression

**Status: Complete**

Add lightweight presentation of what characters are doing: short dialog, greeting animations, and small on-map cues. Grounded in recorded simulation outcomes; does not invent world facts.

Start from `docs/roadmap/notes/13-expression.md`. Notes for corpse rites are in `docs/roadmap/notes/14-from-13.md`.

### Goal

When characters greet, comfort, keep, confide, bluff, give, trade, or finish labour (work / gather / craft / dine) in ways the log already records, the stream view shows a brief animation and a short line of text. Social and give lines follow speaker→listener **age band**; trade and labour are **profession-first**. Personality traits and sprite looks do not colour speech (behaviour owns frequency; `keeper` is silhouette only). Gender and relationship-aware tinting were deferred.

### How it should fit the existing framework

- **Simulation remains authoritative.** Social and labour outcomes stay the Milestone 04/05 log events (`character.greeted`, transfers, `action.ended` labour, and so on). Expression does not choose actions or change relationships.
- **Storytelling already scores those events.** Chronicle tiers gate the HTML feed and camera; labour completions are **minor** (bubble-only, sampled + cooldown). Ordinary idle/move completions stay quiet.
- **Presentation inputs.** Age band (ordered lifespan fraction), profession, and listener age for social pairs. Behaviour traits are not double-dipped into line text. **Gender** remains absent. Milestone 17 tints a speech bubble from the pair: warm, cool, or cream.
- **Prefer deterministic presentation over a second truth.** Template lines hashed from `eventId` keep every client in sync without an LLM in the tick loop.
- **Client owns the ephemeral chrome.** Speech bubbles and short gestures live in PixiJS; cream pills for neutral talk (conflict red tint waits until conflict exists). Do not persist bubble text in the world save.
- **Keep one fact, many views.** Debug history stays the full log; the chronicle stays the scored window; expression is a third, short-lived view over the same event.

### Delivered

- Greeting and other social/trade completions trigger a short animation and a speech bubble; labour cues are bubble-only.
- Line selection reads age band and profession (and listener age for social/give).
- Cap concurrent bubbles and duration so a crowded map stays readable on stream.
- Docs note that bubbles are presentation, not new simulation state. Sprite catalog renamed `elder` → `keeper` (format 31).

### Out of scope (trimmed or later)

- Free-form multi-turn conversation; LLM in the tick loop; combat banter; dialog history replacing the chronicle.
- Relationship-aware line tint shipped in Milestone 17. Gender → when dialog needs it. Conflict red bubbles → when conflict is mapped.

### Definition of done

- [x] Scope above is implemented or explicitly trimmed.
- [x] Expression is driven from existing log/chronicle events, not a second event model.
- [x] Clients show the same deterministic lines for the same event.
- [x] Notes for whatever follows are written under `docs/roadmap/notes/`.

---

## Milestone 14 — Corpse rites

**Status: Complete**

Give the living ways to deal with the dead beyond waiting for time decay. Bodies can be buried or burned, hauled to a burial area, and they should press on nearby characters' mood so clearing them is worthwhile. Forced disappearance after a timeout remains the Feedback backstop when nobody acts.

Start from `docs/roadmap/notes/14-corpses.md`. Notes for shelter are in `docs/roadmap/notes/15-from-14.md`. Depends on Feedback's corpse time decay so rites and decay share one body lifecycle.

### Goal

Death leaves a body that matters for a while: it occupies space, holds or drops belongings by the rules already chosen, and makes the living uncomfortable until someone rites it or time takes it.

### Delivered

- **`burn` only** clears a body in place beside it. Empathy scores the rite. Completing writes `character.burned` (dramatic) with living `attendees`, bumps `meetings` among those pairs, removes the body (stacks vanish like decay).
- Starting burn opens a thin **`pyre` gathering**. Quiet villagers soft-seek the focus; need care and journeys still win. Solo host is enough.
- An adjacent corpse applies `CORPSE_DISCOMFORT` (0.5) via ambient comfort; it is not a fourth need.
- `character.burned` earns a mournful speech bubble via the M13 expression catalog (age-pair lines; presentation only).
- Streamer demo: `character.spawnCorpse` / `rite.begin` with immediate camera focus.
- Save format **33** stores `gatherings` and a burn cooldown. Feedback decay still clears uncleared bodies (`character.decayed`).

### Out of scope (trimmed or later)

- Full afterlife, religion, or faction funeral politics.
- Inheritance / family claims on the body's stacks (wait for families).
- Combat death variants before combat exists (old-age bodies are enough to start).
- Haul / burial sites → **Milestone 18**. Milestone 17 kept a quiet stranger from seeking an open pyre. Full RSVP, festivals, and new gathering kinds stay later.
- Bury as a second rite verb (burn-only first pass).

### Definition of done

- [x] Scope above is implemented or explicitly trimmed.
- [x] Uncleared bodies still disappear via the Feedback decay rule.
- [x] Rites are log facts, not presentation-only.
- [x] Notes for whatever follows are written under `docs/roadmap/notes/`.

---

## Milestone 15 — Shelter

**Status: Done**

Add a shared place to sleep so rest concentrates characters and creates regular proximity for social behaviour. Start simple: a demarked shelter area with free spots. Later deepen outdoor penalties, sleep quality, and sleeping-arrangement preferences.

Start from `docs/roadmap/notes/15-shelter.md`. Carry-forward from rites is in `docs/roadmap/notes/15-from-14.md`. Hand-off to quests is in `docs/roadmap/notes/16-from-15.md`.

### Goal

When fatigue calls for rest, characters travel to shelter and occupy a free sleep spot instead of napping wherever they stand on land. That nightly (or fatigue-driven) gathering should raise how often acquaintances end up beside each other.

### First pass

- One or more **demarked shelter areas** on the map (terrain or site list — camp-adjacent tiles are a likely first cut).
- `rest` (or a sleep variant) **paths to a free spot** in shelter when the need arises; spot occupancy while sleeping.
- If every spot is taken, define a simple fallback (wait nearby, claim next free spot, or rest outside with no extra penalty yet).
- Render shelter and occupied spots clearly enough for the stream view.
- Record enough state for save/restore (shelter sites, who occupies which spot).

### Later addendums

- **Circadian sleep (day/night + rest-time need rates + stream cue)** — **Done** 2026-12-25. Notes: `docs/roadmap/notes/15-circadian.md`. Hand-off: `docs/roadmap/notes/17-from-circadian.md`.
- **Downsides to sleeping outside** — deferred (`15-shelter.md`). Circadian sleep closed without an outdoor penalty.
- **Preferences for sleeping arrangements** — deferred. Milestone 17 stored valence and did not take this.

### Out of scope for the first pass

- Full housing, private homes, or settlement growth trees.
- Day/night clock and rest-time hunger/thirst multipliers — first pass used fatigue only; the circadian pass shipped them (`15-circadian.md`).
- Belonging as a fourth need (still separate unless shelter work proves it is required).

### Definition of done

- [x] First-pass shelter travel and free-spot sleep work and are saved.
- [x] Later addendums are implemented, explicitly deferred with notes, or dropped.
- [x] Regression covers shelter claiming and rest-at-shelter behaviour.
- [x] Notes for whatever follows are written under `docs/roadmap/notes/`.

---

## Milestone 16 — Quest tiers

**Status: Complete**

Expand quests beyond the single distant-camp journey into two tiers. Tier 1 creates purposeful new local interactions (and can be started by admin for a chosen character). Tier 2 is a later addition: leaving the village for a randomized stretch with resource rewards or serious failure costs.

Start from `docs/roadmap/notes/16-quests.md`. Carry-forward from shelter is in `docs/roadmap/notes/16-from-15.md`. Prefer landing Feedback's journey-impact measurements first so new kinds inherit sane rate and spotlight rules.

### Tier 1 — Small quests (first)

Short, local, purposeful interactions that push novelty:

- Greet someone they have not greeted before.
- Explore / interact with a resource or pile they have not used before.
- Similar “first time” errands that reuse existing actions and log facts where possible.
- May be **started by the world** under ambition/novelty rules, and **actively assigned by admin** to a particular character (command path, audited).
- Cadence caps so small quests create moments without flooding the chronicle.

### Tier 2 — Higher quests (later)

- Character **leaves the village** for a randomized duration between configured min/max limits.
- **Success:** return with resources (exact catalog TBD).
- **Failure:** negative effects; worst case **death**.
- Work through: descriptions, stream spotlight / chronicle tiers, and global caps so too many absences do not empty the map.
- While away, decide presence rules (hidden entity, absent flag, no local actions) so shelter/social/economy stay consistent.

### Out of scope for the first tier pass

- Full quest chains, faction contracts, or multi-stage narratives.
- LLM-authored quest text (deterministic templates first; expression milestone may flavour lines later).
- Replacing the existing journey until Tier 2 design says whether journey becomes a higher quest or stays a mid form.

### Definition of done

- [x] Tier 1 small quests exist, can auto-start and be admin-assigned, and are rate-limited.
- [x] Tier 2 expeditions leave the village, return with a haul or a burden, and can be admin-assigned; see `docs/roadmap/notes/16-quests.md`.
- [x] Spotlight and anti-spam rules are documented and tested.
- [x] Notes for whatever follows are written under `docs/roadmap/notes/` (must point at Circadian sleep as the next hard gate).

### What shipped (first pass, 2026-12-22)

Three small kinds in `QUEST_KINDS`: `greet` (someone never met), `explore`
(a camp or pile never laboured at), `visit` (the acquaintance seen longest
ago). Each finishes on the real action: a meeting for greet and visit, a
completed labour visit for explore. One quest slot per character, shared
with the journey. Auto-start needs quiet needs, sociability or curiosity of
at least 0.4, and respects a per-character rest, 2 starts per 5 seconds and
a cap of a quarter of the living. `quest.assign` lets admin, streamer or
system send one character, audited on the `quest.started` fact, and refuses
with a reason when it cannot work. Completion pays one renown and one
seeded item. Small quests score minor to start and abandon, notable to
finish, and never move the camera. Save format 36 adds `renown` and
`usedSites`. Tests: `packages/simulation/src/quests/quests.test.ts` and the
Milestone 16 group in `regression.test.ts`.

### What shipped (Tier 2, 2026-12-22)

New departures are expeditions. The journey kind remains so a save that
still holds one can finish it. An expedition hides the character for
300–600 seconds, capped at three away and 15% of the living. Success
returns one of each item, +1 renown and a timed blessing. Failure clears
inventory, drops renown by one, and applies a timed burden and shunning.
Each return names one of thirty saved tales. Tying rewards, difficulty, and which expedition a villager takes to that tale is Milestone 19. Effects are saved and expire on their own. Path lines are a debug toggle,
off unless an operator turns them on. Save format 37 adds `effects`.
Tests: `packages/simulation/src/quests/quests.test.ts`. Close-out locks
are the Milestone 16 group in `regression.test.ts`. Hand-off to Circadian
sleep: `docs/roadmap/notes/circadian-from-16.md`. Explore expiry stays an
arm for Milestone 20. Tale rewards and expedition choice stay Milestone 19.

---

## Circadian sleep (hard gate after 16)

**Status: Complete**

Shelter deepen: synchronized rest rhythm, rest-time hunger/thirst gain, and stream day/night visuals so meetup density has a readable night/dawn shape instead of all-day pad occupancy.

Closed 2026-12-25. Hand-off: `docs/roadmap/notes/17-from-circadian.md`.

Start from `docs/roadmap/notes/15-circadian.md` and the hand-off in `docs/roadmap/notes/circadian-from-16.md`. Background: shelter hub A/B and vitals-vs-hubs recommendation in `15-shelter.md` / `12-from-11.md`.

### Goal

Bias the village toward a shared sleep window; keep sleepers from bleeding out to water/food mid-bout; show time-of-day clearly on the stream; re-measure social/labour vs today’s fatigue smear.

### In scope

- Day/night or rest-phase clock biasing shelter rest (fatigue spine remains).
- Reduced hunger/thirst gain while resting (tuning + balance A/B).
- Client/stream visual cue for phase (tint and/or simple clock — one composition).
- Occupancy / social / labour soak notes; capacity under sync.

### Out of scope

- Housing trees, arrangement preferences, belonging, global vitals retune for social.
- Quest-tier feature work (finished or deferred under 16 before this opens).

### Definition of done

- [x] Rest-phase bias and rest-time need-rate multiplier are live and tested.
- [x] Stream time-of-day / night-shelter cue is shipped.
- [x] Balance notes updated; `15-circadian.md` DoD checked.
- [x] Hand-off note written; Milestone 17 unblocked.

### What shipped (2026-12-25)

A 20-minute clock, derived from `elapsedSeconds`, gathers rest at night
and leaves daytime rest for high fatigue. Resting hunger and thirst rise
at half the daytime rate. New quests wait from dusk through night. The
stream washes the map and names the phase. Save format stays 37.
Close-out locks are the circadian group in `regression.test.ts`.

---

## Milestone 17 — Social depth

**Status: Complete**

Closed 2026-12-25. Hand-off: `docs/roadmap/notes/18-from-17.md`.

Flesh out the social system beyond “met + meetings.” Work in order: assess what today’s verbs and graph actually do, grow **relationship state** so pairs carry meaning, then add dimensions and verbs that write into that state. Keep the strong spine (pair graph, shared log, social cooldowns, seek-known-person routing).

**Claims the M04 leftover belonging need** — agreed 2026-12-25: phase 3 delivers a thin loneliness pressure that seeks company. A full fourth need waits.

Start from `docs/roadmap/notes/17-social.md` and the hand-off in `docs/roadmap/notes/17-from-circadian.md`. Prefer Feedback needs-balancing first. Assessment should see the circadian night peak and dawn linger, not only fatigue smear. Shelter (15) and expression (13) help density and flavour — **relationship-aware expression tint** (meeting count / valence colouring of speech bubbles) was deferred from Milestone 13 and belongs here once pairs carry meaning.

### Phase 1 — Assess

- [x] Measure and write down which social actions fire, what they change, and what is log/presentation-only.
- [x] Decide what to keep, thin, or rewrite before adding verbs.
- [x] Belonging: phase 3 delivers a thin loneliness pressure that seeks company.
- [x] Quiet-time gates understood against the circadian village. Assessment and decisions are in `docs/roadmap/notes/17-social.md`.

### Phase 2 — Grow relationship state

- Extend `RelationshipRecord` (or equivalent) beyond `meetings` / last event — e.g. valence, trust, or a small fixed set of dimensions.
- Every social completion updates that state, including give, buy, and bring. A keep that lasted still counts when the partner leaves.
- Persist and inspect the new fields; chronicle may summarise meaningful shifts later.
- Once state exists on the client (or via chronicle hints), wire **expression tint** from Milestone 13: familiar vs stranger warmth, and later valence — without double-dipping behaviour traits into line text.

### Phase 3 — Dimensions, verbs, and build-out

- Comfort gains a real consequence. Confide and bluff keep the verbs and give the listener a real effect.
- Add new social dimensions/verbs only when they write into relationship state or clear world facts.
- Deliver the thin loneliness pressure. Then the claimed leftovers: speech tint, a small renown pull, and a thinner GroupEvent pass.
- Foundation reads, shipped 2026-12-25: companion walk prefers warmth; a believed high need can draw comfort or bring; a bluff lowers valence; keep, confide, and give prefer the more trusted known neighbour. See `docs/roadmap/notes/17-social.md`.

### Out of scope

- Aggression/courage (combat), factions, families, settlements.
- Merging shelter, circadian sleep, expression, or quest-tier delivery into this milestone (circadian is a prior hard gate).
- Replacing the log with per-character diaries.
- LLM-authored conversation in the tick loop (expression may flavour lines over facts).

### Definition of done

- [x] Phase 1 assessment is written into the notes and agreed, including the belonging decision.
- [x] Relationship state is richer than meeting counts, saved, and inspected.
- [x] At least one former weak verb gains a real consequence, or is explicitly presentation-only.
- [x] Belonging (or an agreed substitute / explicit “not needed”) is resolved per phase 1.
- [x] New verbs/dimensions, if any, are gated on relationship state.
- [x] Regression covers relationship updates; notes for whatever follows are written.

### What shipped (2026-12-25)

Pairs store valence and trust. Every social completion writes that
state, including give, buy, bring, and a keep that lasted. A bluff
cools the pair. Listeners keep confide and believed-bluff reports.
Comfort eases the neighbour’s worst need. Quiet loneliness walks
toward company. Speech tints from the pair. Companion walk prefers
warmth; keep, confide, and give prefer trust; comfort and bring can
read a belief. Save format **39**. Close-out locks are the Milestone
17 group in `regression.test.ts`. Directed bonds stay Milestone 21.

---

## Milestone 18 — Economy depth

**Status: Complete**

Closed 2026-12-28. Hand-off: `docs/roadmap/notes/19-from-18.md`.

Enrich the goods / material / food loop the way Milestone 17 enriches social: assess what is already meaningful, land logistics that M09 left open, then grow catalog, jobs, and trade. Keep the strong spine (sparse inventories, pile renewal, profession labour order, skill yield, invariant checker).

Start from `docs/roadmap/notes/18-economy.md` and the hand-off in `docs/roadmap/notes/18-from-17.md`. Phase 1 is agreed: the 2026-12-25 soak stands, targets are qualitative, and Phase 2 starts with stack routing, then loot. Prefer Feedback needs-balancing first so labour visibility is measured fairly. Coordinate corpse inventory with Feedback decay and Milestone 14 rites.

### Phase 1 — Assess

- Measure how often work/gather/craft/dine/give/buy/bring fire vs free `eat`, and how profession/skill show up in seeded worlds.
- Decide what is “real but shallow” vs under-used; set targets for a healthier economic loop on stream.
- Agreed 2026-12-26: keep the existing soak; qualitative targets; stack routing before loot. See `docs/roadmap/notes/18-economy.md`.

### Phase 2 — Logistics spine

- **Route to a stack** (and/or haul goals) so characters can seek items, not only tiles and people. This lands first. `stackRoute` landed 2026-12-26; buy walks to a known living food holder.
- **Taking from a body** (loot) aligned with death, decay, and rites — one coherent rule for stacks on corpses. This follows stack routing. `loot` landed 2026-12-26: one unit from a body, save **40**, leftovers vanish with burn or decay.
- Persist and inspect any new goal/loot state; keep `economyViolations` honest.
- **Haul and burial sites** share that corpse-inventory story. Landed 2026-12-27: stamped burial ground, `haul` and `bury`, save **41**. Burn-in-place stays the rite when empathy beats the haul or the map has no burial ground.

### Phase 3 — Enrichment

- **Changing profession** (and any specialization beyond 2× own-job yield). Landed 2026-12-27: five productive visits at another job change the profession and reset practice, save **42**. Further specialization is not included.
- **Advanced trade** beyond adjacent 2-goods-for-1-food (prices, stock goals, longer-range exchange — without requiring full settlements). Phase 3 remeasured trade: buy fired on all three seeds, so existing trade was kept under the agreed conditional decision. Deferred to **Milestone 22** on 2026-12-28.
- Optional catalog growth (new items) only when logistics can move them. Deferred to **Milestone 22**.

### Out of scope

- Full settlements, factions, wages, or territory (later society milestones).
- Merging needs retunes (Feedback), corpse *rites* UX (14), or quest reward tables (**Milestone 19**) into this delivery — integrate at the boundaries only.
- Non-depleting infinite piles as the default (director bounty / scarcity stay intentional).

### Definition of done

- [x] Phase 1 assessment is written into the notes and agreed. The soak, qualitative targets, and agreed decisions are in `docs/roadmap/notes/18-economy.md`.
- [x] Route-to-stack (or agreed substitute) and body loot policy are implemented and saved. Haul and burial sites landed with that corpse-inventory story on 2026-12-27.
- [x] Profession change and/or advanced trade landed, or explicitly deferred with a named follow-on. Profession change landed 2026-12-27.
- [x] Economy invariants and regression cover the new paths.
- [x] Notes for whatever follows are written under `docs/roadmap/notes/`.

### What shipped (2026-12-28)

Characters seek a named stack held by another character. They loot one unit
from a body, or haul a body to a burial ground and bury it. A carried body is
reserved for burial until dropped. Five productive visits at another
profession's job change a character's profession and reset practice. Save
format **42**. Close-out locks are the Milestone 18 group in
`packages/simulation/src/regression.test.ts`. Advanced trade and catalog
growth moved to Milestone 22; bring visibility and needs pacing moved to
Milestone 20.

---

## Milestone 19 — Quest depth

**Status: Complete**

Elaborate expeditions and their tales. Milestone 16 gave each return one of thirty saved lines, chosen apart from the outcome. This pass makes the tale matter.

Start from `docs/roadmap/notes/19-quests.md` and the hand-off in `docs/roadmap/notes/19-from-18.md`. Economy logistics from Milestone 18 should be in place first, so a tale can pay in goods the village can actually move.

### In scope

- Tie the expedition reward to the tale and to a difficulty, instead of the flat haul of one of each item.
- Choose which expedition a villager takes by more than the current ambition, quiet-needs, and cap rules.
- Keep the saved tale on the return fact, so the chronicle and any later reward still agree.

### Out of scope

- Faction contracts, LLM-authored text, and chains that mix small quests
  with expeditions. A personal expedition follow-on landed after the first
  pass; those broader forms stay deferred and have no milestone yet.
- Reopening Circadian sleep, Social depth, or Economy depth to do this.

### Definition of done

- [x] A return's reward and difficulty follow its tale.
- [x] Expedition choice uses more than the Milestone 16 gates.
- [x] Saves, inspection, and the chronicle still agree on the tale.
- [x] Notes for whatever follows are written under `docs/roadmap/notes/`.
  See `docs/roadmap/notes/20-from-19.md`.

### What shipped (2026-12-29)

Named expeditions in `packages/shared/src/expeditions/catalog.ts` carry the
difficulty, rewards, tales, and arrival messages. A return pays that tale.
Choice starts from personality and later follows history, missing rewards,
profession, and skill. A success at the old mine unlocks the collapsed shaft
for that villager only, and their next departure takes it. Save format **44**.
Close-out locks are the Milestone 19 group in
`packages/simulation/src/regression.test.ts`. Faction contracts, LLM-authored
text, and small-quest chains remain deferred.

---

## Milestone 20 — Emergence trials

**Status: Planned — after Milestone 19**

A long tuning pass. Change one set of values at a time, run the same seeded worlds, and keep what moves the village toward emergent behaviour. The goal is characters whose needs, traits, work, company, and quests produce different stories without a script. The pass also writes down what tuning cannot fix, and which missing system that gap belongs to.

Start from `docs/roadmap/notes/20-emergence.md` and the hand-off in `docs/roadmap/notes/20-from-19.md`. Use the balance harness in `packages/simulation/src/balance/`. Circadian sleep, Social depth, Economy depth, and Quest depth should already be in the loop, or the numbers will be measuring a village those milestones are about to change.

### In scope

- Iterate needs pace, quiet and urgent lines, recovery, quest caps, explore rules, expedition rates, and the other values that gate ordinary behaviour.
- Compare each arm on fixed seeds and a long soak: need-care, labour, social actions, wander, quest starts and finishes, expeditions, and whether traits still change what a character does.
- Keep a change only when the soak and the chronicle both show a better village, not when one counter rises.
- Record the values that shipped, the arms that failed, and the behaviours that stayed flat because a system is missing.

### Out of scope

- New verbs, factions, combat, or settlements, except as a named gap for a later milestone.
- Retuning during Milestones 16 through 19, beyond a fix those milestones already own.
- Treating a shorter soak, or a single seed, as the result.

### Definition of done

- [ ] The trial arms, seeds, and measures are written down before the values change.
- [ ] The kept values are live, and the rejected arms are recorded with why.
- [ ] The notes say which emergent behaviours now appear, and which gaps remain.
- [ ] Each remaining gap names the later milestone or the accepted limit. Social model gaps that need directed bonds, replies, or dated beliefs name Milestone 21.
- [ ] Notes for whatever follows are written under `docs/roadmap/notes/`.

---

## Milestone 21 — Social architecture

**Status: Planned — after Milestone 20**

Replace the Milestone 17 shared pair record with a social model that can carry one-sided feelings, listener replies, refusal, and later conflict. Keep the fixed tick and the log spine. Do not add a general event bus.

Start from `docs/roadmap/notes/social-architecture.md` and `docs/architecture/decisions/005-social-tick-and-log-spine.md`. Milestones 18 through 20 should already be closed, so economy, quests, and the emergence soaks are measuring a finished loop. Pull this milestone forward to immediately after Milestone 17 close-out only if a reply or a one-sided bond is required before Milestone 18.

### Goal

Characters can hold a different view of the same pair, a listener can answer or refuse, and a belief can go stale. Existing social verbs keep working on the new model. Later conflict, belonging, and festivals can consume directed bonds without another rewrite of the pair record.

### In scope

- Directed bonds: one pair identity, with a separate view each way. A save upgrade copies today’s shared valence and trust onto both sides.
- Social intents for seek, address, care, trade, and refuse, separate from the need and labour action catalog.
- A short interaction resolved inside the tick: speaker, listener, verb, offered fact, and a listener response. The log writes one fact only after that resolution.
- Beliefs as claims with a speaker, a time, and a later confirmation or contradiction. Care reads a fresh claim.
- Inspection, chronicle, and the stream still read the log and the saved bonds.
- Regression locks the migrated verbs and the new directed reads.

### Out of scope

- A general event bus, per-character diaries, or LLM conversation in the tick.
- New conflict verbs, factions, families, settlements, or festival kinds. Those may consume this model later.
- Retuning needs, labour, or quest cadence. That stays Milestone 20.
- Reopening Milestone 17 close-out to do this rewrite.

### Definition of done

- [ ] Directed bonds are saved, inspected, and upgraded from the shared pair record.
- [ ] Existing social verbs run through intents and a listener interaction, and still write one log fact.
- [ ] A stale or contradicted belief no longer drives comfort or bring.
- [ ] The 1,000-entity tick stays within the current budget.
- [ ] Regression covers the migrated social contract; notes for whatever follows are written.

---

## Milestone 22 — Village specialization and external trade

**Status: Planned — requires Milestone 18**

Villages use their seeded resources to gather low-tier goods, craft higher-tier goods, and trade for what they lack. A metal-rich village with little food exports metal goods for food. A food-rich village exports surplus food or water for wood and metal, crafts useful items, and sells those products.

Start from `docs/roadmap/notes/22-external-trade.md`. This milestone takes over the advanced trade deferred from Milestone 18. It is numbered 22 to keep the existing milestone numbers; it depends only on Milestone 18.

### Extends Milestone 18

- Append resources and crafted items to the sparse inventory catalog, and add data-defined recipes beside the existing work, gather, and craft actions.
- Extend renewable piles with seed-dependent resource abundance.
- Reuse `stackRoute`, atomic item transfers, profession labour order, skill yield, and profession change.
- Apply the existing loot, burn, decay, and burial rules to new items.
- Keep local buy, give, and bring between villagers.
- Extend saves, inspection, the log, the chronicle, and `economyViolations` to the trader and communal storage.

### In scope

1. Define a small catalog of raw resources and crafted goods, and generate villages with different resource abundances.
2. Add a visible trader who visits a specific point each day with limited stock and a limited demand for certain items. Villagers trade from their own inventories at fixed ratios, and the trader leaves.
3. Add communal storage, with explicit deposit and withdrawal rules, that villagers can use to trade with the trader.
4. Give crafted goods local uses and add sinks so items do not accumulate indefinitely.

### Later

- A dynamic market that responds to supply and demand and is consistent across simulations.
- Trade of goods between simulation instances.

### Potential pitfalls

- Free eating and drinking can make imported food and exported water unimportant.
- Items accumulate without consumption, spoilage, or wear.
- Trade loops can create value without labour; integer barter leaves remainders.
- Barter can fail when the trader lacks what a villager needs, and early arrivals can exhaust limited stock.
- Communal storage needs clear ownership and access rules.
- A daily visit can pull the whole village away from labour.
- Villagers may all switch to the most profitable profession.
- Some seeds may be unable to obtain essential goods.
- The external trader may crowd out trade between villagers.
- More item types increase routing costs against the 10 ms, 1,000-entity tick budget.
- Saves must restore a visit in progress and account for imports and exports.
- Dynamic prices can oscillate, and trade between instances can duplicate or lose goods when worlds pause or restore saves.

### Out of scope

- Full settlements, factions, wages, and territory.
- Retuning needs or free eating; that stays with Feedback / Milestone 20.
- The directed social model of Milestone 21.

### Definition of done

- [ ] Different seeds produce visibly different resources, crafting, and exports.
- [ ] A visible daily trader arrives, trades at fixed ratios from personal inventories and communal storage, and leaves.
- [ ] Trader visits and communal storage survive a save, appear in inspection, and satisfy the economy invariants.
- [ ] Existing local trade and the 1,000-entity tick budget still hold.
- [ ] Regression covers the new paths, and notes for whatever follows are written under `docs/roadmap/notes/`.

---

## Milestone sequencing notes

The sequence is a planning guide, not a rigid dependency graph.

Some persistence, observability, testing and communication work must begin early. Avoid implementing advanced systems simply because they appear later in the roadmap; validate the preceding gameplay loop first.

A milestone should establish a working foundation for the next one without prematurely implementing its full scope.

The project should remain runnable throughout development. Prefer small, verifiable increments and update architecture documentation when implementation decisions materially change.

Milestone 21 is the scheduled social architecture change. It keeps the tick and the log spine, and replaces the shared pair record with directed bonds, social intents, and a short listener interaction. It follows Milestone 20, unless a reply or a one-sided bond is required sooner. Brief: `docs/roadmap/notes/social-architecture.md`. Decision: `docs/architecture/decisions/005-social-tick-and-log-spine.md`.

Closing a milestone follows `docs/roadmap/closeout.md`: lock behaviour
in `packages/simulation/src/regression.test.ts`, run the suite, and
write notes for the next milestone under `docs/roadmap/notes/`.