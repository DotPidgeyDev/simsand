# Milestone 10 notes, for the second cycle

**Written:** 2026-12-07, closing the first Milestone 10 cycle  
**Updated:** 2026-12-08, after director controls  
**Use when:** continuing presentation, moderation, platform and
deployment work in Milestone 10

`10-from-09.md` still holds for everything this cycle did not touch.

## What is already in place

- **Tick.** About 3.2 ms at 1,000 characters, down from about 6.2 ms.
  A held action other than move, idle and buy is checked against
  `committedState` in `systems/actions.ts`. A new action joins
  `COMMITTED_ACTIONS` only if that state covers everything its urgency,
  holds and sustain read. The rest of the time is spread across many
  small functions. The largest are `knownNeighborId` and
  `knownRecipientId`, about 12% together; both make one string key per
  neighbour.
- **Piles.** `world.nodes` is a `ResourceNodes` map. Assigning a plain
  `Map` is a type error, because the route cache reads `generation`.
- **Snapshots.** The map on a snapshot is a frozen copy that every
  snapshot of the world shares. Do not mutate it. A future terrain
  change has to replace the map, or drop the cache in
  `systems/snapshot.ts` and the route fields in `core/map.ts` together.
- **Operations.** `/health` and `/metrics` are on the inspection port,
  bound to 127.0.0.1. Backups go to local disk. The supervisor restarts
  the worker thread, not the process.
- **Repopulation.** `population/population.ts`, on by default in the
  server and off in a bare runner. Newcomers are `character.arrived`
  lifecycle facts.
- **World-wide log.** `GET /events` pages retained plus live events
  newest first (`before`, `limit`, `type`, `participant`). `GET /admin`
  is the localhost browser. `logSequence` lives in `@simsand/shared`.
  Per-character history is unchanged.
- **Stream view.** Default client hides `#streamer` unless `?streamer`
  is set. Entity snapshots carry `destination` for an active journey.
  A gold rim marks 12+ items held. Arrivals are notable, not
  significant.

## What the rest of this cycle will find in the way

1. **The dead accumulate.** Nothing removes a body. At a floor of 20 and
   an average life of about 33 hours, a world gains roughly 15 bodies a
   day, about 5,000 a year. Each one stays in every snapshot and delta
   and in each tick's queries. The dead path in `updateActions` also
   rewrites every cooldown each tick. Removing or decaying bodies has to
   decide what happens to what they hold, which `taking from a body`
   (deferred to the milestones Milestone 11 plans) also needs. Measure
   before then. At 1,000 characters it is not yet a cost.
2. **Deployment.** Exposing `/health` and `/metrics` to a scraper or
   load balancer means binding the inspection port elsewhere or adding a
   proxy, and the inspection API has no authentication. A process
   manager (systemd or similar) has to restart the server process
   itself. Backups should be copied off the machine. `/admin` is the
   same unauthenticated localhost surface.
3. **Population floor.** Arrival interval and floor are still startup
   settings only. Live director controls are in; the floor can follow
   the same `*.configure` pattern later if needed.
4. **Streamer panel.** Open with `?streamer`. Waiting pile sites are on
   the snapshot as `returning`, drawn as hollow marks. Cooldown
   remaining is on `GET /streamer/cooldowns` and on the buttons. Live
   director settings are on `GET /streamer/director` and
   `director.configure`. Still missing production command auth beyond
   the Vite proxy.

## Persistence, inspection and test constraints

- Saves are format 28. Anything this cycle saves bumps past 28 with an
  upgrade from 28. `ARRIVAL_REASONS` is append-only, like the other
  catalogs. Milestone 10's regression pins only `SIMULATION_LOG_TYPES`
  from index 17.
- `SimulationStatus` now carries `living`. The fixture worker in
  `apps/server/src/test-fixtures/crashing-worker.ts` answers status, so
  update it when that type grows.
- `SimulationWorker` takes a `workerUrl`, which lets a test use a
  fixture worker. Use that rather than adding fault injection to the
  real worker. Log inspection uses `world.inspect.log.request`.
- The headless end-to-end test now runs with a 1.5-second backup
  interval and spawns two servers. Its `waitForOutput` takes a starting
  offset, so a line printed earlier is not matched again.
- `mergeLogPage` assumes each side returns its own newest `limit`
  matches for the same query; do not page one side with a different
  filter than the other.
