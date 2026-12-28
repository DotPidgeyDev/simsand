# Milestone 18 notes — Economy depth

**Written:** 2026-12-14, during Milestone 11 deep dive  
**Updated:** 2026-12-28, Milestone 18 close-out  
**Use when:** assessing and extending the goods/material/food loop  
**Hand-off:** `docs/roadmap/notes/18-from-17.md`

## Intent

Same shape as Milestone 17 for social: the current economy is a **real
but shallow** vertical slice. Assess visibility, land M09 logistics
leftovers, then enrich jobs and trade. Do not rewrite inventories or
drop the invariant checker.

## Carry-forward from Social depth

Give, buy, and bring now write pair valence and trust. Item movement
stays this milestone. Bring still walks to the known person who wants
food and was met most. A body still holds its stacks until decay, burn,
or removal. Characters seek piles and camps, not a named stack. See
`18-from-17.md`.

## Phase 1 assessment (2026-12-25)

Measured on the live circadian village: 40 minutes, 20 characters, seeds
12345 / 7 / 99, generated piles, shelter, linger, and the half rest-rate.
Director and repopulation stayed off. The retained log stayed under the
10,000 cap, so completion counts are the whole soak.

The balance harness had been creating worlds with no piles. That hid
gather. `runBalanceReport` now places the same generated piles as a new
server world. Older labour shares from that harness are not comparable
with this soak.

### Soak

| Seed | Work | Gather | Craft | Dine | Free eat | Give | Buy | Bring | Skilled at end |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 12345 | 48 | 81 | 12 | 29 | 229 | 4 | 0 | 0 | 4 |
| 7 | 87 | 56 | 9 | 24 | 223 | 11 | 0 | 0 | 3 |
| 99 | 43 | 35 | 20 | 36 | 230 | 4 | 0 | 0 | 1 |

Living time spent: work 1–4%, gather about 2–3%, craft about 1–2%, dine
under 0.4%, free eat about 9–11%. Profession mix at the end was 4/7/7,
8/6/5, and 6/3/11 worker / gatherer / crafter. Seed 99 is crafter-heavy
and still crafted the most.

Piles started at 37 / 77 / 79, stock 111 / 231 / 237, and ended still
present with stock 98 / 216 / 226. None were waiting to return. Held
goods were 51 / 110 / 62, material 94 / 64 / 29, food 3 / 0 / 4. Deaths
were 2 / 1 / 0. A corpse with stacks sat for 829 and 2,366 character-ticks
on the seeds that had deaths, then decay removed the body and the stacks.

### What the loop does

Work, gather, craft, and dine are real. Profession still orders labour.
Practice 10 still doubles the own job; one to four villagers reached
that in 40 minutes. Piles renew. Sparse inventories and
`economyViolations` still hold. Give moves goods a few times. A
completed camp visit still yields goods with empty hands. Free `eat`
still feeds a hungry villager who holds no food.

The closed chain is thin on the stream. Free eat outnumbers dine about
seven to nine to one. Buy and bring did not fire in 40 minutes. Held
material sits in pockets while piles stay stocked. Characters walk to
the nearest pile or camp; they do not seek a named stack, a holder, or
a body. Corpses keep stacks the living cannot take, then those stacks
vanish with decay or burn. Phase 2 then added `stackRoute` and loot.

Pile return is **100** seconds (`PILE_RETURN_SECONDS`), not the 90
seconds in the Milestone 11 note.

## Agreed decisions (2026-12-26)

The 2026-12-25 soak stands. Targets are qualitative. Phase 2 starts
with stack routing, then loot.

1. **Keep the spine.** Sparse inventories, pile renewal, profession
   labour order, skill yield, free eat, and the invariant checker stay.
2. **Do not retune needs or free eat here.** Dine is rare because free
   eat still solves hunger. That pace belongs to Feedback / Milestone 20
   unless logistics themselves make dine visible.
3. **Phase 2 is stack routing first, then loot.** A character should be
   able to seek goods, material, or food that is not the nearest pile
   or camp. After that, a dead holder gets one loot rule that agrees
   with decay, burn, and inspection.
4. **Haul and burial sites stay Phase 2**, sharing that corpse-inventory
   story. Burn-in-place stays the rite.
5. **Buy and bring stay measured, not retuned, until logistics land.**
   If they are still invisible after Phase 2, name a Feedback follow-on
   rather than inventing a price table first.
6. **Phase 3 still owns profession change and advanced trade.** Catalog
   growth waits until goods can move. Quest reward tables stay
   Milestone 19.

## Qualitative targets

- Labour stays visible: work, gather, and craft still fire in a
  40-minute village.
- The food chain is readable on stream: dine shows up beside free eat,
  without a needs retune in this milestone.
- Buy and bring fire at least sometimes after logistics; if they do
  not, name a Feedback follow-on.
- A character can seek a named stack of goods, material, or food, not
  only the nearest pile or camp.
- A corpse that still holds stacks can be looted before decay, burn, or
  burial takes them.

## Phase 2 logistics so far (2026-12-27)

**Stack routing.** `stackRoute` walks to the nearest reachable holder of
one item, lowest stable ID on a tie. Buy uses it for a known living
holder of food. The walk is derived each tick, like bring.

**Loot.** `loot` is appended to `ACTION_IDS`. Save format **40** adds
`cooldowns.loot`. A greedy quiet character walks to the nearest body
that still holds a stack (`livingOnly: false`) and takes one unit of
the first `ITEM_IDS` item still there. Completing writes
`item.transferred` with action `loot` and does not write a meeting.
Burn still wins when empathy seeks a body. Burn and decay remove
whatever stacks remain.

**Haul and burial.** `burial` is appended to `TERRAIN_TYPES`. Generated
maps stamp a 4×4 burial ground, clear of camps and shelter. `haul` and
`bury` are appended to `ACTION_IDS`. Save format **41** adds those
cooldowns and `hauling`. An industrious quiet character hauls a body
when a burial ground exists and the haul beats a pyre, then walks it
there. Completing haul writes `character.hauled`; stacks stay on the
body, and a hauled body is not a loot target. Completing bury writes
`character.buried` and removes the body and leftover stacks. Burn still
wins when empathy beats the haul. A map with no burial ground keeps
burn-in-place.

## Phase 3 enrichment (2026-12-27)

Agreed: reserve carried bodies for burial, implement both profession change
and advanced trade, switch profession after repeated work at another job,
remeasure buy and bring before enriching trade, and add one item only if
needed.

**Carried bodies.** A body being hauled is reserved for burial until the
hauler drops it. Time decay remains the backstop. While their needs are
quiet, the hauler walks straight to the burial ground and buries the body,
setting aside labour, company and quests. New burial grounds are placed
about 14 tiles from the shelter. Previously they were placed as far from
the village as possible, and most carried bodies decayed on the way.
Existing saved maps keep their terrain.

Over two simulated hours with the director and repopulation on, seeds
12345 / 7 / 99 / 3 / 42 completed 1 / 1 / 2 / 0 / 0 burials. Every body
that was hauled in those runs was buried.

**Remeasurement before Phase 3.** Same 40-minute setup as Phase 1.

| Seed | Buy | Bring | Loot |
| --- | --- | --- | --- |
| 12345 | 1 | 1 | 7 |
| 7 | 5 | 0 | 2 |
| 99 | 2 | 0 | 2 |

Buy now fires on every seed, so the existing trade stays as it is under the
conditional trade decision. Bring fired once on one seed. Making `bring`
more visible is a **Feedback / Milestone 20** follow-on. On 2026-12-28,
advanced trade moved to **Milestone 22**, village specialization and
external trade.

**Profession change.** Each productive completed visit at another
profession's job counts toward that profession. At five
(`CHANGE_PROFESSION_AT`) the character switches, practice resets to 0, and
`character.professionChanged` is written. Save format **42** stores the
partial counts. The catalog stays goods, material, and food.

After these changes, the same three seeds changed profession 1 / 1 / 2
times. Buy fired 1 / 4 / 1 and bring 1 / 0 / 1. Work, gather and craft
fired on every seed, with no economy violations.

## Close-out (2026-12-28)

Milestone 18 is closed. The Milestone 18 group in
`packages/simulation/src/regression.test.ts` locks stack routing, loot,
haul and burial, and profession change. Advanced trade moved to Milestone 22
(`22-external-trade.md`). The hand-off to Quest depth is `19-from-18.md`.

## Working assessment (from Milestone 11 review)

### Strong spine (keep)

- Closed chain: piles → material → craft food → dine (free `eat` still
  exists).
- Professions order labour; practice → skilled 2× on own job.
- Pile stock 3 / 100s return; director hooks into scarcity and hoards.
- Sparse inventories; create / move / spend discipline; `economyViolations`.
- Give / buy / bring actually move items. Give, buy, and bring now also
  write the pair.

### Shallow / weak

- Three-item catalog; one price; adjacent-only trade.
- Bring and buy invisible in the Phase 1 soak; free meal undercuts dine.
- Held material sits while piles stay stocked.
- Corpses held stacks with no loot path; decay took the stacks. Loot
  now takes one unit first; leftovers vanish with decay, burn, or burial.

## Locked leftovers from earlier milestones

| Item | Disposition |
| --- | --- |
| Route to a stack | **Done 2026-12-26** — `stackRoute`; buy walks to a known food holder |
| Taking from a body (loot) | **Done 2026-12-26** — one unit from a corpse stack; leftovers vanish with burn, decay, or burial |
| Haul corpse / burial sites | **Done 2026-12-27** — haul to a stamped burial ground; burn still wins when empathy beats the haul |
| Changing profession | **Done 2026-12-27** — five productive visits at another job; practice resets |
| Advanced trade | **Deferred to Milestone 22** — seeded village resources, crafting chains, daily visiting trader, communal storage |
| Settlements / long-term civ economy | **Out** — later society milestone |
| Needs pacing / bring rarity knobs | **Feedback / Milestone 20** — buy now fires; bring remains rare |

## Phases

1. **Assess** — Done 2026-12-26. Soak from 2026-12-25 stands. Decisions
   and qualitative targets are agreed above.
2. **Logistics** — stack routing and loot landed 2026-12-26. Haul and
   burial sites landed 2026-12-27, sharing that corpse-inventory story.
3. **Enrich** — profession change landed 2026-12-27. Richer trade and
   catalog growth moved to Milestone 22 on 2026-12-28.

## Dependencies / neighbours

- **Feedback:** needs quiet-time and labour share; corpse time decay and
  stack-on-decay default.
- **Corpse rites (14):** burn-in-place + thin pyre gatherings only; haul/burial
  sites and loot must share one corpse-inventory story here.
- **Social depth (17):** closed 2026-12-25. Give/buy/bring write the pair;
  item movement stays here. Hand-off: `18-from-17.md`.
- **Quest tiers (16):** Tier 2 resource returns should use the same
  catalog and grant paths. Tale rewards wait for Milestone 19.
- **Social architecture (21):** stays after Milestone 20. Economy depth
  does not need directed bonds.

## Not Feedback

This is a systems milestone. Feedback may retune rates; it should not
absorb route-to-stack or advanced trade.
