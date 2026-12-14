# Milestone 16 notes — Quest tiers

**Written:** 2026-12-14, during Milestone 11  
**Use when:** expanding quests into small local errands and higher leave-the-village quests

## Split with Feedback

| Piece | Where |
| --- | --- |
| Measure / retune today's journey impact (rates, rewards, spotlight) | **Milestone 12 — Feedback** |
| Small quests + admin assign; later higher quests | **This milestone** |

## Today

One kind: `journey` in `packages/simulation/src/quests/quests.ts`.

- Gate: ambition ≥ 0.6, quiet needs, no active journey, cooldown clear.
- Goal: camp ≥ 16 walking steps away; limit 600s; rest 900s after any end.
- Starts: every 5s sim time, up to 3 characters.
- Outcomes: encounter cache (items) or traveller (meal/water); abandon on
  timeout/death.
- Chronicle: start/abandon mostly quiet; complete notable; encounter
  significant. Path drawn on the client while under way.

Impact is easy to miss on stream relative to social loops and labour.

## Tier 1 — Small quests

**Purpose.** Create purposeful *new* interactions, not long absences.

Examples:

- Go greet someone not yet greeted (first `character.greeted` with that
  pair, or first greet for the actor).
- Go explore a resource / pile not yet interacted with (first gather on
  that site, or first material kind).

Design notes:

- Prefer wrapping or targeting existing actions and log facts over a
  parallel completion model.
- Track “already done” via memories, relationships, or a small quest
  novelty index — decide when implementing.
- **Admin start:** a command (admin/streamer) assigns a small quest to a
  named character; audited like other interventions/config commands.
- Rate-limit auto-starts and admin assigns so the feed stays readable.

## Tier 2 — Higher quests (later)

**Purpose.** A character leaves the village for a randomized duration
`U(min, max)` (config limits).

| Outcome | Direction |
| --- | --- |
| Success | Return with resources |
| Failure | Negative effect; worst case death |

Still to design when starting Tier 2:

- Descriptions and chronicle copy.
- Spotlight (dramatic camera vs feed-only) without stealing every beat.
- Global / per-character caps so the map is not emptied.
- Representation while away (absent flag vs off-map entity).
- Whether today's `journey` becomes a Tier 2 kind, a mid tier, or stays.

## Dependencies

- Feedback balance harness helps set Tier 1 cadence.
- Shelter (15) and corpse/population rules may affect “who is present”
  when Tier 2 absences exist.
- Expression (13) can later flavour quest lines; do not block Tier 1 on it.
