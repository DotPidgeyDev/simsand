# Milestone 13 notes — Character expression

**Written:** 2026-12-14, during Milestone 11  
**Updated:** 2026-12-15, closed  
**Use when:** designing dialog, greeting animations, and on-map activity cues

**Complete.** Greeting, social/trade, and throttled labour completions show
a speech bubble and a short bob on the speaker.

## Intent

Small animations when greeting, popup text dialog, and other short cues
that show what a character is doing and add personality. Lines and
gestures depend on who the character is: age, gender (not stored yet),
personality, attributes, and related profile fields.

## Fit on today's stack

```
simulation action completes
  → one log event (e.g. character.greeted)
  → chronicle scores it (tier / summary)
  → browser receives world.chronicle (and entity snapshot)
  → client plays animation + speech bubble, then discards it
```

Do not write bubble text into the ECS world or the durable log unless a
future biography feature needs a durable quote. The log already has the
fact; expression is presentation.

## Reuse

| Existing piece | Role for expression |
| --- | --- |
| Social/economy log events | Trigger moments (greet, comfort, give, trade, …) |
| Chronicle tiers | Which moments get a bubble vs stay feed-only |
| Character profile | Inputs for line/gesture choice |
| Seeded bias / profile generation | Same pattern for deterministic line picks |
| Client pulses / camera focus | Pattern for short-lived on-map chrome |
| `docs/design/storytelling.md` | Rule: do not falsify simulation outcomes |

## First pass (shipped)

| Piece | Status |
| --- | --- |
| Drive from `world.chronicle` + `speakerId` | Done |
| Age bands on snapshot (`youth` / `adult` / `elder`) | Done — ordered scale, cuts 0.2 / 0.8 |
| Social + give lines by speaker→listener age pair | Done |
| Trade lines profession-first | Done |
| Personality / sprite silent for speech | Done (`keeper` rename) |
| Client bubbles (12px serif, cream, 2.8s, max 5) | Done |
| Labour cues (work/gather/craft/dine) | Done — minor chronicle, bubble-only, sampled + cooldown |
| Relationship meeting-count colour | Done in Milestone 17 — warm / cool / cream from the pair |
| Gender on profile | Deferred — lines stay neutral |
| LLM rewrite | Out of scope for first pass |

## Parked / later

1. **Relationship tint (Milestone 17)** — Done. Warm when valence is
   at least 0.12 or meetings are at least 4; cool when valence is
   below 0; cream otherwise. Line text stays age and profession.
2. **Gender** — not on `CharacterProfile` today. Add as seeded profile
   data if dialog needs it; do not invent it only in the client.
3. **Finer age bands** — scale + cuts are ready; pair tables grow when
   a band is inserted.
4. **Conflict bubble tint** — today's social lines are neutral, so bubbles
   stay cream. When conflict is mapped (aggression / accusation / combat
   or similar), tinge those speech bubbles red. Do not invent a tint for
   ordinary greet/comfort/trade until that fact exists.
5. **LLM (optional, later)** — if used, only as a presentation rewrite
   of an already-chosen template or chronicle summary, off the tick
   path, with a safe fallback to the deterministic line.

## Not Feedback

This is not a small loop tweak. Keep it out of Milestone 12. Feedback
may still file tiny related polish (e.g. pulse timing) without building
the dialog system.
