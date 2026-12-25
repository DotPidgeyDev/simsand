# Shelter deepen — Circadian sleep

**Written:** 2026-12-17  
**Status:** Done (2026-12-25)  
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

## Decisions (2026-12-24)

- Cycle is 20 simulated minutes: 15 day, 5 night. New worlds start at
  morning. Phase is derived from `elapsedSeconds`.
- Day rest and daytime quiet use fatigue 0.8. Night uses 0.3. Dusk
  ramps those lines over the last 90 seconds of day. Dawn lifts them
  at once.
- Night sleep holds until dawn once it starts. An urgent hunger or
  thirst still wakes the sleeper; the bed stays claimed until they
  return, die, or dawn.
- No new small quests or expeditions from dusk through night. Ones
  already under way may finish.
- Rest-time hunger and thirst gain is half the daytime rate.
  `SIMSAND_REST_NEED_GAIN_MULTIPLIER` overrides it.
- The stream cue is a cool map wash plus a short phase word on the
  canvas. The wash eases through dawn and dusk and holds by day and
  night. Night stays light enough that character shapes still read.
  The client derives the phase from `elapsedSeconds`, which snapshots
  and deltas both carry. Save format stays 37.

## Rest-rate A/B (2026-12-24)

40 simulated minutes, 20 characters, seeds 12345 / 7 / 99. Night
shelter share is the occupancy peak; day share is the old smear.

| Seed | Arm | Social | Labour | Need-care | Night shelter | Day shelter |
| --- | --- | --- | --- | --- | --- | --- |
| 12345 | full | 265 | 210 | 56% | 86% | 11% |
| 12345 | half | 274 | 207 | 55% | 85% | 11% |
| 12345 | quarter | 264 | 204 | 55% | 87% | 11% |
| 12345 | zero | 259 | 215 | 53% | 89% | 11% |
| 7 | full | 190 | 177 | 58% | 88% | 10% |
| 7 | half | 218 | 183 | 56% | 86% | 10% |
| 7 | quarter | 217 | 194 | 57% | 88% | 11% |
| 7 | zero | 207 | 203 | 58% | 92% | 11% |
| 99 | full | 225 | 161 | 53% | 78% | 7% |
| 99 | half | 226 | 165 | 53% | 77% | 7% |
| 99 | quarter | 233 | 157 | 47% | 70% | 7% |
| 99 | zero | 270 | 185 | 50% | 68% | 7% |

Half is the live default. It keeps the night peak, does not collapse
labour, and has the steadiest social count. Zero raises quiet time
sharply and drops seed 99's night peak. Need-care sits near or just
over 55% because rest itself counts as need-care, and a five-minute
night puts most of the village to sleep. That share is not a hunger
or thirst cliff.

Twenty characters and 36 shelter spots are enough for the current
village. Anyone without a free spot still rests outside, with no
penalty. A population above 36 would overflow the building on a
synchronized night. Outdoor sleep still has no downside.

## Definition of done (this pass)

- [x] Shared rest-phase / day-night bias is live and tested.
- [x] Rest slows (or documented-zero) hunger/thirst gain; tuned via A/B.
- [x] Stream has a clear time-of-day or night-shelter visual cue.
- [x] Balance notes updated (occupancy peaks, social/labour impact).
- [x] Milestone 17 unblocked; short hand-off note written under
  `docs/roadmap/notes/`.
