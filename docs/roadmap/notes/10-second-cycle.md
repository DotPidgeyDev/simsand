# Milestone 10 notes, for the second cycle

**Written:** 2026-12-07, closing the first Milestone 10 cycle  
**Updated:** 2026-12-08, closing Milestone 10  
**Status:** Closed — continue from `docs/roadmap/notes/11-from-10.md`

`10-from-09.md` still holds for everything this cycle did not touch.

## What this cycle finished

- **Tick.** About 3.2 ms at 1,000 characters, down from about 6.2 ms.
  A held action other than move, idle and buy is checked against
  `committedState` in `systems/actions.ts`.
- **Piles.** `world.nodes` is a `ResourceNodes` map. Assigning a plain
  `Map` is a type error, because the route cache reads `generation`.
- **Snapshots.** The map on a snapshot is a frozen copy that every
  snapshot of the world shares. Do not mutate it.
- **Operations.** `/health` and `/metrics` are on the inspection port,
  bound to 127.0.0.1. Backups go to local disk. The supervisor restarts
  the worker thread, not the process.
- **Repopulation.** `population/population.ts`, on by default in the
  server and off in a bare runner. Newcomers are `character.arrived`
  lifecycle facts.
- **World-wide log.** `GET /events` pages retained plus live events
  newest first. `GET /admin` is the localhost browser.
- **Stream view.** Default client hides `#streamer` unless `?streamer`
  is set. Entity snapshots carry `destination` for an active journey.
  A gold rim marks 12+ items held. Arrivals are notable, not
  significant. Waiting piles are `returning` hollow marks.
- **Streamer panel.** Cooldowns, bounty marks, and live director
  controls. Production builds can set `VITE_SIMSAND_COMMAND_URL` and
  pass `?token=` once; the server uses `SIMSAND_STREAMER_TOKEN`,
  optional `SIMSAND_COMMAND_HOST`, and `SIMSAND_COMMAND_CORS_ORIGIN`.

## Deferred after Milestone 11

1. **The dead accumulate.** Measure before removing or decaying bodies;
   taking from a body is also still deferred.
2. **Deeper moderation, YouTube/Kick, broader deployment docs.** Listed
   in `11-from-10.md`.
3. **Population floor live controls.** Startup settings only; can follow
   the `*.configure` pattern later if needed.

## Persistence, inspection and test constraints

- Saves are format 28. `ARRIVAL_REASONS` is append-only.
  Milestone 10's regression pins only `SIMULATION_LOG_TYPES` from
  index 17.
- `SimulationStatus` carries `living`. The fixture worker in
  `apps/server/src/test-fixtures/crashing-worker.ts` answers status.
- `SimulationWorker` takes a `workerUrl` for fixture workers.
- The headless end-to-end test runs with a short backup interval and
  spawns two servers.
- `mergeLogPage` assumes each side returns its own newest `limit`
  matches for the same query.
