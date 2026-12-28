import type { AgeBand, InventoryStack, PersonalityTrait, ProfessionId } from '../index.js';

// ============================================================================
// EXPEDITION CATALOG
// This is the only file to edit when adding an expedition.
// Append a new entry to EXPEDITION_CATALOG with a unique key.
// Keep existing expedition and tale IDs: saved worlds store them.
//
// - difficulty: 'easy', 'medium' or 'hard' (rules are below).
// - purpose: follows "left the village on a hard expedition".
// - profession: 'worker', 'gatherer' or 'crafter'.
// - traits: two personality traits that favour this expedition.
// - rewards: one or two distinct items ('goods', 'material', 'food').
// - requires (optional): expedition id this villager must already have
//     succeeded. A success unlocks the follow-on only for that villager.
//     Their next departure takes it before any other expedition. A failure
//     leaves it required, so they can try again. At most one expedition
//     may require a given id.
// - success / failure:
//     id: unique tale ID saved on return.
//     text: chronicle text following "returned after".
// - arrivalMessages (optional): speech bubbles, six words or fewer.
//     Each outcome may be a list of lines, or lists by age
//     (youth, adult, elder). An omitted or empty outcome uses
//     GENERAL_EXPEDITION_ARRIVAL_MESSAGES below.
//
// Example:
//
//   haunted_tower: {
//     name: 'The haunted tower',
//     purpose: 'to relight the haunted tower',
//     difficulty: 'medium',
//     profession: 'gatherer',
//     traits: ['courage', 'curiosity'],
//     rewards: [{ item: 'goods', quantity: 2 }, { item: 'food', quantity: 2 }],
//     success: { id: 'lantern_relit', text: 'relighting the lantern in the haunted tower' },
//     failure: { id: 'lantern_broken', text: 'dropping the lantern on the tower stairs' },
//     arrivalMessages: {
//       success: ['The tower shines again!'],
//       failure: { youth: ['The lantern is broken!'], elder: ['Darkness keeps that tower.'] },
//     },
//   },
// ============================================================================

// Append only. Saved expeditions store these names.
export const EXPEDITION_DIFFICULTIES = ['easy', 'medium', 'hard'] as const;

export type ExpeditionDifficulty = (typeof EXPEDITION_DIFFICULTIES)[number];

export const EXPEDITION_OUTCOMES = ['success', 'failure'] as const;

export type ExpeditionOutcome = (typeof EXPEDITION_OUTCOMES)[number];

export interface ExpeditionDifficultyRules {
  successChance: number;
  renown: number;
  minSeconds: number;
  maxSeconds: number;
  // Share of each carried stack lost on failure.
  failureLoss: number;
}

export const EXPEDITION_DIFFICULTY_RULES: Record<ExpeditionDifficulty, ExpeditionDifficultyRules> = {
  easy: { successChance: 0.8, renown: 1, minSeconds: 300, maxSeconds: 400, failureLoss: 0.25 },
  medium: { successChance: 0.5, renown: 2, minSeconds: 400, maxSeconds: 500, failureLoss: 0.5 },
  hard: { successChance: 0.25, renown: 3, minSeconds: 500, maxSeconds: 600, failureLoss: 1 },
};

// A list applies to every age. Age-specific lists may name only some ages.
export type ExpeditionArrivalLines =
  | readonly string[]
  | Partial<Record<AgeBand, readonly string[]>>;

export type ExpeditionArrivalMessages = Partial<Record<ExpeditionOutcome, ExpeditionArrivalLines>>;

export interface ExpeditionCatalogEntry {
  name: string;
  purpose: string;
  difficulty: ExpeditionDifficulty;
  profession: ProfessionId;
  traits: readonly [PersonalityTrait, PersonalityTrait];
  rewards: readonly [InventoryStack] | readonly [InventoryStack, InventoryStack];
  // Earlier expedition this villager must have succeeded. Missing when the
  // expedition is open from the start.
  requires?: string;
  success: { id: string; text: string };
  failure: { id: string; text: string };
  arrivalMessages?: ExpeditionArrivalMessages;
}

// Preserves the literal IDs while checking every entry.
function defineExpeditions<const T extends Record<string, ExpeditionCatalogEntry>>(catalog: T): T {
  return catalog;
}

export const EXPEDITION_CATALOG = defineExpeditions({
  // Easy
  witch_cat: {
    name: "The witch's black cat",
    purpose: "to find the witch's black cat",
    difficulty: 'easy',
    profession: 'gatherer',
    traits: ['empathy', 'curiosity'],
    rewards: [{ item: 'goods', quantity: 1 }, { item: 'material', quantity: 1 }],
    success: { id: 'witch_cat_found', text: "finding the witch's black cat and carrying it home" },
    failure: { id: 'witch_cat_lost', text: "failing to find the local witch's black cat" },
  },

  marsh_toll: {
    name: 'The marsh toll',
    purpose: 'to bargain down the marsh toll',
    difficulty: 'easy',
    profession: 'crafter',
    traits: ['sociability', 'honesty'],
    rewards: [{ item: 'goods', quantity: 2 }],
    success: { id: 'toll_lowered', text: 'bargaining the marsh toll down for the village' },
    failure: { id: 'false_map', text: 'following a false map into the salt marsh' },
  },

  millers: {
    name: 'Helping the millers',
    purpose: 'to help the millers',
    difficulty: 'easy',
    profession: 'worker',
    traits: ['empathy', 'loyalty'],
    rewards: [{ item: 'food', quantity: 1 }, { item: 'goods', quantity: 1 }],
    success: { id: 'child_pulled', text: "pulling the miller's child from the weir" },
    failure: { id: 'feud_unsettled', text: 'failing to settle the millers\' feud' },
  },

  winter_grain: {
    name: 'Winter grain',
    purpose: 'to secure the winter grain',
    difficulty: 'easy',
    profession: 'gatherer',
    traits: ['industriousness', 'empathy'],
    rewards: [{ item: 'food', quantity: 2 }],
    success: { id: 'granary_saved', text: 'putting out the fire in the abbey granary' },
    failure: { id: 'grain_missed', text: 'coming home without the promised winter grain' },
  },

  river_crossing: {
    name: 'The river crossing',
    purpose: 'to open the river crossing',
    difficulty: 'easy',
    profession: 'worker',
    traits: ['sociability', 'courage'],
    rewards: [{ item: 'material', quantity: 2 }],
    success: { id: 'ford_opened', text: 'breaking the watch on the river ford' },
    failure: { id: 'ferry_refused', text: 'being refused passage by the ferry keeper' },
  },

  // Medium
  abbey_relic: {
    name: 'The abbey relic',
    purpose: "to recover the abbey's relic",
    difficulty: 'medium',
    profession: 'crafter',
    traits: ['loyalty', 'honesty'],
    rewards: [{ item: 'goods', quantity: 3 }, { item: 'material', quantity: 1 }],
    success: { id: 'relic_returned', text: "bringing the abbey's stolen relic home" },
    failure: { id: 'relic_outbid', text: 'being outbid for the relic in the market town' },
  },

  old_mine: {
    name: 'The old mine',
    purpose: 'to map the old mine',
    difficulty: 'medium',
    profession: 'gatherer',
    traits: ['curiosity', 'industriousness'],
    rewards: [{ item: 'material', quantity: 4 }],
    success: { id: 'mine_mapped', text: 'mapping the old mine the surveyors had lost' },
    failure: { id: 'mine_collapsed', text: 'finding the old mine collapsed and empty' },
  },

  collapsed_shaft: {
    name: 'The collapsed shaft',
    purpose: 'to open the collapsed shaft',
    difficulty: 'medium',
    profession: 'gatherer',
    traits: ['industriousness', 'courage'],
    rewards: [{ item: 'material', quantity: 3 }, { item: 'goods', quantity: 1 }],
    requires: 'old_mine',
    success: { id: 'shaft_opened', text: 'opening the collapsed shaft the old mine map revealed' },
    failure: { id: 'shaft_flooded', text: 'finding the collapsed shaft flooded and impassable' },
  },

  south_blight: {
    name: 'The south fields blight',
    purpose: 'to lift the blight from the south fields',
    difficulty: 'medium',
    profession: 'crafter',
    traits: ['industriousness', 'empathy'],
    rewards: [{ item: 'food', quantity: 3 }, { item: 'material', quantity: 1 }],
    success: { id: 'blight_lifted', text: 'lifting the blight from the south fields' },
    failure: { id: 'blight_held', text: 'failing to lift the blight from the south fields' },
  },

  cart_escort: {
    name: 'The escort cart',
    purpose: 'to escort a cart',
    difficulty: 'medium',
    profession: 'worker',
    traits: ['loyalty', 'greed'],
    rewards: [{ item: 'goods', quantity: 3 }, { item: 'food', quantity: 1 }],
    success: { id: 'tax_cart_escorted', text: 'escorting the tax cart through the bandit wood' },
    failure: { id: 'cart_lost', text: 'losing the escort cart in the flooded ford' },
  },

  pilgrimage: {
    name: 'The hill shrine',
    purpose: 'to guide pilgrims to the hill shrine',
    difficulty: 'medium',
    profession: 'gatherer',
    traits: ['empathy', 'sociability'],
    rewards: [{ item: 'food', quantity: 2 }, { item: 'goods', quantity: 2 }],
    success: { id: 'pilgrims_guided', text: 'guiding the lost pilgrims to the hill shrine' },
    failure: { id: 'shrine_emptied', text: 'arriving after the bandits had emptied the shrine' },
  },

  // Hard
  dragon: {
    name: 'The dragon hunt',
    purpose: 'to hunt the dragon',
    difficulty: 'hard',
    profession: 'worker',
    traits: ['courage', 'aggression'],
    rewards: [{ item: 'goods', quantity: 4 }, { item: 'material', quantity: 2 }],
    success: { id: 'dragon_slain', text: 'slaying the dragon that was harassing the local lord' },
    failure: { id: 'dragon_trail_lost', text: "losing the dragon's trail in the high passes" },
  },

  drowned_chapel: {
    name: 'The drowned chapel',
    purpose: "to recover the lord's signet",
    difficulty: 'hard',
    profession: 'crafter',
    traits: ['curiosity', 'loyalty'],
    rewards: [{ item: 'goods', quantity: 3 }, { item: 'material', quantity: 3 }],
    success: { id: 'signet_recovered', text: "recovering the lord's signet from the drowned chapel" },
    failure: { id: 'wrong_chapel', text: 'mistaking the wrong chapel for the drowned one' },
  },

  tourney: {
    name: 'The tourney',
    purpose: 'to compete in the tourney',
    difficulty: 'hard',
    profession: 'worker',
    traits: ['aggression', 'ambition'],
    rewards: [{ item: 'goods', quantity: 6 }],
    success: { id: 'tourney_won', text: 'winning the tourney purse for the village' },
    failure: { id: 'tourney_lost', text: 'losing the tourney bout on the first morning' },
  },

  mountain_pass: {
    name: 'The mountain pass',
    purpose: 'to reach the mountain pass',
    difficulty: 'hard',
    profession: 'gatherer',
    traits: ['curiosity', 'courage'],
    rewards: [{ item: 'material', quantity: 4 }, { item: 'food', quantity: 2 }],
    success: { id: 'pass_opened', text: 'bringing word that the mountain pass stands open' },
    failure: { id: 'gate_refused', text: 'being turned back at the lord\'s gate' },
  },

  mill_road: {
    name: 'The mill road',
    purpose: 'to secure the mill road',
    difficulty: 'hard',
    profession: 'crafter',
    traits: ['courage', 'loyalty'],
    rewards: [{ item: 'material', quantity: 3 }, { item: 'food', quantity: 3 }],
    success: { id: 'wolves_driven', text: 'driving the wolves from the mill road' },
    failure: { id: 'watch_late', text: 'arriving too late to warn the border watch' },
  },
});

// Spoken by returning villagers when their expedition has no specific
// arrival messages for that outcome and age. Keep each pool non-empty.
export const GENERAL_EXPEDITION_ARRIVAL_MESSAGES: Record<ExpeditionOutcome, Record<AgeBand, readonly string[]>> = {
  success: {
    youth: ['I did it!', 'Home, and victorious!', 'What a grand adventure!'],
    adult: ['Home with good fortune.', 'The road favoured me.', 'A journey well won.'],
    elder: ['Fortune brought me home.', 'A fine tale for home.', 'The old road was kind.'],
  },
  failure: {
    youth: ['That went all wrong!', 'I will try again!', 'What a dreadful journey!'],
    adult: ['The road turned against me.', 'A bitter journey home.', 'Fortune failed me today.'],
    elder: ['Even old roads betray us.', 'A hard lesson, this.', 'Not every road is kind.'],
  },
};
