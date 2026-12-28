# Milestone 20 notes — Emergence trials

**Written:** 2026-12-23, during Milestone 16  
**Use when:** tuning the live loop after Quest depth

## Goal

A village where needs, traits, work, company, shelter, and quests interact
into different stories. The trial changes values, measures the result, and
separates a tuning problem from a missing system.

## Open from Quest tiers

Explore walks stop when a need rises above 0.3. In four seeded worlds over
30 minutes, 9 of 43 explores expired, and every expiry had left that quiet
band. Halving the need gains finished 39 and expired 6. Arms to try here:

- Leave the rates and accept the expiries.
- Start an explore only when the route, the speed, and the labour fit in
  the quiet headroom.
- Pause needs for the explore, knowing a long failure freezes hunger,
  thirst, and fatigue.
- Slow the needs pace, and measure what that does to meals, labour, and
  company, not only to explores.

Do not pick one of those during Milestone 16.

## How to run a trial

- Same seeds, population, and soak length for every arm. One value, or one
  rule, changes at a time.
- Reuse `packages/simulation/src/balance/`. Add quest starts, finishes, and
  expiries if the report does not already count them.
- Read the chronicle as well as the counters. A rise in completions that
  empties the feed is not a win.
- Keep an arm only when traits still change choices and more than one kind
  of story shows up.

## What to write down

The kept values, the rejected arms, the behaviours that now appear, and
each gap that stayed flat. A gap names the later milestone that owns it,
or says the limit is accepted. Social model gaps that need directed
bonds, replies, or dated beliefs belong to Milestone 21.

## From Milestone 19 close-out

See `20-from-19.md`. Named expeditions, tale rewards, and personal follow-ons
are live. Save format is **44**. A follow-on forces the next departure, so
expedition counts in a soak are not free choices alone. The away cap of three
and 15% of the living is a tuning value for this milestone. Faction contracts
and LLM-authored quest text stay deferred.

## From Milestone 18 close-out

- After stack routing, buy fired on all three 40-minute seeds. In the final
  Phase 3 measurement, buy fired 1 / 4 / 1 times and bring 1 / 0 / 1.
  Making `bring` more visible is a follow-on for this milestone.
- Free `eat` still feeds hungry villagers. Needs and free eating were not
  retuned in Milestone 18.
- Include profession changes, loot, hauls, and burials when comparing runs.
  Characters change profession after five productive visits at another job.
- Advanced external trade is Milestone 22.
