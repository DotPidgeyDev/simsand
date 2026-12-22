# Milestone 15 notes — Shelter

**Written:** 2026-12-14, during Milestone 11  
**Updated:** 2026-12-23, circadian opened after Milestone 16  
**Use when:** adding outdoor penalties, sleep quality, or sleeping-arrangement preferences;
also when deciding whether need-rate tweaks will move social metrics

Also read `docs/roadmap/notes/15-from-14.md` for carry-forward from rites.
**Circadian / day-night / rest-time need rates:** `docs/roadmap/notes/15-circadian.md`
(open hard gate after Milestone 16; blocks 17).

## Intent

A place characters go to sleep. Gathering there should force more
regular proximity and social opportunity. Start with a demarked area and
free spots; deepen outdoor penalties, sleep quality, and arrangement
preferences later.

## Shipped — first pass

- One **communal shelter building**: `shelter` terrain (6×6), stamped
  clear of camps and scored toward nearby camp + water when a grass
  footprint exists (`stampShelters`). Awkward grass-only pockets can still
  force a worse site; that is intended. Camps stay labour-only.
- When fatigue passes the resume line, characters **walk to a free shelter
  spot** (`nearestFreeShelterTile`), then `rest` and **claim** the tile.
- Occupancy releases on wake, death, or character removal.
- **Post-wake linger:** after a completed shelter rest, stay put
  `SHELTER_LINGER_SECONDS` (20) so overlapping wake windows can socialise
  before labour/move pulls them out. Cleared if they leave the building.
- **Full-shelter fallback:** if every free spot is unreachable or taken,
  rest on any land with **no outdoor penalty** yet.
- Stream snapshot includes `shelters`; client draws hollow pads
  (`replaceShelters`). Resting circle already marks sleepers.
- Save format **35**: `shelter` terrain on the map; `shelterOccupancy`
  persisted. Gatherings stay separate. Linger is runtime-only.

## Social A/B (10 min × 20 chars × seeds 12345 / 7 / 99)

| Arm | Social completions |
| --- | --- |
| No shelter | 58 / 26 / 41 |
| Shelter, no linger | 74 / 45 / 68 |
| Shelter + linger | 95 / 70 / 72 |

Shelter alone lifts social; linger adds another clear bump (especially
seeds 12345 and 7). Quiet share dips slightly with shelter travel; urgent
rises when rest waits on the walk.

### Hub concentration vs vital drain (2026-12-17)

Need-gain A/B (`needs-extend-ab.test.ts`, notes in `12-from-11.md`) showed
that **lowering hunger/thirst/fatigue gains does not reliably raise
social** — spare time becomes wander/labour, not greetings. Raising gains
hurts labour and crowds need-care without a social win.

Need care still matters for meetings indirectly: water, shelter and camp
are shared destinations; social fires in the quiet beat *after* recovery
while people remain adjacent (linger is the explicit post-rest hold).
Social actions require `comfortable()`, so the needy actor does not greet
mid-drink/rest.

**Recommendation.** Keep drain defaults. Treat shelter (and similar hubs)
as the social lever; extend concentration/hold, not softer vitals.
Cross-ref Milestone 17 assessment in `17-social.md`.

## Later addendums

| Addendum | Status | Notes |
| --- | --- | --- |
| **Circadian sleep** (day/night bias, rest slows hunger/thirst, stream cue) | **Active** | Opened 2026-12-23, the day Milestone 16 closed; **blocks Milestone 17**. Full brief in `15-circadian.md`. Hand-off: `circadian-from-16.md`. |
| Sleeping outside | Deferred | First pass allows outdoor rest with no recovery hit. Thin version may ship under circadian if sync needs it. |
| Arrangement preferences | Deferred | Prefer spots near friends / away from strangers; personality. Wait for Social depth (17) relationship state if valence should drive it. |

## Design notes after landing

- **Rest vs labour camps.** Kept separate: shelter is its own covered
  building terrain, at least one tile clear of every camp. Placement
  prefers short walks to camp and water (village sense); grass/rock
  constraints may still isolate it.
- **Interaction goal.** Overlap still depends on fatigue rhythm; linger
  covers the post-wake beat. Evening / day-night sync is the **Active**
  circadian pass in `15-circadian.md` (blocks 17). Measured: hubs beat
  need-rate easing for social completions.
- **Needs balancing (Feedback).** Shelter travel raises urgent share; linger
  trades some labour completions for social. Drain defaults left alone
  after the 2026-12-17 A/B — see hub vs vitals above.
- **Persistence.** Occupancy is authoritative; site list is regenerable.

## Not Feedback

This was a new place and behaviour, not a small loop tweak.
