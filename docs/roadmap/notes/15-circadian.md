# Shelter deepen — Circadian sleep

**Written:** 2026-12-17  
**Status:** Active  
**Use when:** opening this pass after Quest tiers; also when touching
rest rates, day/night presentation, or synchronized shelter social

Also read `docs/roadmap/notes/15-shelter.md` (hubs vs vitals, linger A/B)
and `docs/roadmap/notes/12-from-11.md` (need-drain A/B).

## Hard schedule

| Gate | Rule |
| --- | --- |
| **Opens** | Opened 2026-12-23, the day Milestone 16 (Quest tiers) was marked **Complete**. Hand-off: `circadian-from-16.md`. |
| **Blocks** | Milestone 17 (Social depth) must **not** start until this pass’s
  definition of done is checked. No skipping ahead. |
| **Why here** | Shelter already concentrates bodies; Social depth needs a
  readable meetup rhythm. Quest tiers are closed. |

An away villager has already released their shelter spot. Honour that
when the night clock gathers sleepers. Explore tuning stays on Milestone 20.

## Intent

Turn today’s fatigue-smeared shelter occupancy (~⅓ of living time on the
pad all day) into **peaks**: a shared night bias so people rest together,
socialise in the dense window (and post-wake linger), then leave in a
morning exodus. Support long sleep by **slowing hunger/thirst gain while
resting** so mid-bout water/food trips do not shatter the chorus.

## In scope

### Behaviour

- **Day/night (or rest-phase) clock** that biases fatigue / rest seeking
  toward a shared sleep window without deleting fatigue-driven naps
  entirely (decide ratio in measurement).
- **Rest-time hunger/thirst gain multiplier** (reduced or zero while
  `Condition.resting`; prefer reduced first so morning need-care is not
  a cliff). Env/tuning knobs; A/B with the balance harness.
- Re-measure shelter occupancy share, quiet/urgent, labour, social
  completions (seeds 12345 / 7 / 99). Success: clearer night peak + dawn
  social, without need-care ≥ 55% or labour collapse.
- Capacity / outdoor fallback under synchronized sleep (20 chars vs 36
  spots is fine; note higher-pop risk).

### Visual / stream (expect client work)

- Readable **time-of-day cue** on the stream (sky/ground tint, simple
  clock, or shelter night state — pick one composition, not a dashboard).
- Shelter and sleepers should read as “everyone’s night” when synced;
  dawn exodus should be visible without new UI chrome spam.
- Snapshot/delta fields only as needed for the cue (prefer deriving from
  a single world time phase).

## Out of scope

- Private homes, housing trees, arrangement preferences (still wait on
  Social depth relationship state where valence matters).
- Outdoor sleep penalties as the main delivery (can ship a thin version
  if measurement demands it; not the headline).
- Retuning global hunger/thirst defaults for social (already rejected —
  hubs beat softer vitals).
- Belonging need (Milestone 17).

## Carry-in

- Post-wake linger (`SHELTER_LINGER_SECONDS`) — keep; dawn sync should
  amplify it.
- Fatigue-driven shelter routing and communal building — keep as spine.
- Quest Tier 2 absence vs shelter occupancy — honour release rules from
  `16-from-15.md` / quest notes when characters are away overnight.

## Definition of done (this pass)

- [ ] Shared rest-phase / day-night bias is live and tested.
- [ ] Rest slows (or documented-zero) hunger/thirst gain; tuned via A/B.
- [ ] Stream has a clear time-of-day or night-shelter visual cue.
- [ ] Balance notes updated (occupancy peaks, social/labour impact).
- [ ] Milestone 17 unblocked; short hand-off note written under
  `docs/roadmap/notes/`.
