# World Director and Storytelling Design

**Status:** Initial implementation complete (Milestone 08); stream presentation refined in Milestone 10. Character expression (dialog/bubbles) completed in Milestone 13. Feedback shipped admin camera zoom/pan (`?streamer` / `?admin`) and arrival chronicle tiers (first refill notable; later and join-queue dramatic).

## 1. Purpose

The project needs to produce an engaging livestream, not merely a
technically correct simulation. The world director creates pressures and
opportunities; the storytelling layer identifies consequential outcomes
and presents them to the audience.

Neither layer should falsify simulation outcomes.

## 2. Three distinct responsibilities

### Simulation engine

Determines what actually happens:

-   Character decisions and actions.
-   Movement and interactions.
-   Economy and resource changes.
-   Relationships and conflict.
-   Injuries, death and settlement changes.

### World director

Introduces opportunities and pressures:

-   Disasters.
-   Monsters and wildlife threats.
-   Quests and discoveries.
-   Festivals and seasonal events.
-   Blessings and curses.
-   Artefacts and unusual resources.
-   Streamer interventions.

A director intervention is a command or world event with explicit
simulation consequences. It must not bypass the simulation's rules
without an intentionally designed mechanic.

### Storytelling and presentation

Detects and communicates actual events:

-   Chronicle entries.
-   Notifications.
-   Camera focus.
-   Character biographies.
-   Settlement and faction histories.
-   Recaps of events that happened while the streamer was away.

## 3. Event-driven storytelling

The storytelling layer consumes domain events and relevant state
changes. It may group related events into a larger story, but must
retain references to the underlying evidence.

For example, a settlement conflict could be summarized from recorded
thefts, accusations, injuries, faction changes and combat events. The
summary must not invent a motive or outcome unsupported by the world
state.

## 4. Event significance

Potential scoring dimensions:

-   Consequence severity.
-   Novelty.
-   Rarity.
-   Number of entities affected.
-   Long-term impact.
-   Viewer-character relevance.
-   Streamer intervention relevance.
-   Relationship or goal significance.

Scoring should determine presentation priority, not alter the underlying
simulation.

## 5. Presentation tiers

  Tier          Treatment
  ------------- -------------------------------------------------
  Minor         Stored in chronicle or searchable history
  Notable       Appears in recent-event feed
  Significant   Notification or event panel
  Dramatic      Camera focus and expanded presentation
  Major         Featured story, recap or streamer-facing prompt

Avoid notifying the audience about every mundane action. Too many alerts
reduce the impact of genuinely important events.

## 6. Camera director

A future camera director can prioritize:

-   Combat and immediate danger.
-   Deaths and major injuries.
-   Important viewer-character events.
-   Settlement milestones.
-   Discoveries and rare events.
-   Streamer interventions.

The camera director controls presentation only. It must not pause,
accelerate or otherwise alter simulation state unless an explicit
separate command requests that behaviour.

## 7. Character attachment

Features that can encourage audience investment:

-   Follow a character.
-   Inspect their current activity and relationships.
-   View their history and biography.
-   See meaningful achievements and failures.
-   Receive recaps after being offline.
-   Observe descendants, inheritance and legacy where those mechanics
    exist.

Character summaries should be grounded in actual attributes,
relationships and recorded events.

## 8. Streamer interventions

The streamer acts as a god-like participant, but interventions should
have defined rules:

-   Permission and validation.
-   Explicit target and parameters.
-   Cost, cooldown or limitation where appropriate.
-   Simulation consequences.
-   Audit record.
-   Feedback about the result.

Possible intervention categories include blessings, curses, weather
changes, disasters, quests, creatures, artefacts and festivals.

## 9. LLM-assisted narration

LLMs may later produce natural-language descriptions, dialogue,
biographies and recaps. They should receive grounded context and must
not write directly to authoritative simulation state.

Store the source event IDs or state references used to generate
important summaries. Generated narration is presentation, not evidence.

## 10. Initial implementation boundary

Typed domain events and the character log are in place. Milestone 08
scores completed greetings, comfort, keep, confide, bluff, gifts, and
trades into chronicle entries with short summaries. Each entry points
at the source `eventId`. Mundane `action.ended` rows stay out.

The tiers in section 5 are a shared rule. Notable entries reach the
browser's recent-events feed. Significant entries also pulse a ring
around the characters involved. Dramatic entries take camera focus:
blessings and curses are dramatic, bounties and gifts significant.

Streamers and the world director use the same four interventions. The
director lives in `packages/simulation/src/director` and only reacts to
recorded hardship and conduct: mercy, scarcity, kindness, and hubris.
Its reason is on the log event, so a summary says why ("…was blessed
for their kindness") without inventing a motive.

Death is the first dramatic event the simulation produces on its own.
The lifecycle system writes `character.died` with the cause, and the
summary names only that cause ("…died of old age"). A completed
burning rite (`character.burned`) is also dramatic so the camera turns
to the pyre; decay of an uncleared body stays notable.

Journeys are lifecycle facts too. Setting out and abandoning a journey
are minor and stay out of the feed. Arriving is notable, and the
encounter at the end is significant ("…found a cache of 3 food",
"…met a traveller who shared a meal"). An expedition return names the
tale saved on the fact ("…returned after slaying the dragon that was
harassing the local lord…") and the items recorded on that return.
A departure names the chosen expedition and its difficulty. Bringing food is a transfer, and
its summary says "brought" rather than "gave".

Do not invent a second event model for stream stories. Do not drive
ordinary AI from Twitch chat text.

## 11. Character expression (Milestone 13)

Speech bubbles and short greet gestures are a third, ephemeral view of
the same chronicle facts. The client picks a deterministic template line
from `expressionLineFor` (`eventId` hashes the choice). Social, give,
and burning-rite (`character.burned`) lines follow the speaker→listener
**age band** pair (youth / adult / elder on an ordered lifespan fraction
scale — cuts leave room for finer bands later). Trade and labour (work /
gather / craft / dine) lines are **profession-first**. A villager returning
from an expedition speaks a success or failure line. An expedition's
`arrivalMessages` in `packages/shared/src/expeditions/catalog.ts` take
precedence; otherwise the villager uses
`GENERAL_EXPEDITION_ARRIVAL_MESSAGES` from the same file, according to their
own age band. Other completed quests stay quiet. Labour stays on
`action.ended` as chronicle **minor** — bubble-only, sampled and
cooldown-throttled so the map is not spammed. Personality traits and
sprite looks do not colour speech; sprite `keeper` is a silhouette name
only.

Bubbles are not written to the ECS world, the durable log, or the save.
Voice: light fantasy, six words or fewer. Client chrome uses a 12px
simple serif on a cream pill while interactions stay neutral. When
conflict is mapped later, tinge conflict speech red — leave cream for
ordinary social and trade lines. Cap concurrent bubbles so a crowded
map stays readable. Inspection and docs treat bubbles as presentation
only.
