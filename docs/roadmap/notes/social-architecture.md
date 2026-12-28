# Milestone 21 notes — Social architecture

**Written:** 2026-12-25, after Milestone 17 foundation reads  
**Use when:** opening Milestone 21, or deciding whether to pull it forward  
**Decision:** `docs/architecture/decisions/005-social-tick-and-log-spine.md`

## Intent

Keep the fixed tick and the log spine. Replace the Milestone 17 shared
pair record with directed bonds, social intents, and a short listener
interaction. Do not add a general event bus.

Milestone 17 close-out locked the current contract. This milestone is
scheduled after Milestone 20. Economy depth does not need a reply or a
one-sided bond, so this pass stays after the emergence trials.

## What ships before this milestone

- One shared `RelationshipRecord` per pair: meetings, `lastTick`,
  valence, trust.
- Social verbs are actions in `systems/actions.ts`, sharing a 30-second
  cooldown.
- A completion writes the pair and one log fact. The listener does not
  answer in that moment.
- A belief is the last kept report from one speaker to one listener.
- Companion walk reads valence. Keep, confide, and give read trust.
  Comfort and bring can read a belief. Visit still reads `lastTick`.
- A gathering is a world record. The pyre is the only kind.

That is a solid base for pairwise reads. It is the wrong shape for
asymmetry, replies, crowds, and conflict.

## Target shape

```text
tick
  needs and labour choose as today
  social chooses an intent from directed bonds, beliefs, and traits
  interaction resolves actor and listener
  log appends one fact
  bonds, beliefs, and presentation update from that fact
```

### Directed bonds

Keep one pair identity. Store each side’s view: Ada→Bea and Bea→Ada.
Warmth, trust, and later grievance live on that directed edge.
Inspection and saves must show both directions. A version upgrade
copies today’s shared valence and trust onto both sides.

### Social intent

Needs and labour stay utility actions. Social picks an intent: seek,
address, care, trade, refuse. The intent names the other person and
the verb. The action system carries it out. A new verb extends the
intent catalog instead of threading another target through the action
chooser.

### Interaction

An intent opens a short interaction: speaker, listener, verb, offered
fact. The listener can accept, doubt, answer, or leave. Only then does
the log write the fact and both directed edges update. Resolve it
inside the tick: open, resolve, close.

### Beliefs

A claim remembers who said it, what was claimed, when, and whether it
was later confirmed or contradicted. Care may read a fresh claim. A
stale or contradicted claim stops driving comfort or bring.

### Gatherings

A pyre, and later a festival, stays a world record with a host, a
place, and attendees. Attendance writes directed bonds. A gathering is
not a second social graph.

### Log

The log remains the only cross-system event. Recording a fact is not
event-driven control flow.

## Schedule

Milestone 21 follows Milestone 20. Milestones 18 and 19 consume the
current graph. Milestone 20 measures that closed loop.

Pull Milestone 21 forward to immediately after Milestone 17 close-out
only if a reply or a one-sided bond is required before Milestone 18.
Do not stretch the shared pair record to fake those features.

Until Milestone 21 opens, small pairwise work can stay on the
Milestone 17 record: shift sizes, another read of valence or trust,
chronicle or inspection of pair state.

## Out of scope

- Replacing the log with per-character diaries.
- LLM-authored conversation in the tick.
- Factions, families, settlements, and new conflict verbs, except as
  later consumers of directed bonds.
- A general event bus.
