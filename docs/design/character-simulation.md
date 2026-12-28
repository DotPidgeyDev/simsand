# Character Simulation Design

**Status:** Core mechanics implemented through Milestone 18; this document remains the design intent. See `docs/roadmap/milestones.md` and `docs/architecture/simulation.md` for what ships today. A thin loneliness walk is live. A full belonging need, gender, combat traits, and directed bonds remain later work.

## 1. Purpose

Characters should feel like individuals with needs, dispositions,
skills, relationships and ambitions. They should make plausible
decisions based on what they know and can actually do.

The design should produce emergent behaviour without requiring an LLM to
decide every action.

## 2. Character data categories

  -----------------------------------------------------------------------
  Category                            Examples
  ----------------------------------- -----------------------------------
  Identity                            Stable ID, name, race/species,
                                      appearance

  Personality                         Aggression, sociability, greed,
                                      ambition, loyalty, curiosity,
                                      courage, honesty, industriousness,
                                      empathy

  Attributes                          Strength, dexterity, intelligence,
                                      wisdom, constitution, perception,
                                      charisma

  Background                          Family, upbringing, wealth, former
                                      occupation, life experience

  Needs                               Hunger, thirst, fatigue, safety,
                                      social interaction, wealth, status,
                                      belonging, purpose

  Skills                              Farming, hunting, crafting, combat,
                                      trading

  Inventory                           Items, equipment, currency

  Relationships                       Friends, family, rivals, enemies

  Memories                            Significant experiences and
                                      interactions

  Goals                               Wealth, revenge, family,
                                      leadership, exploration, belonging
  -----------------------------------------------------------------------

Personality and attributes are distinct. Personality influences
preferences; attributes and skills influence capability and outcomes.

## 3. Utility-based decision making

At decision points, a character evaluates actions available in its
current context.

A conceptual score may combine:

-   Base action utility.
-   Need pressure.
-   Personality modifiers.
-   Long-term goal relevance.
-   Skills and attributes.
-   Environmental conditions.
-   Available resources.
-   Relationship context.
-   Witnesses and social consequences.
-   Risk and expected reward.
-   Cooldowns and recent failures.

This is a design model, not a finalized mathematical formula. Keep the
scoring implementation inspectable and testable.

## 4. Action lifecycle

Actions should have an explicit lifecycle:

``` text
Available
   |
Evaluated
   |
Selected
   |
In progress
   |----> Completed
   |----> Failed
   |----> Interrupted
```

An action definition should specify prerequisites, target requirements,
expected duration, effects, failure conditions and interruption rules.

Commitment is important. Characters should not abandon work every tick
because another action's utility changed slightly.

## 5. Avoiding pathological behaviour

Plan for:

-   Action oscillation: repeatedly switching between work, food and
    rest.
-   Impossible actions: attempting tasks without the required skill,
    item or access.
-   Movement loops: repeatedly navigating toward unreachable targets.
-   Identical behaviour: all characters choosing the same action.
-   Goal abandonment: immediate needs permanently suppressing long-term
    ambitions.
-   Stale targets: continuing actions after a target disappears.

Mitigations:

-   Minimum commitment durations.
-   Interrupt priorities.
-   Cooldowns and failure memory.
-   Explicit prerequisites.
-   Reachability checks.
-   Goal persistence.
-   Controlled seeded randomness.
-   Useful decision logs and inspector tools.

## 6. Immediate needs and long-term goals

Needs create immediate pressure. Goals provide continuity and direction.

Examples of goals:

-   Become wealthy.
-   Start a family.
-   Gain political influence.
-   Seek revenge.
-   Explore unknown territory.
-   Become a respected craftsperson.
-   Protect a settlement.

Goals should influence action evaluation but remain achievable only
through actual world opportunities and character capabilities.

## 7. Knowledge and capability

Characters should not act on information they could not reasonably
possess. A character should not select a trade opportunity, target or
resource it does not know about unless the relevant system explicitly
provides discovery.

Separate:

-   What exists in the world.
-   What a character knows.
-   What a character can reach.
-   What a character is capable of doing.

## 8. Relationships and memories

Use sparse relationship records rather than an all-pairs character
matrix. Create or update relationships when meaningful interactions
occur. Milestone 17 stores one shared pair record. Directed bonds, intents,
and listener replies are Milestone 21, briefed in
`docs/roadmap/notes/social-architecture.md`.

Memories should capture consequential events rather than every ordinary
movement or tick. Possible memory fields include event, participants,
location, time, emotional significance and confidence/relevance.

A memory can influence later decisions, relationship changes and
character summaries.

## 9. Backgrounds and variation

Backgrounds should influence initial circumstances, skills,
relationships, resources and opportunities. They should not dictate a
fixed storyline.

Use seeded generation so the same world seed and configuration can
reproduce initial character generation.

## 10. LLM use

Do not use LLMs in the critical per-tick decision loop.

Possible later uses:

-   Dialogue based on known character state.
-   Biographies grounded in recorded history.
-   Summaries of actual memories and events.
-   Natural-language descriptions of factions and settlements.

Generated text must not create authoritative facts. Any factual claim
should be grounded in simulation state or recorded events.

## 11. Initial implementation boundary

Milestone 01 stored only identity, position, velocity and appearance.
Milestone 02 adds the character profile: a seeded name, the seven
attributes, the ten personality traits, hunger, thirst and fatigue, and
a lifecycle of alive or dead. Fatigue rises while the character walks or
labours and recovers while they rest; constitution sets the rate. Each
meal, drink or rest continues until that need is fully met. Hunger and
thirst start to matter again above 0.3. Rest follows the day clock:
fatigue must reach 0.8 by day and 0.3 at night. Hunger and thirst
rise over time, and the world feeds or waters a character once that need
is pressing. Age increases while a character is alive, and constitution
sets when that life ends. A character chooses idle, move, eat, rest,
drink, work, greet, comfort, keep, confide or bluff from those needs, curiosity, industriousness, sociability, empathy, loyalty and honesty, and keeps the choice until
it is finished, it fails, or a need becomes urgent. A drink happens only while
they are standing on water; until then a thirsty character walks toward
the nearest water on a route shared by the map. A meal or a rest happens
on land, and they leave toward the nearest land once they have drunk,
unless they are crossing the water on the way to someone or to labour.
They walk around rock, and do not start either walk when there is no way through.
A drink with no water to reach is recorded as failed, and a meal or rest
already underway in the water ends as a failure. While every need is quiet and
work outranks idle and move they walk to the nearest camp and work there until
a need rises past 0.3. A completed visit adds one goods to that character's inventory. An interrupted visit does not.
A character who is holding goods can give one to a neighbour they have
already met. Greed scores against that gift. Each character has a
profession that orders work, gather and craft: a worker works, then
crafts, then gathers; a gatherer gathers, then crafts, then works; a
crafter crafts, then gathers, then works. Craft needs material in hand.
They take the first of those that can happen where they stand or at a
camp or pile they can reach, and walk there whatever is nearer. Standing
on a pile, they can gather one unit when that visit ends. A pile that
runs out returns to stock 3 on that tile after 90 seconds, and until
then it is not a place to walk. Crafting at a camp turns one material
into one food.
Holding that food while hungry spends one and satisfies hunger. A meal with no food is unchanged. A greedy character pays
two goods for one food from someone they have already met. A generous
character gives the goods away instead.
Sociability is read by greet. Empathy is read by comfort, which starts
beside a neighbour whose hunger, thirst or fatigue is above 0.3 and
continues until that need recovers. Loyalty is read by keep, which
starts only beside someone already met. Honesty is read by confide and
bluff, which state or understate the speaker's own needs to someone
already met. Aggression and courage wait for conflict.
Greed is read by give. Empathy is also read by bring: a character
holding food carries one to someone they have met who is hungry and has
none, walking across the map if they must. Ambition sends a character on a small quest, or on an expedition they
return from with a tale. A journey left in an older save still walks
to a distant camp.
Ten completed visits at their own job make a character skilled, and
that job then yields twice. Five productive visits at another profession's
job change the character to that profession and reset their practice.
Relationships exist as sparse records written when a greet or a comfort
completes. The first greeting and the first comfort are each one memory
that points at that log event.
