# Milestone 19 notes — Quest depth

**Written:** 2026-12-23, during Milestone 16  
**Use when:** elaborating expeditions after Economy depth

## Why this waits

Milestone 16 saves a tale on each expedition return and picks it apart from
success or failure. The haul is still flat: one of each item, or nothing.
Milestone 18 owns logistics, so a tale that pays in goods should wait until
those goods can move.

## Carry-forward from Quest tiers

- Thirty tales live in `EXPEDITION_TALES`. The id is on `quest.completed`.
- Success still grants one of each item, +1 renown, and a timed blessing.
  Failure still clears inventory, drops renown, and applies burden and shun.
- Auto-start is ambition, quiet needs, one slot, a rest, and the away cap.
- Explore walks still stop when a need rises above 0.3. That interrupt is
  Milestone 16's to fix or leave; it is not this milestone.

## Do when this opens

- Let the tale choose the reward and a difficulty.
- Choose the expedition with more than the Milestone 16 gates.
- Keep the chronicle line, the saved tale, and the payout in agreement.

## From Milestone 18 close-out

Economy depth closed on 2026-12-28. See `19-from-18.md` for the current
economy contract and its effect on quest rewards.

## Implemented (2026-12-28)

- Named expeditions in `packages/shared/src/expeditions/catalog.ts` are
  chosen at departure. Each entry holds its difficulty, preferences, rewards,
  success and failure tales, and optional arrival messages. Add new
  expeditions to that file only. Simulation logic is in
  `packages/simulation/src/quests/expeditions/`.
- Personality leads early choices. By 4 renown, renown and history lead,
  then missing inventory rewards, then profession and skill, then personality.
- Difficulty changes success chance, rewards and renown, duration, and
  failure loss, in that order of importance.
- `quest.assign` and the streamer panel can send a manual expedition with
  customized parameters.
- Save format 43 adds `expeditionHistory`. Expeditions under way in older
  saves finish under the old rules.
- Tests: `packages/simulation/src/quests/expeditions.test.ts`.

## Closed (2026-12-29)

- A success at the old mine unlocks the collapsed shaft for that villager
  only. Their next departure takes the shaft. A failure leaves it required.
  `quest.assign` may still send a locked follow-on.
- Save format 44 stores completed expeditions. Close-out locks are the
  Milestone 19 group in `packages/simulation/src/regression.test.ts`.
- Hand-off to Emergence trials: `docs/roadmap/notes/20-from-19.md`.
- Faction contracts, LLM-authored text, and small-quest chains stay deferred.
