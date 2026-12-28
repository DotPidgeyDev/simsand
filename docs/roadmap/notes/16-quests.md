# Milestone 16 notes — Quest tiers

**Written:** 2026-12-14, during Milestone 11  
**Updated:** 2026-12-23, milestone closed  
**Use when:** expanding quests into small local errands and higher leave-the-village quests

Milestone 16 is Complete. Circadian sleep closed 2026-12-25; Social
depth is next (`17-from-circadian.md`). Explore tuning waits for
Milestone 20. Tale rewards wait for Milestone 19.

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


## First pass shipped (2026-12-22)

Tier 1 is live; see the Milestone 16 section of `milestones.md`. Decisions
taken while building it:

- Novelty for greet and visit is read from relationships. Explore uses a
  saved set of sites each character has laboured at, because the log is
  capped and would forget old sites. A camp is one site, however many tiles.
- Explore finishes on any completed labour at the site. While it is under
  way the job done there is the one the site allows, whatever the profession.
- Visit targets the acquaintance seen longest ago, so it differs from keep,
  which walks to whoever was met most.
- The quest target wins the social pick when adjacent, and the quest action
  gets a score boost so it happens once the character arrives.
- Reward: +1 renown and one seeded item. Milestone 17 added a small
  social-score pull toward a renowned neighbour. Personality still
  chooses the verb.
- Limit 360s, rest 300s, retry 60s, 2 starts per 5s, cap a quarter of the
  living. Journeys keep their own rules and look first.

Still rough: explores still expire, but less often than the first measure.
In four seeded 20-character worlds over 30 minutes, 9 of 43 explores
expired. Every one of those had already left the quiet band (a need above
0.3). Only 2 ever reached the urgent line at 0.8. The walk stops at 0.3,
so raising the urgent line would not keep them walking. Halving hunger,
thirst, and fatigue gain raised finishes from 32 to 39 and left 6 expired.
A start check, a needs pause, and the needs pace are arms for
**Milestone 20**, not a retune during this milestone.

## Tier 2 — shipped (2026-12-22)

The journey stays in `QUEST_KINDS` so an old save can finish one. New departures are expeditions.

- An ambitious character with quiet needs leaves for 300–600 seconds. At most three are away, and never more than 15% of the living. The same rest as a journey follows the return.
- While away they are hidden: omitted from the snapshot, not a neighbour, not a social or quest target. Needs freeze, movement stops, and any bed is released. They still count as living, so the population floor does not replace them.
- The outcome is drawn from the world seed and the quest. Success brings one of each item, +1 renown, and `blessed` for 300 seconds. Failure clears their inventory, −1 renown (not below 0), and `burdened` plus `shunned` for 300 seconds.
- The return also names a tale, chosen from the seed and the quest: fifteen success lines and fifteen failure lines. The tale is saved on the `quest.completed` fact. Rewards do not yet depend on which tale it was. Tying the haul, the difficulty, and which expedition a villager takes to the tale is **Milestone 19**.
- Effects are saved timed records. They do not rewrite stats, meetings or renown. Blessed raises the urgent-need line to 0.95, burdened lowers it to 0.6. Shunned means no friendly interactions in either direction. Effects expire on their own.
- `quest.assign` can send someone on an expedition. Bless, curse and gift refuse a character who is away.
- Path tracing is a debug toggle, off by default, including on the stream. On, every walk with a destination is traced. The toggle is on the operator page (`?streamer` or `?admin`).
- Save format 37 adds `effects`. A version 36 save gains an empty list.
- Death while away still abandons the expedition. There is no injury outcome.
