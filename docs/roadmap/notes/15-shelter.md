# Milestone 15 notes — Shelter

**Written:** 2026-12-14, during Milestone 11  
**Updated:** 2026-12-17, first pass landed  
**Use when:** adding outdoor penalties, sleep quality, or sleeping-arrangement preferences

Also read `docs/roadmap/notes/15-from-14.md` for carry-forward from rites.

## Intent

A place characters go to sleep. Gathering there should force more
regular proximity and social opportunity. Start with a demarked area and
free spots; deepen outdoor penalties, sleep quality, and arrangement
preferences later.

## Shipped — first pass

- Camp-adjacent **grass** tiles are demarked as shelter sites
  (`generateShelterSites` / `placeGeneratedShelters`). Camps stay labour;
  sleep never claims a camp tile.
- When fatigue passes the resume line, characters **walk to a free shelter
  spot** (`nearestFreeShelterTile`), then `rest` and **claim** the tile.
- Occupancy releases on wake, death, or character removal.
- **Full-shelter fallback:** if every free spot is unreachable or taken,
  rest on any land with **no outdoor penalty** yet.
- Stream snapshot includes `shelters`; client draws hollow pads
  (`replaceShelters`). Resting circle already marks sleepers.
- Save format **34**: `shelterOccupancy` persisted; sites regenerate from
  the map on restore. Gatherings stay separate.

## Later addendums (deferred)

| Addendum | Status | Notes |
| --- | --- | --- |
| Sleeping outside | Deferred | First pass allows outdoor rest with no recovery hit. Add worse recovery / discomfort / interruption once density is measured. |
| Sleep quality | Deferred | Needs a measured post-wake effect (rates or short-term stats). Shelter vs outside and crowding are likely inputs. |
| Arrangement preferences | Deferred | Prefer spots near friends / away from strangers; personality. Wait for Social depth (17) relationship state if valence should drive it. |

## Design notes after landing

- **Rest vs labour camps.** Kept separate: shelter = grass beside camp.
- **Interaction goal.** Overlap still depends on fatigue rhythm; no evening
  bias yet. Re-check after Feedback quiet-time if travel cost starves rest.
- **Needs balancing (Feedback).** Shelter travel increases rest cost; worth
  a quiet-time / labour / social re-check once this runs on the live seed.
- **Persistence.** Occupancy is authoritative; site list is regenerable.

## Not Feedback

This was a new place and behaviour, not a small loop tweak.
