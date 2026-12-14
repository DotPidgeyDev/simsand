# Milestone 14 notes — Corpse rites

**Written:** 2026-12-14, during Milestone 11  
**Use when:** adding burial, burning, hauling, and mood pressure from bodies

## Split with Feedback

| Piece | Where |
| --- | --- |
| Forced time decay — body disappears after N seconds | **Milestone 12 — Feedback** (`12-from-11.md`) |
| Bury / burn / move to burial area / mood incentive | **This milestone** |

Decay is the always-on backstop so long runs stay bounded. Rites are the
player-visible, character-driven path.

## Today

- Death writes `character.died`; the entity stays `dead` on the map.
- Inventory stays on the body through death and save (Milestone 09).
- Living cannot buy from or give to the body.
- Taking from a body and a route to a stack are still deferred.
- Nothing auto-removes corpses yet (until Feedback lands decay).

## Target rites

1. **Bury** and **burn** — deliberate actions that remove (or replace)
   the corpse entity and write one log fact each. Chronicle should score
   them (notable or significant).
2. **Haul to a burial area** — needs a place (camp-adjacent plot, marked
   tiles, or a new map feature) and a move-corpse / haul behaviour.
   Likely shares machinery with a future route-to-stack.
3. **Mood pressure** — a corpse worsens nearby characters' comfort or a
   small dedicated discomfort so idle/social/labour preferences shift
   toward clearing it. Keep the model explicit; do not silently reuse
   fatigue. A full belonging need may still be a separate later piece.

## Ordering constraints

- Implement or stub Feedback decay first so body lifetime is defined.
- Inventory on decay vs on rite must be one coherent rule (vanish, drop
  pile, or lootable remains).
- Viewer join-queue / ownership must define what body removal means for
  a dead viewer character.

## Not in Feedback

Do not implement bury/burn/mood inside Milestone 12. Only the timer and
removal fact belong there.
