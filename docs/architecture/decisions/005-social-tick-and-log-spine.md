# ADR 005: Social tick and log spine

**Status:** Accepted  
**Date:** 2026-12-25

## Context

Milestone 17 grew pairwise social state: valence, trust, beliefs, and a
few behaviour reads of those fields. Later social work will want
one-sided feelings, listener replies, refusal, groups, and conflict.

Those extensions can be built in two ways. One is a general event bus
that lets social handlers trigger each other inside a tick. The other
is to keep the fixed simulation tick and the log as the fact spine, and
change the social model that the tick runs.

The live loop already has a fixed order: lifecycle, actions, needs,
movement, quests. The log is the durable fact. Inspection, chronicle,
memories, quests, and saves read that fact. A Feedback decision already
rejected a general event bus in favour of one log vocabulary.

## Decision

Keep the authoritative tick and the simulation log as the social spine.

Do not introduce a general event bus for social control flow. A closed
interaction appends one log fact. Bonds, beliefs, memories, quests,
chronicle, and speech derive from that fact.

Milestone 21 is the scheduled pass that changes the model, after
Milestone 20. Change it in this order:

1. Directed bonds. One pair identity, with a separate view each way.
2. A social intent, separate from the need and labour action catalog.
3. A short interaction: actor, listener, verb, offered fact, and a
   listener response, resolved inside the tick.
4. Beliefs as claims with a speaker, a time, and a later confirmation
   or contradiction.
5. Gatherings stay world records. Attendance writes directed bonds.

The working brief is `docs/roadmap/notes/social-architecture.md`.

## Consequences

Positive:

- Tick order, cooldowns, saves, and the 10 ms budget stay inspectable.
- Asymmetry, replies, and later conflict have a place to live.
- Presentation and persistence keep reading one fact stream.

Costs:

- A later social milestone must migrate the shared pair record.
- New verbs still need catalog, save, and inspection updates. The
  intent layer reduces, and does not remove, that work.

## Alternatives

- **General event bus.** Rejected. Handlers firing inside a tick would
  blur order and authority. The log already records outcomes.
- **Keep the shared pair record and add fields.** Acceptable for small
  pairwise reads. Not enough for one-sided feelings or replies.
- **Rebuild during Milestone 17 close-out.** Rejected. Close-out locks
  the current contract. The rewrite is Milestone 21, after Milestone 20.

## Revisit conditions

Revisit if profiling shows the tick cannot resolve interactions within
budget, or if a later design needs social outcomes that the log cannot
represent as one fact.
