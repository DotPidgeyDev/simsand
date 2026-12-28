# Simulation Architecture

**Status:** Active implementation — gameplay systems through Milestone 18  
**Version:** 1.4  
**Last updated:** 2026-12-27

## 1. Purpose

The simulation is the authoritative model of the world. It owns gameplay state, decides what characters and other entities do, and applies all consequential changes.

Rendering, chat integrations and administration are clients of this model.

The simulation must remain independent of presentation and external application concerns. It should be possible to run and test the simulation without starting a browser or connecting to livestream platforms.

The current implementation includes the ECS world, fixed-timestep clock,
behaviour (actions, needs, movement), economy, social relationships and
memories, quests, population, world director, commands, snapshots, and
persistence capture/restore.

Later milestones add depth (combat, belonging, richer economy, time
scaling, and similar) rather than replacing this core.

---

## 2. Execution model

Use one dedicated Node.js `worker_thread` as the authoritative simulation process initially.

**Status: Implemented — foundational functionality**

The worker currently owns:

- ECS world and entity/component state.
- Simulation clock and tick counter.
- Simulation runner and execution loop.
- Seeded initial population.
- Simulation systems.
- World snapshot and delta generation.

The worker is responsible for advancing the simulation independently of browser connections.

The main application process owns:

- Server lifecycle.
- Worker creation and termination.
- WebSocket server.
- Browser client connections.
- Distribution of simulation updates.

The main application must not maintain a second authoritative copy of gameplay state.

### Worker lifecycle

The server creates the simulation worker and sends an initial `world.start` message containing the optional seed and population size.

The worker initializes the ECS world, creates the initial population, initializes the clock and runner, and starts the simulation loop.

The worker then sends a `world.ready` message to the server.

The server requests an initial snapshot and subsequently distributes snapshots and incremental updates to connected browser clients.

The current worker lifecycle supports:

- Startup.
- Pause.
- Resume.
- Snapshot requests.
- Termination.

- Persisted-world capture between ticks (`world.persist.request`).
- Restoring from a persisted world passed in `world.start`.

Automatic recovery is implemented on the server: `SimulationSupervisor`
restarts the worker from the latest valid save after an unexpected exit,
with exponential backoff up to one minute and a give-up policy after too
many crashes in a window (see `docs/architecture/persistence.md`). Unsaved
progress since the last confirmed save is lost, as with an unclean exit.

---

## 3. ECS model

The simulation uses bitECS 0.4 as its Entity Component System implementation.

The ECS library is currently accessed directly by the simulation package. A small internal abstraction may be introduced later if implementation experience or profiling justifies it.

### Entities

Entities are runtime identities to which components are attached.

The current implementation creates entities through a dedicated character creation function.

Each initial character receives a string identifier such as:

`character-0001`

These identifiers are stored in the `Identity` component and are used when producing snapshots and communicating with the browser.

The underlying bitECS entity handle is separate from this identifier. The simulation world keeps a map from stable ID to bitECS handle. `createCharacter` registers each character there and rejects IDs that already exist. `removeCharacter(world, id)` removes the bitECS entity and its map entry.

bitECS reuses handles after removal, so handles must never leave the simulation or be persisted. Snapshots, deltas and other external contracts use stable IDs only.

Persisted worlds store stable IDs only. `restorePersistedWorld` recreates each character through `createCharacter`, which rebuilds the map with fresh handles.

### Components

Components are small data structures describing entity state.

The current components are:

| Component | Current data | Purpose |
|---|---|---|
| `Identity` | `id`, `name` | Stable ID and display name |
| `Position` | `x`, `y` | World coordinates |
| `Velocity` | `x`, `y` | Movement vector |
| `Appearance` | `color`, named `sprite` | Colour and a catalog sprite id |
| `Attributes` | seven scores, 1–10 | Physical and mental capability |
| `Personality` | ten traits, 0–1 | Disposition, distinct from capability |
| `Needs` | hunger, thirst, fatigue, 0–1 | 0 is satisfied and 1 is critical |
| `Lifecycle` | `alive` or `dead`, `ageSeconds` | Whether the character still acts, and how long they have lived |

Components are implemented using bitECS 0.4-compatible data structures.

Future components may include:

- Character attributes.
- Needs and conditions.
- Skills and experience.
- Inventory references.
- Action state.
- Health and combat attributes.
- Relationships.
- Faction affiliation.
- Personality and ambitions.

Components should remain focused on representing data rather than implementing gameplay behaviour.

### Character profile

Attributes, personality, needs and lifecycle are component data because later systems will read them for every character on a tick. Strings such as the name live in plain arrays beside the numeric components, the same way stable IDs already do. Sparse graph-shaped data (memories, relationships, inventories, quests, log indexes, director and population state) lives in Maps and arrays on `SimulationWorld`, not in per-tick ECS queries.

`generateCharacterProfile(seed, id)` in `packages/simulation/src/characters/profile.ts` builds the profile from the world seed and the stable ID, using its own random stream, so it never changes where characters are placed. The same character therefore gets the same profile when an older save is upgraded. A profile supplied at creation, including one read back from a save, is checked with `assertCharacterProfile` and stored as given.

Attributes are integers from 1 to 10. Personality traits are 0 to 1. Needs are 0 (satisfied) to 1 (critical); generated characters start between 0.15 and 0.45. Names come from a small placeholder list. Each tick runs actions before needs and needs before movement (see section 6). Fatigue rises while a character walks, works, gathers or crafts, holds still while they stand, talk, eat or drink, and falls while they rest. The day clock decides when rest starts: by day fatigue must reach 0.8, at night 0.3, and dusk lowers that line over the last 90 seconds of day. A night rest holds until dawn. A rest continues down to 0, so the same fatigue value means opposite things on the way up and the way down; the resting flag is saved for that reason. The clock is derived from `elapsedSeconds`, which is already saved. Constitution sets the gain: `packages/simulation/src/tuning.ts` uses `0.015 × (11 − constitution) / 10` per second, so constitution 10 tires at a tenth of the rate of constitution 1. Recovery is 0.025 per second. Those speeds, and the hunger and thirst speeds, are the defaults there and can be overridden with `SIMSAND_FATIGUE_GAIN_PER_SECOND`, `SIMSAND_FATIGUE_RECOVERY_PER_SECOND`, `SIMSAND_HUNGER_GAIN_PER_SECOND`, `SIMSAND_HUNGER_RECOVERY_PER_SECOND`, `SIMSAND_THIRST_GAIN_PER_SECOND` and `SIMSAND_THIRST_RECOVERY_PER_SECOND`. Inspection reports both fatigue rates as derived stats. They are computed, not stored.

Hunger and thirst rise while a character is not already recovering that need. While they rest, those two gains run at half the daytime rate (`restNeedGainMultiplier`, default 0.5). The action system chooses when to eat, drink or rest. A meal or drink recovers at 0.02 per second until the need reaches 0, and a need at 0.8 interrupts whatever else they were doing. Hunger and thirst start to matter again above 0.3. Fatigue counts as quiet up to the same line that starts rest, so by day work and social actions continue until fatigue reaches 0.8. Only one of those recoveries runs at a time. The gain is 0.0032 per second, so a meal is visible within a few minutes and does not last as long as the climb. Balance soaks (2026-12-17) found that lowering those gains frees labour and wander but does not reliably raise social completions: social still needs quiet needs (`comfortable()`), while water, shelter and camp act as shared destinations that create adjacency after recovery. Prefer hub concentration (shelter, post-wake linger) over softer vitals when targeting social density — see `docs/roadmap/notes/12-from-11.md` and `docs/roadmap/notes/15-shelter.md`. Dead characters are left unchanged, and their action becomes idle. Age increases only while a character is alive. `packages/simulation/src/systems/lifecycle.ts` ends the life when age reaches `lifespan × constitution` seconds, then clears rest, eating and drinking. The default lifespan is 6 hours, from `packages/simulation/src/tuning.ts`, and `SIMSAND_LIFESPAN_PER_CONSTITUTION_SECONDS` replaces it. A value of 600 restores a 10-minute life per point. A new character's starting age comes from `startingAgeSeconds`, which does not touch the profile's random stream, and is always below the span. Inspection reports the span as a derived stat.

`spriteIdFor(seed, id)` picks a name from `SPRITE_IDS` (`wanderer`, `scout`, `keeper`) with its own salt, so the choice never shifts the profile stream. `assertSpriteId` rejects anything outside the catalog when a character is created or a current save is loaded. The client draws wanderer as a square, scout as a diamond and keeper as a triangle. Resting overrides that shape with a circle. Eating or drinking draws a ring around the character. A dead character is an X. Save format 31 renames the old `elder` silhouette to `keeper` so it is not confused with age.

The rates are provisional so a rest cycle is visible within a couple of minutes.

### Systems

Systems process entities with relevant component combinations.

The current simulation includes:

**Action system**

- Runs after lifecycle and before needs.
- Each of `idle`, `move`, `eat`, `rest`, `drink` and `work` is a definition: its score, when it can be chosen, how long it continues after the minimum commitment, whether its need is urgent, and the resting, eating, drinking or working flag it sets. The list order is the tie break.
- Scores come from those definitions, then a stable bias of at most 0.05 is added per action. The bias comes from the world seed and the character id, on its own salt, and is not saved. Inspection shows the biased scores. A pressing need still outranks the bias.
- A meal is available only on land, while hunger is above 0.3 and its cooldown has elapsed. Rest is available on land once fatigue is above the current day or night rest line. A night sleeper keeps the bed until dawn, including after an urgent meal or drink. One already underway in the water ends immediately. A drink requires the character to be standing on water. Work requires standing on a camp while hunger and thirst are at or below 0.3 and fatigue is at or below the current quiet line, and the visit ends once a need rises past that. Work, gather and craft score `(0.5 + 0.5 × industriousness)` times remaining comfort (`LABOUR_BASE`). Move and idle score curiosity and its opposite times remaining comfort, weighted by 0.75 (`WANDER_WEIGHT`), so a job outranks wandering unless the character is lazy and strongly curious or incurious. While thirst is above 0.3 they will not idle when a water route exists, so on dry ground they walk toward it, and in the water walking is held so they can drink. Once thirst is back to 0.3 they walk toward land, unless a walk to someone they know or to the place their profession puts first is underway; those routes may cross water. While every need is quiet, a route exists, and the job outranks idle and move, they walk to the camp or pile their profession puts first. A lazy, strongly incurious character stands; a lazy, strongly curious one keeps walking and can leave a camp. The walk steps around rock. A map with no way through does not start that walk. A walk for any other reason keeps its direction. Thirst at 0.8 interrupts only when they are already in the water, and hunger or fatigue at 0.8 interrupts only on land. Move otherwise requires the character to be alive, and it ends on a camp while they are comfortable enough to work. Idle stays available on land when they are not thirsty and have no camp to reach, and after death. Inspection shows the available set.
- Keeps the choice for at least 5 seconds. Eat, drink and rest then continue until that need reaches 0. A held food sets hunger to 0.
- A need at 0.8 interrupts the current choice. The interrupted action cannot be chosen again for 20 seconds, and the ending is recorded as interrupted. Finishing an action records it as completed and does not start that cooldown, except that finishing greet, comfort, keep, confide, bluff, give, buy or bring sets all eight aside for 30 seconds (`SOCIAL_ACTIONS`, `SOCIAL_COOLDOWN_SECONDS`), so two acquaintances do not cycle through them. A meal or rest that cannot continue where they stand is recorded as failed, as is a drink, meal or rest they would take but have no route to start. A failure does not start that cooldown. Only one recovery runs at a time. Inspection shows the latest ending.
- Writes the resting, eating, drinking and working flags that needs and movement read. Work does not change a need rate.
- `greet` scores sociability times remaining comfort and starts beside any living neighbour. `comfort` scores empathy the same way and starts when a neighbour's hunger, thirst or fatigue is above 0.3, or when a kept report of that neighbour is worse than the live needs. The visit aims at the neighbour with the highest of those needs, eases that neighbour's worst need at 0.01 per second while the stand lasts, continues until that need falls to 0.3 or the actor's own needs rise past 0.3, and fails if the neighbour leaves. Completing either action writes one shared relationship and one log event.
- `bring` scores empathy the same way and is preferred to comfort when both can start (`ACTION_PREFERENCES`). It starts beside someone already met who holds no food and is hungry past 0.3, already at the free meal, or believed hungry from a kept report, while the actor holds food and their own needs are quiet. Completing it hands over one food as one `item.transferred` event with action `bring`. With nobody like that beside them, a character holding food walks to the one they have met most (`recipientRoute` in `social/provision.ts`), when bringing outranks wandering and the labour they would otherwise walk to does not score higher.
- `stackRoute` walks to the nearest reachable holder of one item. Buy uses it for a known living holder of food. `loot` scores greed and starts beside a body that still holds a stack. Completing it takes one unit of the first catalog item as one `item.transferred` event with action `loot`, and writes no meeting. A greedy quiet character walks to that body when loot outranks wandering and a pyre is not already being sought. A body already being hauled is not a loot target.
- `haul` scores industriousness through remaining comfort and starts beside a body when a burial ground exists and the haul beats a pyre. Completing it writes `character.hauled` and the body follows the hauler, stacks still on it. The hauler then walks to burial. `bury` starts on the burial ground and writes `character.buried`, removing the body and whatever stacks remain. Burn still wins when empathy beats the haul, and a map with no burial ground keeps burn-in-place. Burn and decay still remove leftover stacks.
- A character on a journey (see the quest system) walks the route to its camp whenever their needs are quiet. Labour and keep do not start along the way. Food to bring comes first; company and labour walks wait.
- Practice counts completed visits at a character's own job, the first in their profession's order. From 10 (`SKILLED_AT`) that job yields twice: a worker's visit two goods, a gatherer's two material while the pile has them, a crafter's two food from one material. Practice is saved and shown by inspection. Productive visits at another profession's job are counted separately. After five at the same other job (`CHANGE_PROFESSION_AT`), the character changes to that profession, writes `character.professionChanged`, and starts with no practice.
- A carried body is reserved for burial. Nobody can burn, loot, or haul it while it is carried, and picking it up closes an open pyre for it. If the hauler dies or is removed, the body is dropped and can be burned again. A hauler does not automatically leave on an expedition; an assigned expedition drops the body at the departure point. Time decay still applies. While the hauler's needs are quiet, they go directly to the burial ground and bury the body before resuming labour, company or a quest. New burial grounds sit about 14 tiles from the shelter.

**Lifecycle system**

- Runs after `renewPiles`, before population, actions, needs and movement.
- Ages each living character by the tick length.
- Sets a character to dead when their age reaches the lifespan constitution gives them.
- Clears resting, eating and drinking at that moment, and does not age the dead.
- Writes one `character.died` log event naming the character, the cause (`old_age`) and their age.

**Movement system**

- Queries entities containing `Position` and `Velocity`.
- Calculates new positions using the fixed simulation timestep.
- Bounces entities off the map edges: the distance past the edge is mirrored back inside, and that velocity component is reversed.
- Skips dead characters and characters who are idle, resting, eating or drinking, leaving their position and velocity unchanged.
- Updates entity positions.

**Quest system**

- Runs after movement. A journey still under way ends when they step onto its camp.
- Every 5 simulated seconds an ambitious character with quiet needs may leave on an expedition, if fewer than three and fewer than 15% of the living are already away. They stay hidden for the stretch drawn from that expedition's difficulty. Small errands use the same check. From dusk through night no new expedition or small quest starts. One already under way may finish. `quest.assign` refuses with `night`.
- At departure the villager chooses a named expedition from `packages/shared/src/expeditions/catalog.ts`, the single catalog for adding expeditions, their difficulties, rewards, tales, arrival messages, and any earlier expedition a follow-on requires. A follow-on stays closed until that villager succeeds at the earlier expedition. The success unlocks it only for them, and their next departure takes that follow-on before any other expedition. A failure leaves the follow-on required, so they can try it again. `quest.assign` may send a locked follow-on. Other choices follow personality early. By 4 renown, renown and expedition history lead, followed by the rewards missing from the inventory, then profession and skill, then personality. The chosen plan is saved with the quest.
- Easy expeditions succeed 80% of the time, pay 2 items and 1 renown, last 300–400 seconds, and lose a quarter of each stack on failure. Medium ones succeed 50%, pay 4 items and 2 renown, last 400–500 seconds, and lose half. Hard ones succeed 25%, pay 6 items and 3 renown, last 500–600 seconds, and lose everything. Losses are rounded per stack. A skilled villager whose current profession matches on return gains 5 percentage points of success chance, unless an operator fixed that chance.
- Returning writes `quest.completed` with the outcome, the saved tale, the difficulty, and the items gained or lost. Success applies a blessing. Failure lowers renown and applies a burden and shunning. Death while away writes `quest.abandoned`. Any ending starts the quest rest.
- Expeditions, expedition history, completed expeditions, effects and the rests are saved. An expedition saved before version 43 finishes under the earlier rules: a 50% chance, one of each item on success, and the whole inventory lost on failure. A version 43 save rebuilds each villager's completed expeditions from successful returns. A journey left in an older save still finishes or expires.

Positions were originally clamped at the edge with velocity unchanged. In a long-running world that pinned every moving character in a corner. A movement test now runs 20 characters for 30,000 ticks to check that none end up in a corner.

Future systems may include:

- Needs system.
- Utility evaluation system.
- Action execution system.
- Navigation system.
- Combat system.
- Economy system.
- Social and relationship systems.

Systems should have explicit responsibilities and predictable execution order.

### Domain stores alongside ECS

Not every concept needs to be represented as a frequently iterated ECS component.

Sparse or graph-shaped data such as family trees, memories, detailed relationship records and historical records may live in domain stores keyed by stable entity ID.

The live worker keeps these on `SimulationWorld`: `relationships`,
listener `beliefs`, the character `log` plus `logByParticipant` /
`logByPair` indexes, `memories`, `inventories`, resource `nodes` and
`returning`, `quests` and `questCooldowns`, `director`, and
`population`. They are part of
`PersistedWorld` on save; indexes are rebuilt on restore and are not stored
separately in the snapshot JSON.

Domain stores must keep clearly defined ownership and stay inside consistent
world snapshots wherever recovery depends on them.

### World map

Terrain is static data held on the simulation world (`world.map`) rather than as ECS entities. `packages/simulation/src/core/map.ts` defines it as a width, a height and a row-major `Uint8Array` of indices into `TERRAIN_TYPES` (`grass`, `dirt`, `water`, `rock`, `camp`, `shelter`, `burial`) from `packages/shared`.

New worlds get their terrain from `generateWorldMap(seed)`, which layers seeded value noise. Water is the lowest 12% of tiles, with dirt banks around it and a few dirt patches elsewhere. Rock is a later layer on grass, about 4% of the tiles, from its own salt, so water and dirt stay put. Camp is a still later layer on the remaining grass, about 1.5% of the tiles, from its own salt, so rock, water and dirt stay put. A 6×6 shelter building and a 4×4 burial ground are stamped after that, each from its own salt, on grass clear of camps. The same seed always produces the same map, so tests and new worlds are reproducible.

The map's width and height are the movement boundaries and the bounds for `character.create`. Characters can cross water. A thirsty character can drink only while standing on it. The next step comes from a route field in `packages/simulation/src/core/map.ts`, built once for the map and shared by every villager. Each passable tile stores the next step toward the nearest water, the nearest land and the nearest camp. Rock is left out of that walk, and a step that would enter it turns back. Grass, dirt, water and camp still cost the same. They do not start the walk when that field has no way through.

The same field is where a later difference in movement cost lands. It stays one field shared by everyone with the same body rules and the same kind of goal. A second villager does not build a second field. When those rules or the obstacles change, that field is rebuilt from the map. It is not saved.

These are the variations that field has to accept:

- **Cost and passability.** Grass, dirt, a road and a ford can cost different amounts. A tile can be blocked. The tiles that satisfy the errand and the tiles that can be walked are separate sets: once open water is impassable, a drink is reached from a shore tile, not from the middle of the pond.
- **Mobility classes.** People who can cross the same tiles at the same costs share a field. A cart, a boat or a body that cannot use a one-tile gap is a different class, with its own field. It is not a path per villager.
- **Shared goals and private targets.** "Any water", "any land" and "any camp" are one mask each. "My house" or "this person" is a route for that errand. A full-grid field is for a mask many people share.
- **Travel time is part of the decision.** Reachability and the walk cost are known before the action is committed. An unreachable pond, or one that is too far, is not a drink they start. The design already forbids walking forever toward a target that cannot be reached.
- **Other people stay off the field.** Someone standing in a doorway is local avoidance on top of the route. A claimed well or a chopped tree changes the goal mask or adds a cost when the claim changes, rather than rebuilding because a neighbour took one step.
- **Moving and disappearing targets.** A followed person, a threat or a depleted source invalidates the route. The route is held for the action's commitment and dropped when the target is gone or the field's generation changes. That is the stale-target case in the character design.
- **Knowledge is a filter on the mask.** The field is the world's truth. A character who has not seen a pond does not get that pond in the mask they are allowed to use. Exploring is how tiles enter the mask. It is not a second pathfinder.
- **The errand is what is saved.** On load the route is computed again from the action and its target. The field itself is derived.

The map is saved with the world and included in every full snapshot, but not in deltas, because it doesn't change. Loading LDtk maps can be added later as another way to produce the same `WorldMap`.

---

## 4. ECS library abstraction

**Status: Provisional — not implemented**

bitECS 0.4 is currently used directly inside the simulation package.

An internal abstraction may eventually be introduced for operations the project actually needs:

- Create and destroy runtime entities.
- Add, remove and access components.
- Query entities.
- Resolve stable IDs.
- Iterate entities for system processing.

Do not build a generic ECS framework.

The purpose of any abstraction should be to reduce unnecessary coupling to the library API and make replacement possible if profiling or implementation experience justifies it.

For now, direct bitECS usage is acceptable while the simulation foundation is being established.

---

## 5. Fixed-timestep clock

**Status: Implemented — foundational functionality**

The initial simulation target is one simulation tick every 100ms (10 ticks per second).

The current clock tracks:

- `tick`
- `elapsedSeconds`
- `fixedDeltaSeconds`

The default fixed timestep is 0.1 seconds.

The clock advances only when the simulation runner executes a tick.

The runner currently:

1. Checks whether the simulation is paused.
2. Runs the gameplay systems in the order documented in section 6.
3. Advances the simulation clock.

### Simulation loop

The simulation loop accumulates elapsed real time and executes fixed-size simulation ticks when sufficient time has accumulated.

The current implementation:

- Uses a 10ms polling interval by default.
- Uses a maximum of five catch-up ticks per loop iteration.
- Prevents unlimited catch-up work when the simulation falls behind.
- Can be started and stopped.
- Avoids starting duplicate loops.
- Records ticks run, whole ticks dropped by the catch-up limit, and the duration of the most recent 600 ticks (one minute). `getSimulationLoopTiming(loop)` returns these totals plus the mean and maximum tick time. The worker reports them in `SimulationStatus`.

The loop uses a fixed simulation delta regardless of how frequently the underlying timer executes.

### Time concepts

Keep these concepts distinct:

- **Wall-clock time:** Actual elapsed real-world time.
- **Simulation time:** Time experienced by the world.
- **Tick:** One discrete simulation update.
- **Stream time:** Time at which an event is shown to the audience.

### Future clock functionality

The current implementation supports a fixed timestep and pause/resume through the simulation runner.

The following remain planned:

- Configurable time scaling.
- Fast-forward and slow-motion simulation.
- Offline progression.
- Restart catch-up.
- Persistent simulation-time recovery.

Time scaling should preserve the fixed simulation timestep while changing how many simulation ticks are executed relative to real time.

Offline progression and catch-up behaviour must be settled before implementing substantial offline simulation.

---

## 6. System scheduling and ordering

**Status: Implemented — explicit tick sequence**

Commands are applied between ticks on the worker, not inside `tickSimulation`.

Each tick (`packages/simulation/src/core/runner.ts`), when not paused:

1. `renewPiles` — return depleted resource piles on schedule.
2. `updateLifecycle` — age living characters; death clears condition flags.
3. `updatePopulation` — newcomer arrivals when population settings are enabled.
4. `updateActions` — choose and sustain actions; write condition flags.
5. `updateNeeds` — hunger, thirst and fatigue rates using those flags.
6. `updateMovement` — apply velocity for characters still moving.
7. `updateQuests` — expeditions, small quests and quest cooldowns.
8. `expireEffects` — drop timed effects that have run out.
9. `updateDirector` — optional automated interventions when enabled.
10. `advanceClock` — increment tick and elapsed simulation seconds.

World boundary enforcement is part of the movement system. There is still
no general-purpose system registry; order is fixed in the runner.

Future systems (combat, richer economy passes, and similar) must be inserted
with the same deliberate dependency reasoning. Do not rely on incidental
module import order.

A system should not perform network I/O or block on database operations in the tick loop.

---

## 7. Determinism and randomness

**Status: Partially implemented**

The initial population generator uses seeded pseudo-random generation.

This allows the initial population to be reproduced from a known seed.

The worker currently accepts an optional seed through the `world.start` message and defaults to a fixed seed when one is not supplied.

The initial goal is reproducible entity generation and easier debugging.

Future requirements:

- Store the world seed.
- Maintain random generator state or a reproducible random-stream strategy.
- Make character and world generation reproducible from known inputs.
- Avoid hidden sources of nondeterminism in simulation decisions.
- Record externally submitted commands and their processing order if replay is later required.

The current implementation does not persist random generator state or guarantee deterministic replay of the entire simulation.

The initial goal is reproducible generation, not a guarantee of bit-for-bit deterministic replay across all future runtime versions.

---

## 8. Commands and state authority

**Status: Partially implemented — initial character commands**

External callers submit typed commands through the server's command gateway (see the communication architecture).

The worker will validate each request against current authoritative state and either reject it with a reason or apply it.

A request to move a character, for example, does not mean the character moved.

The simulation may reject it because the character is dead, busy, unable to reach the destination or not permitted to perform the action.

Only the worker changes authoritative state.

The worker receives already-validated commands as `world.command` messages and handles each one between ticks with `executeCommand(world, clock, command)` from `packages/simulation/src/commands`. It replies with a `world.command.result`.

The current gameplay checks are:

| Command | Rejected when | Event on success |
|---|---|---|
| `character.create` | The ID already exists (`character_exists`), the position is outside the 64 × 64 world (`out_of_bounds`), the issuer is a viewer who already owns a character (`viewer_has_character`), or that viewer id was not issued by the server (`invalid_issuer`) | `character.created` |
| `character.remove` | No character has the ID (`character_not_found`) | `character.removed` |
| `intervention.bless` | No such character (`character_not_found`) or it is dead (`character_dead`) | Hunger, thirst and fatigue go to 0. Logs `intervention.blessed` |
| `intervention.curse` | As for bless | The named need rises to its urgent line (0.8) if it is below it. Logs `intervention.cursed` |
| `intervention.bounty` | The tile is off the map (`out_of_bounds`), or holds no pile, is not waiting for one, and is not grass (`tile_unavailable`) | Adds material to the pile there, brings a depleted pile back early with that quantity, or starts a new pile on bare grass. Logs `intervention.bounty` |
| `intervention.gift` | As for bless | Adds the items to the character's inventory. Logs `intervention.gifted` |
| `director.configure` | Never rejected by gameplay checks | Patches live director settings (`enabled`, `rules`, thresholds). Logs `director.configured` |

Interventions live in `packages/simulation/src/interventions`. Each writes one log event whose payload names the command id and issuer; the applied result carries `intervention.applied` pointing at it. A curse does not choose an action. The ordinary interruption rule reacts to the raised need on the next tick. A bounty on bare grass makes a new pile site: when that pile runs out it waits to return on its tile like a generated one. The site is saved as that pile or that return entry, so it needs no separate marker. Other terrain is refused because generated piles only sit on grass. The bounty event has no participants.

A viewer create records that viewer's id on the character. An admin, streamer, or system create leaves it empty. The character is otherwise the same as any other.

Events are stamped with the current tick and elapsed simulation seconds. Commands are not yet queued or recorded for replay.

---

## 9. Updates and snapshots

**Status: Implemented — foundational functionality**

The worker publishes:

- Initial full world snapshots.
- Incremental world deltas.
- Lifecycle messages.
- Error messages.

### World snapshots

A snapshot contains:

- Simulation tick.
- Elapsed simulation seconds.
- The tile map (`WorldMapData`: width, height and terrain indices).
- Entity data.

The current entity snapshot includes:

- Stable entity identifier.
- Position.
- Colour.
- Sprite identifier.

Snapshots are generated from the current ECS state.

The server caches the latest full snapshot and sends it to newly connected browser clients.

### World deltas

The simulation periodically compares the current snapshot with the previous snapshot.

Only entities whose tracked data has changed are included in the resulting delta.

The current worker generates deltas every 200ms.

This avoids broadcasting the entire world on every simulation tick.

The delta includes newly created and changed entities, and lists the stable IDs of entities present in the previous snapshot but not the current one in `removed`. The worker sends a delta whenever either list is non-empty.

### Communication flow

```text
Simulation Worker
       |
       | World Snapshot / World Delta
       |
Application Server
       |
       | WebSocket
       |
Browser Client
       |
       | PixiJS Renderer
       |
World Visualization
```

The server distributes updates but does not reinterpret them as authority to modify world state.

`DomainEvent` receipts on `CommandResult` are thin command outcomes, not the durable character log. Authoritative world facts (social completions, interventions, death, quests, and similar) are `SimulationLogEvent` records, retained in the snapshot log and in SQLite. Browsers see position and state through deltas; chronicle and inspection read the log.

---

## 10. Failure handling

**Status: Partially implemented**

The current implementation includes basic worker error and lifecycle handling.

The server:

- Logs worker runtime errors.
- Logs non-zero worker exit codes.
- Clears its worker reference when the worker exits.
- Supports explicit worker termination.

The worker reports simulation errors through the `world.error` message where its message handler can catch them.

The following remain important future requirements:

- Worker startup failure must be reported clearly to the application.
- Worker runtime errors must be surfaced and logged with context.
- The server must stop accepting commands when the worker is unavailable.
- Do not silently restart a worker with an empty world.
- Recovery loads the latest valid snapshot before simulation resumes. The retained log is history and is not replayed into the world.
- Persistence errors must not be swallowed.
- Worker recovery must preserve the authoritative world state.

Startup restores the latest valid snapshot. If snapshots exist and none of them validate, startup refuses to create an empty world. After a worker crash, `SimulationSupervisor` reloads from that snapshot (see section 2).

---

## 11. Initial testing

**Status: Implemented — foundational coverage**

The simulation is designed to be tested independently of the browser and server.

Vitest is used for simulation tests.

Current test coverage includes foundational behaviour such as:

- Seeded population generation: same seed gives the same world, IDs are unique, positions and velocities are in range, and two runs from one seed stay identical over 500 ticks.
- Fixed clock progression and timestep validation.
- Pause and resume.
- Movement and world bounds, including bouncing off edges over a long run.
- Simulation loop execution, stopping, option validation, bounded catch-up after a stall, and tick timing and dropped-tick counts.
- Snapshot and delta generation, including created and removed entities.
- Stable-ID mapping and entity removal, including reused bitECS handles.
- Persisted-world capture and restoration, including identical continuation after restore, stored terrain, and upgrading version 1 saves.
- Tile map generation, lookup and validation.
- Command execution and character inspection, including the character profile.
- Character profile generation, validation, persistence and the rule that dead characters do not move.
- On the server: the snapshot cache, the SQLite world store's recovery rules, the command gateway, and the inspection API.
- End to end: the real server running with no browser, across a WebSocket connect and disconnect, through to a clean shutdown save.

Future testing should include:

- Regression coverage as new systems join the tick sequence.
- Domain store consistency across capture, restore, and log-index rebuild.

### Performance test

`packages/simulation/src/performance.test.ts` runs 1,000 entities for 1,000 ticks, building a snapshot and delta every second tick as the worker does. It also checks positions stay in bounds and IDs stay unique.

| Measurement (1,000 entities) | Budget | Early baseline (Milestone 01) | Measured after Milestone 07 |
|---|---:|---:|---:|
| Average tick, including amortised snapshot and delta | 10 ms | about 0.2 ms | about 4–5 ms |
| Pure `tickSimulation` (no presentation) | (guardrail) | — | about 4.8 ms, of which `updateActions` is ~80% |
| Persisted-world capture, JSON round trip and restore | 100 ms | about 2.5 ms | about 15–25 ms |

The **10 ms tick budget** is the real guardrail: 10% of the 100 ms fixed timestep, so catch-up and future systems still fit at 10 Hz. The early 0.2 ms and 2.5 ms figures were measured costs on a bounce-only world and a small save, not separate product SLAs. Persist is off the tick path (periodic / shutdown) and remains fine under the 100 ms budget.

Measure again as systems are added. Milestone 10 landed the first concrete tick-path wins (section 14); further capacity levers follow the standing goals there if profiling requires them.

---

---

## 12. Current implementation status

| Capability | Status |
|---|---|
| ECS world initialization | Implemented |
| bitECS 0.4 integration | Implemented |
| Identity component | Implemented |
| Position component | Implemented |
| Velocity component | Implemented |
| Appearance component | Implemented |
| Character creation | Implemented |
| Seeded population generation | Implemented |
| Fixed simulation clock | Implemented |
| Simulation runner | Implemented |
| Fixed-timestep simulation loop | Implemented |
| Pause and resume | Implemented |
| Movement system | Implemented |
| World boundary constraints | Implemented |
| World snapshots | Implemented |
| Incremental world deltas | Implemented |
| Tile map | Implemented — seeded terrain, rock blocks movement, camps are workplaces |
| Worker communication | Implemented |
| ECS abstraction | Not implemented |
| General-purpose system scheduler | Not implemented |
| Domain stores | Implemented — Maps on `SimulationWorld`, in `PersistedWorld` |
| Time scaling | Not implemented |
| Gameplay command processing | Implemented — create/remove, interventions, `director.configure` |
| Domain event receipts | Implemented — on `CommandResult`; simulation log persisted separately |
| Worker supervision / auto-restart | Implemented — `SimulationSupervisor` on the server |
| Entity removal tracking | Implemented |
| Stable-ID-to-handle mapping | Implemented (in memory) |
| Persistent snapshots | Implemented (SQLite) |
| Snapshot restoration | Implemented |
| Deterministic replay | Not implemented |
| 1,000-entity performance test | Implemented — within budget |
| Tick timing and dropped-tick tracking | Implemented |
| Entity inspection | Implemented — read-only, via the server's inspection API |
| Character profile | Implemented — name, attributes, personality, needs, lifecycle |
| Lifecycle system | Implemented — age increases, and constitution's lifespan ends the life |
| Needs system | Implemented — fatigue, hunger and thirst each rise and recover |
| Action system | Implemented — idle, move, eat, rest, drink, work, greet, comfort, keep, confide and bluff, chosen from needs, curiosity, industriousness, sociability, empathy, loyalty, honesty and a stable personal bias |
| Relationships | Implemented — sparse records keyed by two stable IDs, with meetings, valence, and trust, written when a social action completes. Listeners keep beliefs from confide and a believed bluff. Directed bonds are Milestone 21; see `docs/roadmap/notes/social-architecture.md` |
| Character event log | Implemented — one record per fact, queried by participant; idle/move completions omitted |
| Memories | Implemented — the first greeting, comfort, keep, confide and bluff per pair each point at that log event; not copied per participant |
| Derived statistics | Implemented — fatigue rates from constitution |

---

## 13. Architectural principles

The following principles should guide future simulation development:

1. The simulation worker owns authoritative gameplay state.
2. Simulation logic must remain independent of rendering and external integrations.
3. Use ECS components for frequently accessed entity state.
4. Keep systems focused and predictable.
5. Preserve a fixed simulation timestep.
6. Use seeded randomness where reproducibility matters.
7. Treat external commands as requests requiring validation.
8. Publish snapshots and incremental deltas rather than entire world state every tick.
9. Keep network and database operations outside the simulation hot path.
10. Build complexity only when actual gameplay requirements justify it.
11. Keep the average authoritative tick comfortably under the 10 ms headroom budget at the target population before adding another worker.

The simulation should remain understandable, testable and observable as its complexity grows.

---

## 14. Performance and scaling goals

**Status: Standing goals — first tick-path pass complete (Milestone 10)**

These are architectural intent, not a commitment to implement every lever immediately.

1. **One hot path.** The tick loop is the only place continuous simulation cost may accumulate. Commands, saves, chat, and HTTP stay between ticks or off-worker.
2. **Commitment before scoring.** While a character holds a committed action that is not ending or interruptible this tick, skip rebuilding full utility, availability, and route context (`COMMITTED_ACTIONS` fast path, Milestone 10).
3. **Cache stamps are O(1).** Route and occupancy caches must invalidate with a generation counter or equivalent, not by rebuilding a sorted key string on every lookup.
4. **Static presentation data is not recopied every tick.** The tile map is static until terrain changes; each map shares one frozen tile copy in snapshots (Milestone 10).
5. **Scale fidelity before workers.** Prefer commitment-aware AI, LOD / background tick rates, spatial partitioning, and caps on deep social/economy work before splitting the authoritative process. Multiple workers wait until profiling shows one worker cannot hold the 10 ms guardrail at the desired population.
6. **Re-measure, do not inherit baselines.** Milestone 01 numbers described a bounce-only world. Re-run the 1,000-entity test (and larger samples) after material systems land.

**Measured in Milestone 10 (done).** 1,000 characters on the generated seed-12345 map, director on, 3,000 ticks (5 simulated minutes), a snapshot and delta every second tick, each system timed on its own and with a V8 CPU profile.

| | Mean tick | `updateActions` | Movement | Snapshot and delta |
|---|---|---|---|---|
| Before | 6.1–6.4 ms | 5.9 ms (93%) | 0.21 ms | 0.16 ms |
| After | 3.1–3.3 ms | 2.8–3.1 ms (88%) | 0.21 ms | 0.11 ms |

Before, a quarter of the profile was rebuilding the pile-route key (`nodeStamp`, 12%) and looking up who a character knows (`knownNeighborId` and `knownRecipientId`, 20%), and another 9% was rehashing each character's fixed bias. Three changes landed:

- **Commitment.** A character holding a meal, drink, rest, labour or a social action other than `buy` is checked against a small state (needs, held items, the tile underfoot, the target). Only when that action ends is the full state built: neighbours, routes, scores. Move, idle and buy read the neighbourhood every tick and always take the full path. The list is `COMMITTED_ACTIONS` in `systems/actions.ts`.
- **Pile routes.** `world.nodes` is a `ResourceNodes` map whose `generation` changes when a tile gains or loses a pile. The route field is rebuilt only then.
- **Static map.** Each map's tile array is copied once and frozen, and every snapshot shares that copy.

The bias is now hashed once per character. A seeded 300- and 1,000-character world produces the same entities, piles and log after 5 simulated minutes as before these changes. The remaining time is spread across many small functions. Single ticks of 20–150 ms appeared in both versions at different ticks on repeat runs, under a load average near 5, while garbage collection pauses stayed near 1 ms. They are scheduling, not simulation work. No capacity lever is needed at 1,000 characters.