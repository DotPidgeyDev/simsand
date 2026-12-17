# Milestone 15 notes — Shelter

**Written:** 2026-12-14, during Milestone 11  
**Updated:** 2026-12-17, Milestone 14 closed — now active  
**Use when:** adding shared sleep areas and later sleep-quality rules

Also read `docs/roadmap/notes/15-from-14.md` for carry-forward from rites.

## Intent

A place characters go to sleep. Gathering there should force more
regular proximity and social opportunity. Start with a demarked area and
free spots; deepen outdoor penalties, sleep quality, and arrangement
preferences later.

## Today

- `rest` is a utility action scored from fatigue. It starts on **land**
  (not in water), continues until fatigue recovers to 0, and does not
  seek a special tile.
- Camps are labour/craft sites and journey goals, not bedrooms.
- Shared route fields already seek water, land, camps, and piles;
  person targets use `routeToTile`. Shelter can reuse that pattern
  (site list + free tile claim).

## First pass — demarked area

1. Mark shelter tiles or a shelter site list on the generated map
   (simplest: a block of tiles next to camp, or a new terrain/site flag).
2. When rest should start (or when fatigue is high enough that rest will
   win), the character **walks to a free shelter spot**, then rests.
3. Occupied spots are not free until the sleeper wakes or leaves.
4. Fallback when full: TBD (queue at edge, rest outside with no penalty
   yet, or expand capacity with population).
5. Snapshot/client: show the area and preferably who is sleeping where.

## Later addendums

| Addendum | Idea |
| --- | --- |
| Sleeping outside | Worse recovery, discomfort, or easy interruption |
| Sleep quality | Affects derived rates or short-term stats after waking |
| Arrangement preferences | Prefer spots near friends / away from strangers; personality |

## Design tensions to resolve when implementing

- **Rest vs labour camps.** Keep camp = work and shelter = sleep unless
  one tile type intentionally serves both.
- **Interaction goal.** Shelter only helps social density if characters
  arrive overlapping in time; may need a shared fatigue rhythm or a
  mild “evening” bias later — not required for the first demarked area.
- **Needs balancing (Feedback).** Shelter travel time increases the cost
  of rest; re-check quiet-time and labour/social rates after it lands.
- **Persistence.** Shelter occupancy almost certainly needs a save bump.

## Not Feedback

This is a new place and behaviour, not a small loop tweak. Keep it out
of Milestone 12.
