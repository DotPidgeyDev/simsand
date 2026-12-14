# Milestone 13 notes — Character expression

**Written:** 2026-12-14, during Milestone 11  
**Use when:** designing dialog, greeting animations, and on-map activity cues

This is a later-stage milestone after Feedback. Milestone 11 only records
how it should sit on the current stack.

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

## Gaps to fill when implementing

1. **Gender** — not on `CharacterProfile` today. Add as seeded profile
   data if dialog needs it; do not invent it only in the client.
2. **Template catalog** — keyed by event type + coarse profile buckets
   (e.g. high sociability, elder age band), resolved with a seed from
   `eventId` so every client agrees.
3. **Listener context** — greetings have two participants; some lines
   should read the relationship meeting count or the listener's traits.
4. **Density** — at 20–200 characters, throttle bubbles (per character,
   per camera, or by tier) so the stream stays readable.
5. **LLM (optional, later)** — if used, only as a presentation rewrite
   of an already-chosen template or chronicle summary, off the tick
   path, with a safe fallback to the deterministic line.

## Not Feedback

This is not a small loop tweak. Keep it out of Milestone 12. Feedback
may still file tiny related polish (e.g. pulse timing) without building
the dialog system.
