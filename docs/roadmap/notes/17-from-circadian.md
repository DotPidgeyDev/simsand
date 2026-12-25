# Milestone 17 notes — from Circadian sleep

**Written:** 2026-12-25, closing Circadian sleep  
**Use when:** opening Social depth after the circadian gate

## Carry-forward from circadian

- The village runs a 20-minute cycle: 15 minutes day, 5 minutes night.
  New worlds start at morning. Phase comes from `elapsedSeconds`, which
  was already saved. Format stays **37**. Snapshots and deltas both
  carry that clock so the stream can follow it.
- Day rest and daytime quiet wait until fatigue 0.8. Night uses 0.3.
  Dusk spends the last 90 seconds of day lowering those lines. Dawn
  lifts them at once. The first 90 seconds are a visual dawn only.
- Night sleep holds until dawn. Urgent hunger or thirst still wakes the
  sleeper, and the bed stays claimed until they return, die, or dawn.
  An away villager has already released the spot.
- Resting hunger and thirst gain is half the daytime rate.
  `SIMSAND_REST_NEED_GAIN_MULTIPLIER` overrides it. Daytime gains stay.
- No new small quest or expedition starts from dusk through night. One
  already under way may finish. `quest.assign` rejects with `night`.
- Night shelter share landed around 77–86% in the rest-rate soak, against
  about 7–11% by day. Labour held. Need-care sits near 55% because rest
  itself counts as need-care during the shared night, not because hunger
  or thirst cliffs. Social depth should measure against that night peak
  and the dawn linger, not the old all-day pad smear.
- The stream shows a cool wash and a phase word: Dawn, Day, Dusk, Night.
  Path lines stay an operator toggle. Do not hang social presentation on
  them.
- Outdoor sleep still has no penalty. Arrangement preferences still wait
  on relationship state.
- bitECS component arrays are shared across worlds, and entity ids reuse.
  A determinism check must run worlds one after another.

## Open this pass

- Phase 1 is assessed and agreed in `17-social.md`. Night is a sleep
  peak; talk still happens by day. Dawn linger holds people beside each
  other.
- Phase 2 grows relationship state and writes every social completion
  into it, including give, buy, bring, and a keep that lasted.
- Renown is saved and shown. The small social-score pull waits until
  pairs carry meaning.
- Relationship-aware speech tint stays here, once pairs carry meaning.
