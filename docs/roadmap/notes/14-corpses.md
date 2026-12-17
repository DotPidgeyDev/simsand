# Milestone 14 notes — Corpse rites

**Written:** 2026-12-14, during Milestone 11  
**Updated:** 2026-12-17, closed  
**Use when:** corpse disposal and thin group gatherings

**Complete.** Burn-only rites, thin pyre gatherings, discomfort, dramatic
`character.burned` (camera + mournful bubble), format 33, streamer demos.

## Split

| Piece | Where |
| --- | --- |
| Forced time decay | **Milestone 12 — Feedback** (landed) |
| Burn in place + mood + thin pyre gathering | **This milestone** |
| Haul / burial sites / loot | **Milestone 18** |

## Landed

1. **`burn` only** — adjacent corpse, quiet needs, empathy scores the rite.
2. Starting burn opens a **`pyre` gathering** (`world.gatherings`). Quiet
   villagers soft-seek the focus; urgent eat/drink/rest and journeys win.
   Solo host is enough if everyone else is busy.
3. Completing burn writes **`character.burned`** (dramatic camera) with
   `attendees` (adjacent living, always includes host), bumps `meetings`
   for each attendee pair, removes the body (stacks vanish like decay),
   closes the gathering.
4. Decay closes any pyre for that body with no burn fact.
5. Adjacent corpses apply `CORPSE_DISCOMFORT` (0.5) via ambient comfort.
6. Save format **33** — `gatherings`; burn cooldown (no `bury`).

## Deferred

- Haul / burial sites → Milestone 18.
- Deeper GroupEvent (invite rules, valence, festivals) → Milestone 17
  (`17-social.md` carry-in).

## Expression

- `character.burned` is in `EXPRESSION_LOG_TYPES` with age-pair mournful
  lines (host speaks). Presentation only — same catalog path as M13.
