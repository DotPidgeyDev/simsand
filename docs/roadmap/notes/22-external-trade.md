# Milestone 22 notes — Village specialization and external trade

**Written:** 2026-12-28, closing Milestone 18  
**Use when:** opening or extending village specialization and external trade

## Intent

A village uses the resources its seed gives it. Villagers gather several
low-tier resources, craft them into higher-tier goods, and trade those goods
for items the village lacks.

- A seed with abundant metal and water but little food can craft metal goods
  and trade them for food.
- A seed with abundant food and water but few crafting resources can trade
  surplus food or water for wood and metal, craft those into useful items,
  and sell the products.

The external market appears as a trader who visits each day at a specific
point. The trader has an inventory. Villagers trade items they crafted, or
trade through communal storage.

The first slice is thin: the trader arrives wanting a certain amount of
certain items, trades, and leaves. Buying and selling do not change the trade
ratios. A later dynamic market responds to supply and demand, stays consistent
across simulations, and lets instances trade with each other.

## Extending Milestone 18

Milestone 18 closed on save format **42**. Its contract is locked by the
Milestone 18 group in `packages/simulation/src/regression.test.ts`.

| Milestone 18 | Reuse | What the new milestone adds |
| --- | --- | --- |
| Sparse inventories of goods, material, and food; `grantItem`, `transferItem`, `spendItem`, `buyFood` | Keep positive integer stacks and atomic exchanges | Append raw resources and crafted goods; define recipes as data |
| Renewable piles, currently one generic material | Keep finite stock and timed renewal | Seed-dependent abundance of several resources |
| `stackRoute` finds the nearest reachable holder of a named item | Reuse for villagers seeking a specific input | Routes to the trader and to communal storage |
| Buy pays 2 goods for 1 food from a known living neighbour | Keep local buy, give, and bring | Fixed-ratio barter with a visiting trader |
| Professions order labour; own-job practice doubles yield; five productive visits at another job change profession | Let local resources influence which jobs villagers do | Crafting chains that give professions a village-specific purpose |
| Loot, burn, decay, and burial share one corpse-inventory rule | Extend the same rule to every new item | Account for trader and communal storage holdings |
| `economyViolations`, inspection, log, and chronicle | Keep checking and recording item movement | Record trader arrival, exchanges, and departure as explicit imports and exports |

### Where the current code will get in the way

- Work, gather, and craft use fixed constants in
  `packages/simulation/src/economy/inventory.ts`: a camp visit yields goods,
  and one material crafts one food. New recipes need a data definition.
- `nearestNodeTile` routes to the nearest pile regardless of what the
  villager wants. Several resource types need routing to a specific resource.
- `stackRoute` only finds character entities. A trader and communal storage
  need either character entities or their own holder records.
- `lootRoute` searches every item in `ITEM_IDS`, so its cost grows with the
  catalog. Loot takes the first catalog item still on the body.
- Quest caches and small quests draw rewards from `ITEM_IDS`. Expedition
  rewards are explicit stacks in `packages/shared/src/expeditions/catalog.ts`.
  Appending items would change cache and small-quest rewards unless they get
  an explicit reward list. Existing expedition payouts stay as written.
- Profession change counts work, gather, and craft by action. Multiple
  recipes under one craft action must still map to a profession.
- Free `eat` feeds hungry villagers, and villagers drink directly from water.
  Imported food and exported water need a distinct benefit to matter.

## Implementation steps

1. **Assess and define.** Measure the Milestone 18 baseline. Define a small
   set of raw resources, two- or three-step recipes, and what each crafted
   item is used for.
2. **Seeded resources.** Generate villages with different abundances, such as
   metal-rich, food-rich, and mixed. Use a separate random salt so existing
   terrain stays stable.
3. **Thin visiting trader.** Once a day, during daylight, a visible trader
   arrives at a fixed reachable point with limited stock and limited demand.
   Villagers trade from personal inventories at fixed integer ratios. The
   trader leaves at the end of the visit or when it can no longer trade.
4. **Communal storage.** Villagers keep a personal reserve and deposit
   surplus. Define who may withdraw and whether a villager trades with the
   trader on behalf of storage.
5. **Local uses and sinks.** Give crafted goods a local use, such as tools
   that wear out, and add spoilage or consumption for surplus.
6. **Varied traders.** Different traders want different goods on different
   days, still at fixed ratios.
7. **Dynamic market.** Update prices periodically from supply and demand,
   consistently across simulations.
8. **Trade between instances.** Let traders carry goods between simulated
   worlds through recorded transfers.

Steps 1–4 complete the initial milestone. Steps 5–8 can be split into later
milestones when the first slice is measured. Do not add saved fields or stubs
for the dynamic market before a system reads them.

## Expected emergent behaviour

- Villages develop different profession mixes and exports from their seeds.
- Greedy villagers reach the trader early; loyal or empathetic villagers
  contribute to communal storage or share with neighbours.
- Villagers choose between keeping a useful crafted item and selling it.
- The daily visit becomes a place where villagers meet.
- Losing a skilled crafter interrupts a production chain until another
  villager takes up that work.

## Potential pitfalls

- **Weak demand.** If traded items duplicate free food or water, villagers
  will rarely trade. Give new items distinct uses. Any change to needs or
  free eating belongs to Feedback / Milestone 20.
- **Accumulation.** Without sinks, inventories and storage grow forever and
  production loses meaning.
- **Arbitrage and remainders.** A loop that buys, resells, or crafts without
  meaningful labour can create unlimited value. Use integer ratios and define
  what happens to leftover units.
- **Barter mismatch.** A villager may offer what the trader wants after the
  trader has sold out of what the villager needs.
- **Unfair access.** The first villagers to arrive can exhaust the trader.
  Consider a per-villager limit if this dominates.
- **Communal ownership.** Unclear deposit and withdrawal rules allow hoarding
  or empty the store. Each item must have one owner or location.
- **Crowding and timing.** If every villager visits at once, labour stops.
  Only villagers with a useful trade should go. Schedule visits in daylight
  and keep needs and burial delivery ahead of trading.
- **Profession churn.** Villagers may all switch to the most profitable job,
  or oscillate between professions because normal secondary work counts
  toward another profession.
- **Unviable seeds.** A seed with no usable export, or a missed visit, should
  cause hardship without immediately destroying the village.
- **Loss of local trade.** An outside trader with consistently better terms
  can replace buying, giving, and bringing between villagers.
- **Performance.** More items increase route searches and inventory work.
  Keep the 10 ms budget for 1,000 entities.
- **Persistence and accounting.** Save the trader mid-visit, its remaining
  stock and demand, and communal storage. Upgrade older saves. Record imports
  and exports so item accounting remains explainable.
- **Dynamic price instability.** Fast price changes can oscillate. Update
  slowly, bound prices, and keep a spread between buying and selling.
- **Cross-instance consistency.** Worlds can pause, run at different speeds,
  or restore old saves. Transfers need unique IDs, one-time delivery, and a
  policy for restored saves to prevent duplicated or lost goods. Network
  results must enter the simulation through recorded commands or events.

## Persistence, inspection, and tests

- Save format is **42** at the close of Milestone 18. New saved state needs a
  new version, an upgrade from 42, and server validation in
  `apps/server/src/world-store.ts`.
- `ITEM_IDS`, `ACTION_IDS`, `TERRAIN_TYPES`, and `SIMULATION_LOG_TYPES` are
  append-only. Each new action also needs a saved cooldown.
- Existing saved maps keep their terrain. If a market point is terrain, add
  it only where an older map lacks one.
- Inspection should show the trader's stock and remaining demand, and the
  contents of communal storage.
- Test at least a metal-rich seed and a food-rich seed over several days.
  Check that their production differs, local trade still occurs, and
  `economyViolations` stays empty.
