# Circadian sleep notes — from Quest tiers

**Written:** 2026-12-23, closing Milestone 16  
**Use when:** opening Circadian sleep after quests ship

## Carry-forward from quests

- Small quests are live: `greet`, `explore`, and `visit`. Each finishes on
  the real action, pays one renown and one item, and shares the single
  quest slot. Auto-start needs quiet needs. `quest.assign` can send one.
- New departures are expeditions. A villager on one is hidden, does not
  move, and has needs frozen. They release any shelter spot when they
  leave. They still count as living, so the population floor does not
  replace them. Honour that absence: a night clock must not treat an away
  villager as a sleeper, and must not leave their bed occupied.
- A return writes `quest.completed` with an outcome and a tale. Success
  blesses; failure burdens and shuns, for 300 seconds. Those effects are
  saved. Blessed and burdened move the urgent-need line. A rest-rate
  change should leave that line alone unless the trial says otherwise.
- The journey kind remains only so an older save can finish one.
- Save format is **37**: `renown`, `usedSites`, and `effects`. A version
  36 save gains an empty effects list.
- Path lines are an operator debug toggle, off on the stream. A night
  cue should not depend on them.
- Explore walks still stop when a need rises above 0.3, so some explores
  expire. That choice is parked for Milestone 20. Do not retune global
  hunger or thirst defaults here to fix it. Rest-time hunger and thirst
  are the circadian change; the daytime gains stay.
- Renown is saved and shown. Nothing in behaviour reads it until
  Milestone 17.

## Open this pass

- Mark nothing in Social depth. Milestone 17 stays blocked until this
  pass is Done.
- Start from `15-circadian.md`. Shelter occupancy, post-wake linger, and
  the communal building stay the spine.
