# Milestone 18 notes — Economy depth

**Written:** 2026-12-14, during Milestone 11 deep dive  
**Use when:** assessing and extending the goods/material/food loop

## Intent

Same shape as Milestone 17 for social: the current economy is a **real
but shallow** vertical slice. Assess visibility, land M09 logistics
leftovers, then enrich jobs and trade. Do not rewrite inventories or
drop the invariant checker.

## Working assessment (from Milestone 11 review)

### Strong spine (keep)

- Closed chain: piles → material → craft food → dine (free `eat` still
  exists).
- Professions order labour; practice → skilled 2× on own job.
- Pile stock 3 / 90s return; director hooks into scarcity and hoards.
- Sparse inventories; create / move / spend discipline; `economyViolations`.
- Give / buy / bring actually move items (unlike confide/bluff).

### Shallow / weak

- Three-item catalog; one price; adjacent-only trade.
- Bring rare; free meal undercuts food drama.
- Dense worlds: social can crowd out labour (needs Feedback first).
- Corpses hold stacks with no loot path; decay policy still Feedback.

## Locked leftovers from earlier milestones

| Item | Disposition |
| --- | --- |
| Route to a stack | **Phase 2** |
| Taking from a body (loot) | **Phase 2** — align with Feedback decay + M14 burn-in-place |
| Haul corpse / burial sites | **Phase 2** — M14 only burns adjacent; haul is logistics here |
| Changing profession | **Phase 3** |
| Advanced trade | **Phase 3** |
| Settlements / long-term civ economy | **Out** — later society milestone |
| Needs pacing / bring rarity knobs | Prefer **Feedback**; revisit here only if still invisible after logistics |

## Phases

1. **Assess** — rates and stream readability; targets for the loop.
2. **Logistics** — stack routing + loot; one corpse-inventory story with
   12/14.
3. **Enrich** — profession change, richer trade, careful catalog growth.

## Dependencies / neighbours

- **Feedback:** needs quiet-time and labour share; corpse time decay and
  stack-on-decay default.
- **Corpse rites (14):** burn-in-place + thin pyre gatherings only; haul/burial
  sites and loot must share one corpse-inventory story here.
- **Social depth (17):** give/bring may gain relationship meaning; item
  movement stays this milestone’s job.
- **Quest tiers (16):** Tier 2 resource returns should use the same
  catalog and grant paths.

## Not Feedback

This is a systems milestone. Feedback may retune rates; it should not
absorb route-to-stack or advanced trade.
