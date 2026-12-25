# Milestone 17 notes — Social depth

**Written:** 2026-12-14, during Milestone 11 deep dive  
**Updated:** 2026-12-25, future social architecture noted  
**Use when:** growing relationship state after the agreed assessment
(see `17-from-circadian.md`)

## Carry-forward from Quest tiers (Milestone 16)

- Each character now has `renown`. Small quests raise it, a successful expedition raises it, and a failed expedition lowers it, not below zero. It
  is saved and shown in inspection and in the chronicle line, and **nothing
  in behaviour reads it yet**. Standing — a small social-score pull toward
  high-renown characters — was deliberately left for this milestone, which
  owns social scoring. Use the balance harness before adding it.
- `visit` walks to the acquaintance seen longest ago (oldest `lastTick`).
  Relationship state grown here may give it a better target than age alone.
- A greet or visit finishes on any meeting between the pair, whoever acted.
- A failed expedition shuns that villager for 300 seconds: no friendly
  interaction in either direction. Social scoring here has to honour that.

## Intent

Flesh out social interaction in three passes: assess what works today,
grow relationship state, then add dimensions and verbs on top of that
state. Do not add more talk verbs until pairs carry meaning.

## Phase 1 assessment (2026-12-25)

Measured on the live circadian village: 40 minutes, 20 characters, seeds
12345 / 7 / 99, shelter, linger, and the half rest-rate. Two full
20-minute cycles. Director and repopulation stayed off, matching the
balance harness.

### Soak

| Seed | Talk | Bring | Quiet alone | Quiet beside a known neighbour | Living time with no pair | Pairs at end |
| --- | --- | --- | --- | --- | --- | --- |
| 12345 | 274 | 1 | 27% of quiet | 53% of quiet | 11% | 89 |
| 7 | 218 | 0 | 35% of quiet | 43% of quiet | 17% | 66 |
| 99 | 226 | 2 | 26% of quiet | 56% of quiet | 18% | 67, one isolate |

Talk is greet + comfort + keep + confide + bluff. Social time sat at
6–9% of living time. Labour held. Night shelter share stayed in the
circadian band (77–86%).

Night is a sleep peak. Night is about a quarter of living time and
produced 6–24 talks per seed. Day produced 183–216. The first 20
seconds of dawn produced 0–3 talks. Dawn linger holds people beside
each other; talk still waits for daytime quiet.

The graph stays thin. Median meetings were 2–3. Median degree was
7–10. Seed 99 still had `character-0015` with no relationship after
40 minutes. Companion walk only seeks someone already met.

Confide plus bluff were 49%, 27%, and 41% of talk. Keep completions
were 18, 60, and 32, and about half of keep bouts failed because the
partner left. Failed keep writes no meeting. Bring stayed at 0–2 in
40 minutes. Give and buy also leave `meetings` and `lastTick` unchanged.

### What the loop does

Social starts only while hunger, thirst, and fatigue are quiet. Daytime
quiet uses fatigue 0.8. Night uses 0.3, so sleepers leave the social
set. A finished social action cools every social verb for 30 seconds on
the actor.

`RelationshipRecord` is `meetings`, `lastEventId`, and `lastTick`.
Greet, comfort, keep, confide, and bluff bump that count. Give, buy,
and bring move goods. A pyre burn can create stranger edges for
everyone beside the body.

Companion walk seeks whoever they have met most. Visit seeks the
acquaintance with the oldest `lastTick`. Renown is saved and shown.
Behaviour does not read it. Speech bubbles use age and profession.

Confide writes the speaker’s true needs into the log. Bluff writes a
lie. The listener reads neither payload. Comfort stands beside a
distressed neighbour until that neighbour recovers alone. Keep is the
travel motive and a long stand; the meeting lands when the stand ends.
Alone and sociable still means idle or wander.

The Milestone 11 spine still holds: greet → edge → companion walk, one
shared log fact, and the 30-second social cooldown. Concentration
mechanics remain the density dial. Vital drain rates stay as they are.

## Agreed decisions (2026-12-25)

1. **Belonging.** Phase 3 delivers a thin loneliness pressure that seeks
   company. Quiet proximity and companion walk leave isolates and
   quiet-alone time in place. A full fourth need with its own recovery
   waits.
2. **Confide and bluff.** Keep both verbs. After pair state exists, the
   listener gains a real effect such as belief or trust.
3. **Comfort.** Phase 3 gives comfort a real consequence, such as easing
   the neighbour’s distress. Bring stays the food-care verb.
4. **Graph writes.** In phase 2, every social completion updates
   relationship state, including give, buy, and bring. A keep that
   lasted still counts when the partner leaves.
5. **Scope after pairs.** Pairs first. Then the claimed leftovers:
   relationship-aware speech tint, a small renown pull in social
   scoring, and a thinner GroupEvent pass on the pyre stand-in. Full
   RSVP, festivals, and new gathering kinds wait.

## Phase 2 pair state (2026-12-25)

Each pair now stores `valence` (−1 to 1, start 0) and `trust` (0 to 1,
start 0.5) beside `meetings`, `lastEventId`, and `lastTick`. Inspection
shows both fields. Save format **38** fills older pairs with those
starting values.

Every social completion updates the pair, including give, buy, and
bring. A pyre burn does the same for attendees. A keep that has already
lasted `MIN_ACTION_SECONDS` still counts when the partner leaves. A keep
that ends sooner still fails.

Shifts are small and clamped:

| Completion | Valence | Trust |
| --- | --- | --- |
| greet | +0.05 | +0.02 |
| comfort | +0.06 | +0.03 |
| keep | +0.04 | +0.02 |
| confide | +0.04 | +0.06 |
| bluff | −0.04 | −0.04 |
| give | +0.05 | +0.04 |
| buy | +0.02 | +0.02 |
| bring | +0.08 | +0.05 |
| burn | +0.03 | +0.02 |

Visit still reads `lastTick`. Companion walk now prefers valence; see
the foundation reads below. Speech tint, listener effects, comfort
relief, loneliness, renown, and the thinner GroupEvent pass shipped
in phase 3.

## Phase 3 build-out (2026-12-25)

Comfort now eases the neighbour’s worst need at 0.01 per second while
the stand lasts. That is slower than a meal or a rest (0.02 per
second). The neighbour still recovers on their own as well. Bring
stays the food-care verb.

Confide writes the reported needs onto the listener. A bluff does the
same while trust after the bluff’s trust drop stays at least 0.45.
A new pair starts at 0.5, so a first bluff lands at 0.46 and is
believed. A later bluff that drops trust to 0.44 is not. Inspection
shows the listener’s beliefs. Save format **39** stores them. A
version 38 save gains an empty list. Removing a character drops the
beliefs that name them. Behaviour does not read a belief yet.

Quiet and alone, a sociable character walks toward the nearest living
person, known or not. Curiosity 0 and sociability 0 still stand.
A known companion, food to bring, a journey, or a pyre comes first.
This is a walk, not a fourth need. Loneliness only pathfinds after
ranking people by straight-line distance, so a crowd does not search
a route to everyone.

Speech bubbles take a tint from the pair: warm when valence is at
least 0.12 or meetings are at least 4, cool when valence is below 0,
cream otherwise. The live stream scores that on the chronicle entry.
A renowned neighbour adds `min(0.05, renown * 0.01)` to social scores.
Personality still chooses the verb. A quiet villager seeks an open
pyre only when they host it or have already met the host.

### Soak

Same village as phase 1: 40 minutes, 20 characters, seeds 12345 / 7 /
99, shelter, linger, half rest-rate, director and repopulation off.

| Seed | Talk | Bring | Quiet alone | Quiet beside a known neighbour | Living time with no pair | Pairs at end |
| --- | --- | --- | --- | --- | --- | --- |
| 12345 | 288 | 0 | 23% of quiet | 55% of quiet | 8% | 89 |
| 7 | 214 | 1 | 27% of quiet | 46% of quiet | 15% | 75 |
| 99 | 301 | 0 | 17% of quiet | 65% of quiet | 8% | 90 |

No living character ended without a pair. Phase 1 seed 99 still had
one isolate, and quiet-alone sat at 26–35%. Talk stayed in the same
band. Social time was 6–9% of living time. Labour was about 11%.
Bring stayed rare. Beliefs at the end were 46, 31, and 42. Mean pair
valence was about 0.12–0.14 and mean trust about 0.55–0.60. No pair
had valence below 0, so the cool bubble is wired and unused until
something lowers valence. Night shelter share was 94%, 96%, and 80%,
against the phase 1 band of 77–86%.

### What follows

Close-out waits until the foundation gap below is decided and either
shipped or explicitly deferred. A full belonging need waits. Full
RSVP, festivals, and new gathering kinds stay later.

## Foundation gap (2026-12-25)

Phase 3 stores pair meaning and shows it. Behaviour still chooses
partners from the old graph. A good foundation for this milestone is
the read side: at least one real choice should follow valence, one
should follow trust, and one should follow a belief. Traits already
score the verbs. They do not yet read the pair.

### What behaviour still ignores

| State | Written by | Read by behaviour |
| --- | --- | --- |
| `meetings` | Every social completion | Companion walk; known-neighbour test |
| `lastTick` | Every social completion | Visit quest target |
| `valence` | Every completion except bluff, which writes 0 | Speech tint only |
| `trust` | Every social completion; bluff lowers it | Whether a bluff is stored |
| Belief | Confide, and a bluff while trust stays at least 0.45 | Inspection and the save only |

Companion walk still seeks the known person with the most meetings.
A tie keeps the lowest stable ID. Visit still seeks the acquaintance
seen longest ago. The known neighbour used for keep, confide, bluff,
give, and buy is the lowest stable ID among people already met.
Neither choice reads warmth or trust.

No completion lowers valence. The phase 3 soak ended with no cool
pair, so the cool bubble cannot appear. Avoidance has nowhere to
start.

A listener who was told a speaker is hungry does not comfort or
bring because of that report. The belief sits unused until something
reads it.

The listener’s own traits do not change receiving. Honesty does not
change whether a report is kept, beyond the pair’s trust. Empathy
does not change whether a believed need draws care.

### Traits

These already change a relationship verb or walk: sociability, empathy,
loyalty, honesty, greed.

These are live and outside the pair: curiosity (wander and explore),
industriousness (labour), ambition (journeys and expeditions; a
journey then blocks social walks).

These stay stored and unread: aggression, courage. Milestone 17
already leaves them for conflict.

Renown is not a trait. The small social-score pull is live.

### Foundation reads (2026-12-25)

Shipped. The bar was one behaviour read each of valence, trust, and
beliefs.

1. **Partner choice.** Companion walk prefers the warmer known person,
   then more meetings, then the lowest stable ID. Visit stays on
   `lastTick`. Buy and bluff still use the lowest known neighbour ID.
2. **Belief.** Comfort and bring treat a kept report as distress when
   that report is worse than the live needs. A held meal still means
   they do not want food.
3. **Cool valence.** A bluff writes valence −0.04 and trust −0.04.
4. **Trust.** Keep, confide, and give target the most trusted known
   neighbour. A tie keeps the lowest stable ID. Trust still gates
   whether a bluff is stored.

Keep stays a stand beside the chosen neighbour. Arrangement
preferences, a full belonging need, RSVP, festivals, factions,
families, aggression, and courage stay outside this foundation.

Close-out still locks this contract, then writes the hand-off.

The social rewrite — directed bonds, intents, listener replies, and
dated beliefs — is Milestone 21, after Milestone 20, unless a reply
or a one-sided bond is required sooner. The brief is
`docs/roadmap/notes/social-architecture.md`. Do not do that rewrite
inside Milestone 17 close-out, and do not add a general event bus.

## Working assessment (from Milestone 11 review)

### Strong spine (keep)

- **Greet → relationship edge → companion walk** — sparse who-knows-whom
  graph; `meetings` already drive “walk to who I know best.”
- **One shared log fact + first memory per kind** — cheap history,
  chronicle-ready.
- **All-social 30s cooldown** — prevents greet/confide loops from
  starving labour (Milestone 09).

### Weak content (fix or demote after assessment)

| Piece | Issue |
| --- | --- |
| Confide / bluff | Phase 3: listener stores the reported needs |
| Comfort | Phase 3: eases the neighbour’s worst need while the stand lasts |
| Keep | Great as travel motive; thin as an interaction |

### Foundational gap

`RelationshipRecord` is only `meetings` + last event. Trust, liking,
obligation, grievance, etc. have nowhere to live. Grow that **before**
piling on verbs.

### Locked leftovers from earlier milestones

| Item | Disposition |
| --- | --- |
| **Belonging need** (deferred since M04) | **Agreed 2026-12-25:** phase 3 delivers a thin loneliness pressure that seeks company. A full fourth need waits. |
| Weak comfort / confide / bluff / keep content | **Agreed 2026-12-25:** comfort gains a real consequence; confide and bluff keep the verbs and gain a listener effect after pair state; keep that lasted still counts when the partner leaves. |
| “Bring less rare” (M09) | Only if assessment shows care is invisible after relationship/needs work; else leave to Feedback balancing. |
| Aggression / courage, factions, families | **Out** — combat / later society milestones. |
| Shelter, expression, quest tiers | **Adjacent, not merged** — Feedback needs first; shelter for density; expression after pairs mean something; quests consume the graph. |

## Phases

1. **Assess** — Done 2026-12-25. See the phase 1 assessment and agreed
   decisions above.
2. **Relationship state** — Done 2026-12-25. Pairs store valence and
   trust; every social completion writes them; save format 38.
3. **Build out** — Done 2026-12-25. Comfort eases distress; confide
   and bluff write a listener belief; thin loneliness seeks company;
   speech tint, renown pull, and a host-known pyre seek are live.
   Foundation reads shipped 2026-12-25. Close-out is still open.

## Dependencies / neighbours

- **Feedback:** needs quiet-time and social cadence; unified log vocab
  helps audit social facts. Prefer Feedback needs work **before** this
  milestone so assessment is not fighting bad pacing.
- **Expression (13):** shipped age/profession bubbles; does not replace
  relationship state. **Carry-in from M13:** relationship-aware line
  tint (familiarity / valence) once phase 2 state can reach the client
  — keep cream for neutral talk; do not colour from behaviour traits.
- **Shelter (15):** increases proximity; makes richer social more visible.
- **Circadian sleep:** Done 2026-12-25. Day/night sync, half rest-time
  hunger and thirst gain, and the stream wash are live. Hand-off:
  `17-from-circadian.md`. Assess against the night peak and dawn linger.
- **Measured (2026-12-17):** shelter + post-wake linger raise social
  completions clearly (`15-shelter.md`). Softening vital drain rates does
  **not** — quieter maps wander apart; need hubs are the meetup engine
  (`12-from-11.md` needs follow-up). Phase 1 assessment should assume
  concentration mechanics, including the circadian night peak, not
  global need-rate retunes, as the density dial.
- **Quest tiers (16):** small “first greet” quests reuse the graph;
  prefer phase 2 state if quests should care who likes whom. Circadian
  sleep is closed; this pass is next.

## Carry-in from Milestone 14 — GroupEvent (thin pyre → deep system)

M14 shipped a **thin gathering** used only by the burning rite:

- `GatheringRecord` / `world.gatherings` (`kind: 'pyre'`, focus corpse + tile, host, startedAt).
- Quiet villagers (needs below resume lines; not mid eat/drink/rest) **soft-seek** the focus; no distance/time RSVP gate.
- Solo host is enough; adjacent living attendees at completion bump `meetings` for every pair (may create stranger edges).
- One log fact `character.burned` (dramatic); decay closes the gathering with no burn fact.

**Agreed 2026-12-25:** after pair state, a thinner GroupEvent pass on
this pyre stand-in. Full RSVP, festivals, and new gathering kinds wait.
The table below is the later direction, not this pass’s delivery list.

| Concern | M14 stand-in | M17 direction |
| --- | --- | --- |
| Invite rules | Need-quiet only | Need-gated vs relationship-gated vs faction; optional caps |
| Commitment | Soft seek only | RSVP / committed attend vs soft seek; failure if min unmet |
| Concurrent events | Many pyres OK; seek nearest | Priority / stacking; director- or calendar-triggered festivals |
| Relationship effect | `meetings++` for all adjacent pairs | Valence / trust; decide stranger edges vs deepen-only |
| Presentation | Dramatic burn summary | Memories, chronicle templates, expression lines keyed on gathering facts |
| Kinds | `pyre` only | Append-only catalog (festivals, dedications, later quest payoffs) |

Do not replace the log spine. Gatherings stay world-scoped records; quests stay personal journeys.

## Not Feedback

This is a systems milestone, not a small loop tweak.
