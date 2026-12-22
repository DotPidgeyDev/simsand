# Milestone 17 notes — Social depth

**Written:** 2026-12-14, during Milestone 11 deep dive  
**Updated:** 2026-12-23, still blocked until Circadian sleep is Done  
**Use when:** assessing and extending the social system after Circadian sleep
(hard gate after Milestone 16 — see `15-circadian.md`)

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
| Confide / bluff | Log theatre; no belief, trust, or listener effect |
| Comfort | Presence only; neighbour recovers alone (`bring` is real care) |
| Keep | Great as travel motive; thin as an interaction |

### Foundational gap

`RelationshipRecord` is only `meetings` + last event. Trust, liking,
obligation, grievance, etc. have nowhere to live. Grow that **before**
piling on verbs.

### Locked leftovers from earlier milestones

| Item | Disposition |
| --- | --- |
| **Belonging need** (deferred since M04) | **In scope for this milestone.** Phase 1 decides whether quiet-need + proximity + richer relationships are enough; if not, phase 3 adds belonging (or a thin loneliness pressure). Do not leave it floating for a later unnamed milestone. |
| Weak comfort / confide / bluff / keep content | In scope (phase 2–3): consequential or explicitly presentation-only. |
| “Bring less rare” (M09) | Only if assessment shows care is invisible after relationship/needs work; else leave to Feedback balancing. |
| Aggression / courage, factions, families | **Out** — combat / later society milestones. |
| Shelter, expression, quest tiers | **Adjacent, not merged** — Feedback needs first; shelter for density; expression after pairs mean something; quests consume the graph. |

## Phases

1. **Assess** — measure rates/effects; confirm this note; decide keep /
   thin / rewrite; **decide belonging now vs in phase 3**. Cross-check
   quiet-need gating with Feedback needs balancing.
2. **Relationship state** — extend the pair record; wire existing
   completions into it; save + inspect.
3. **Build out** — consequential comfort/speech; new dimensions/verbs
   that write state; **belonging / loneliness if phase 1 required it**.

## Dependencies / neighbours

- **Feedback:** needs quiet-time and social cadence; unified log vocab
  helps audit social facts. Prefer Feedback needs work **before** this
  milestone so assessment is not fighting bad pacing.
- **Expression (13):** shipped age/profession bubbles; does not replace
  relationship state. **Carry-in from M13:** relationship-aware line
  tint (familiarity / valence) once phase 2 state can reach the client
  — keep cream for neutral talk; do not colour from behaviour traits.
- **Shelter (15):** increases proximity; makes richer social more visible.
- **Circadian sleep (hard gate):** **Required before this milestone.**
  Day/night sync + rest-time need rates + stream cue
  (`15-circadian.md`). That pass is open as of 2026-12-23; do not start
  Social depth until its DoD is checked.
- **Measured (2026-12-17):** shelter + post-wake linger raise social
  completions clearly (`15-shelter.md`). Softening vital drain rates does
  **not** — quieter maps wander apart; need hubs are the meetup engine
  (`12-from-11.md` needs follow-up). Phase 1 assessment should assume
  concentration mechanics (including circadian peaks once shipped), not
  global need-rate retunes, as the density dial.
- **Quest tiers (16):** small “first greet” quests reuse the graph;
  prefer phase 2 state if quests should care who likes whom. Finish 16,
  then circadian, then this.

## Carry-in from Milestone 14 — GroupEvent (thin pyre → deep system)

M14 shipped a **thin gathering** used only by the burning rite:

- `GatheringRecord` / `world.gatherings` (`kind: 'pyre'`, focus corpse + tile, host, startedAt).
- Quiet villagers (needs below resume lines; not mid eat/drink/rest) **soft-seek** the focus; no distance/time RSVP gate.
- Solo host is enough; adjacent living attendees at completion bump `meetings` for every pair (may create stranger edges).
- One log fact `character.burned` (dramatic); decay closes the gathering with no burn fact.

**Build the real GroupEvent layer here (phase 2–3), not a second ad-hoc system:**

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
