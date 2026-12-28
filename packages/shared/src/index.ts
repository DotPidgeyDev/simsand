import type { DayPhase } from './circadian.js';
import type { ExpeditionAssignment, ExpeditionHistory, ExpeditionPlan, ExpeditionReference, ExpeditionResult } from './expeditions.js';

export const PROJECT_NAME = 'simsand';

// Append only. Saved worlds store the name, so order is not load-bearing,
// but removing or renaming an entry invalidates existing saves.
export const SPRITE_IDS = ['wanderer', 'scout', 'keeper'] as const;

export type SpriteId = (typeof SPRITE_IDS)[number];

// Append only. Saved worlds store the name. A profession is the order in
// which a character takes up labour.
export const PROFESSION_IDS = ['worker', 'gatherer', 'crafter'] as const;

export type ProfessionId = (typeof PROFESSION_IDS)[number];

// Ordered life-stage scale for presentation. Cuts live with expression so
// finer bands can be inserted later without a second age model.
export const AGE_BANDS = ['youth', 'adult', 'elder'] as const;

export type AgeBand = (typeof AGE_BANDS)[number];

export interface EntitySnapshot {
  id: string;
  x: number;
  y: number;
  color: number;
  sprite: SpriteId;
  // Display name from the character profile.
  name: string;
  profession: ProfessionId;
  // Current utility action.
  action: ActionId;
  resting: boolean;
  eating: boolean;
  drinking: boolean;
  working: boolean;
  lifecycle: LifecycleState;
  // Sparse stacks this character holds. Empty when they hold nothing.
  inventory: InventoryStack[];
  // Where their current walk is headed: a need, a person, a worksite or a
  // quest. Null when they are not walking anywhere in particular. A debug
  // view; the stream leaves it hidden.
  destination: { x: number; y: number } | null;
  // Server-issued viewer id when a viewer owns this character.
  viewerId: string | null;
  // Seeded personality (behaviour / inspect). Speech bubbles do not read it.
  personality: CharacterPersonality;
  // Coarse life stage for expression. Changes only when a band boundary is crossed.
  ageBand: AgeBand;
}

// A tile's terrain is stored as its index in this list, so entries may be
// appended but never reordered or removed.
export const TERRAIN_TYPES = ['grass', 'dirt', 'water', 'rock', 'camp', 'shelter', 'burial'] as const;

export type TerrainType = (typeof TERRAIN_TYPES)[number];

export interface WorldMapData {
  width: number;
  height: number;
  // Row-major indices into TERRAIN_TYPES: tile (x, y) is tiles[y * width + x].
  tiles: number[];
}

export interface WorldSnapshot {
  tick: number;
  elapsedSeconds: number;
  map: WorldMapData;
  entities: EntitySnapshot[];
  // Live piles on the map. A tile with nothing is absent from this list.
  nodes: ResourceNode[];
  // Depleted pile sites waiting to return. A bounty works on these too.
  returning: Array<{ x: number; y: number }>;
  // Sleep-building tiles (shelter terrain). Static for a generated map.
  shelters: Array<{ x: number; y: number }>;
}

export interface WorldDelta {
  tick: number;
  // World time, so a client can follow the day without waiting for a snapshot.
  elapsedSeconds: number;
  entities: EntitySnapshot[];
  removed: string[];
  // Present when any pile changed. Replaces the full cached list.
  nodes?: ResourceNode[];
  // Present when any waiting site changed. Replaces the full cached list.
  returning?: Array<{ x: number; y: number }>;
}

export const PERSISTED_WORLD_VERSION = 43;

// Server-issued viewer ids. A platform user id is not one of these.
export const VIEWER_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;

// Append only. Platform adapters map external accounts into these ids.
export const PLATFORM_IDS = ['twitch'] as const;

export type PlatformId = (typeof PLATFORM_IDS)[number];

// Viewer and platform-identity accounts share these statuses.
export const ACCOUNT_STATUSES = ['active', 'banned'] as const;

export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export interface PlatformIdentityRecord {
  platform: PlatformId;
  platformUserId: string;
  viewerId: string;
  platformUsername: string;
  linkedAt: string;
  status: AccountStatus;
}

// What every platform adapter must produce before the command processor runs.
export interface NormalizedChatMessage {
  platform: PlatformId;
  platformUserId: string;
  platformUsername: string;
  displayName: string;
  messageId: string;
  text: string;
  receivedAt: number;
}

// Append only. Saved inventories store the name.
export const ITEM_IDS = ['goods', 'material', 'food'] as const;

export type ItemId = (typeof ITEM_IDS)[number];

// One kind of item held by one character. A holder with nothing has no record.
export interface InventoryStack {
  item: ItemId;
  quantity: number;
}

export interface InventoryRecord {
  holderId: string;
  stacks: InventoryStack[];
}

// A finite pile on one tile. Absent once the quantity is gone.
export interface ResourceNode {
  x: number;
  y: number;
  item: ItemId;
  quantity: number;
}

// A pile that reached zero. It is not a node until renewsAt, so the live
// pile map stays positive quantities only.
export interface PileReturn {
  x: number;
  y: number;
  renewsAt: number;
}

export const ATTRIBUTE_NAMES = [
  'strength',
  'dexterity',
  'intelligence',
  'wisdom',
  'constitution',
  'perception',
  'charisma',
] as const;

export type AttributeName = (typeof ATTRIBUTE_NAMES)[number];

export type CharacterAttributes = Record<AttributeName, number>;

export const ATTRIBUTE_MIN = 1;
export const ATTRIBUTE_MAX = 10;

export const PERSONALITY_TRAITS = [
  'aggression',
  'sociability',
  'greed',
  'ambition',
  'loyalty',
  'curiosity',
  'courage',
  'honesty',
  'industriousness',
  'empathy',
] as const;

export type PersonalityTrait = (typeof PERSONALITY_TRAITS)[number];

// Each trait is 0 to 1. A higher value means more of that trait.
export type CharacterPersonality = Record<PersonalityTrait, number>;

// 0 is satisfied and 1 is critical. Only the needs that drive the next
// behaviours exist so far.
export const BASIC_NEEDS = ['hunger', 'thirst', 'fatigue'] as const;

export type BasicNeed = (typeof BASIC_NEEDS)[number];

export type CharacterNeeds = Record<BasicNeed, number>;

// Append only. Saved worlds store the name.
export const ACTION_IDS = ['idle', 'move', 'eat', 'rest', 'drink', 'work', 'greet', 'comfort', 'keep', 'confide', 'bluff', 'give', 'gather', 'craft', 'dine', 'buy', 'bring', 'burn', 'loot', 'haul', 'bury'] as const;

export type ActionId = (typeof ACTION_IDS)[number];

export type ActionCooldowns = Record<ActionId, number>;

// Append only. Saved worlds store the name.
export const ACTION_OUTCOMES = ['completed', 'interrupted', 'failed'] as const;

export type ActionResult = (typeof ACTION_OUTCOMES)[number];

// How the previous action ended. Absent until one has ended.
export interface ActionEnding {
  action: ActionId;
  result: ActionResult;
}

// Append only. Stored events keep their type name.
export const SIMULATION_LOG_TYPES = [
  'action.ended', 'character.greeted', 'character.comforted', 'character.kept', 'character.confided', 'character.bluffed',
  'item.transferred', 'item.traded',
  'intervention.blessed', 'intervention.cursed', 'intervention.bounty', 'intervention.gifted',
  'character.died',
  'character.decayed',
  'quest.started', 'quest.completed', 'quest.abandoned', 'character.encountered',
  'character.arrived',
  'character.created',
  'character.removed',
  'director.configured',
  'character.burned',
  'character.hauled',
  'character.buried',
  'character.professionChanged',
] as const;

export type SimulationLogType = (typeof SIMULATION_LOG_TYPES)[number];

export const INTERVENTION_LOG_TYPES = [
  'intervention.blessed', 'intervention.cursed', 'intervention.bounty', 'intervention.gifted',
] as const satisfies readonly SimulationLogType[];

export type InterventionLogType = (typeof INTERVENTION_LOG_TYPES)[number];

// Facts the world records about a character outside any action or command.
export const LIFECYCLE_LOG_TYPES = [
  'character.died', 'character.decayed',
  'quest.started', 'quest.completed', 'quest.abandoned', 'character.encountered',
  'character.arrived',
  'character.created',
  'character.removed',
  'director.configured',
  'character.professionChanged',
] as const satisfies readonly SimulationLogType[];

export type LifecycleLogType = (typeof LIFECYCLE_LOG_TYPES)[number];

// Append only. Why a newcomer joined the world.
export const ARRIVAL_REASONS = ['population_floor', 'join_queue'] as const;

export type ArrivalReason = (typeof ARRIVAL_REASONS)[number];

export type ActionLogType = Exclude<SimulationLogType, InterventionLogType | LifecycleLogType>;

// Append only. Saved events keep the name.
export const DEATH_CAUSES = ['old_age'] as const;

export type DeathCause = (typeof DEATH_CAUSES)[number];

// Append only. Why a body left the world without an admin remove.
export const DECAY_CAUSES = ['decay'] as const;

export type DecayCause = (typeof DECAY_CAUSES)[number];

// Append only. Saved quests and events keep the name. A journey is a walk to
// a distant camp, kept so an older save can finish one. The small kinds are
// short local errands: greet someone not yet met, explore a camp or pile not
// yet used, visit someone not seen in a while. An expedition leaves the
// village for a stretch and comes back better or worse off.
export const QUEST_KINDS = ['journey', 'greet', 'explore', 'visit', 'expedition'] as const;

export type QuestKind = (typeof QUEST_KINDS)[number];

// The kinds a character can run as a small errand. An admin assigns one of
// these, and the world starts them under its own rules.
export const SMALL_QUEST_KINDS = ['greet', 'explore', 'visit'] as const satisfies readonly QuestKind[];

export type SmallQuestKind = (typeof SMALL_QUEST_KINDS)[number];

// The kinds an admin can assign: the small errands and the expedition.
export const ASSIGNABLE_QUEST_KINDS = [...SMALL_QUEST_KINDS, 'expedition'] as const satisfies readonly QuestKind[];

export type AssignableQuestKind = (typeof ASSIGNABLE_QUEST_KINDS)[number];

// Append only. A timed change to how a character meets the world. `blessed`
// raises the line where a need interrupts them and `burdened` lowers it.
// `shunned` cuts them off from friendly company. Saved with the world.
export const EFFECT_KINDS = ['blessed', 'burdened', 'shunned'] as const;

export type EffectKind = (typeof EFFECT_KINDS)[number];

export interface EffectRecord {
  characterId: string;
  kind: EffectKind;
  // Elapsed simulation seconds when it ends.
  until: number;
}

// Append only. How an expedition ended.
export const EXPEDITION_OUTCOMES = ['success', 'failure'] as const;

export type ExpeditionOutcome = (typeof EXPEDITION_OUTCOMES)[number];

// Append only. What the chronicle says happened while a villager was away.
// The id is saved on the return; the line is the clause after "returned after".
// Later, a tale can choose its own reward and difficulty.
export const EXPEDITION_TALES = {
  success: [
    'dragon_slain',
    'wolves_driven',
    'relic_returned',
    'ford_opened',
    'pilgrims_guided',
    'witch_cat_found',
    'granary_saved',
    'mine_mapped',
    'tax_cart_escorted',
    'signet_recovered',
    'blight_lifted',
    'pass_opened',
    'tourney_won',
    'toll_lowered',
    'child_pulled',
  ],
  failure: [
    'witch_cat_lost',
    'dragon_trail_lost',
    'shrine_emptied',
    'gate_refused',
    'false_map',
    'blight_held',
    'cart_lost',
    'relic_outbid',
    'mine_collapsed',
    'grain_missed',
    'wrong_chapel',
    'ferry_refused',
    'watch_late',
    'feud_unsettled',
    'tourney_lost',
  ],
} as const;

export type ExpeditionTale =
  | (typeof EXPEDITION_TALES.success)[number]
  | (typeof EXPEDITION_TALES.failure)[number];

export const EXPEDITION_TALE_LINES: Record<ExpeditionTale, string> = {
  dragon_slain: 'slaying the dragon that was harassing the local lord',
  wolves_driven: 'driving the wolves from the mill road',
  relic_returned: "bringing the abbey's stolen relic home",
  ford_opened: 'breaking the watch on the river ford',
  pilgrims_guided: 'guiding the lost pilgrims to the hill shrine',
  witch_cat_found: "finding the witch's black cat and carrying it home",
  granary_saved: 'putting out the fire in the abbey granary',
  mine_mapped: 'mapping the old mine the surveyors had lost',
  tax_cart_escorted: 'escorting the tax cart through the bandit wood',
  signet_recovered: "recovering the lord's signet from the drowned chapel",
  blight_lifted: 'lifting the blight from the south fields',
  pass_opened: 'bringing word that the mountain pass stands open',
  tourney_won: 'winning the tourney purse for the village',
  toll_lowered: 'bargaining the marsh toll down for the village',
  child_pulled: "pulling the miller's child from the weir",
  witch_cat_lost: "failing to find the local witch's black cat",
  dragon_trail_lost: "losing the dragon's trail in the high passes",
  shrine_emptied: 'arriving after the bandits had emptied the shrine',
  gate_refused: "being turned back at the lord's gate",
  false_map: 'following a false map into the salt marsh',
  blight_held: 'failing to lift the blight from the south fields',
  cart_lost: 'losing the escort cart in the flooded ford',
  relic_outbid: 'being outbid for the relic in the market town',
  mine_collapsed: 'finding the old mine collapsed and empty',
  grain_missed: 'coming home without the promised winter grain',
  wrong_chapel: 'mistaking the wrong chapel for the drowned one',
  ferry_refused: 'being refused passage by the ferry keeper',
  watch_late: 'arriving too late to warn the border watch',
  feud_unsettled: "failing to settle the millers' feud",
  tourney_lost: 'losing the tourney bout on the first morning',
};

// Append only. Why a quest ended without arriving. `target_lost` is a person
// who died or left, or a pile that is gone.
export const QUEST_ABANDON_REASONS = ['expired', 'died', 'target_lost'] as const;

export type QuestAbandonReason = (typeof QUEST_ABANDON_REASONS)[number];

// Append only. What a character meets at the end of a journey.
export const ENCOUNTER_KINDS = ['cache', 'traveller'] as const;

export type EncounterKind = (typeof ENCOUNTER_KINDS)[number];

// Append only. Thin group gatherings (Milestone 14 pyre). Deeper kinds wait
// for a later social pass.
export const GATHERING_KINDS = ['pyre'] as const;

export type GatheringKind = (typeof GATHERING_KINDS)[number];

// A world-scoped gathering under way. One pyre per corpse.
export interface GatheringRecord {
  gatheringId: string;
  kind: GatheringKind;
  // Body the pyre is for. Missing after the body is gone (closed on complete).
  focusId: string;
  x: number;
  y: number;
  hostId: string;
  startedAt: number;
}

// A quest under way. Its id is the id of the `quest.started` event. Times are
// elapsed simulation seconds.
export interface QuestRecord {
  questId: string;
  characterId: string;
  kind: QuestKind;
  // The destination tile. For a quest about a person, where they stood when
  // it began.
  x: number;
  y: number;
  // The person a greet or visit is about.
  targetId?: string;
  startedAt: number;
  expiresAt: number;
  // Chosen at departure. Missing on expeditions saved before Milestone 19,
  // which finish under the earlier rules.
  expedition?: ExpeditionPlan;
}

// How an action ended, and what it moved or claimed.
export interface ActionLogPayload {
  action: ActionId;
  result: ActionResult;
  initiator?: string;
  // What the speaker claimed about their own needs. Present on confide and
  // bluff. A bluff reports every need tied for the highest as satisfied.
  reportedNeeds?: CharacterNeeds;
  // Present on a transfer. One event records the item and the quantity.
  item?: ItemId;
  quantity?: number;
  // Goods paid for the item. Present on a trade.
  price?: number;
  // Living characters adjacent at a completed burn, including the host.
  attendees?: string[];
}

// Why the world director stepped in. Each is one director rule.
export const DIRECTOR_REASONS = ['mercy', 'scarcity', 'kindness', 'hubris'] as const;

export type DirectorReason = (typeof DIRECTOR_REASONS)[number];

// Live director settings as seen by inspection and the streamer panel.
// Startup env is the default; a configure command changes the running copy.
export interface DirectorConfig {
  enabled: boolean;
  rules: Record<DirectorReason, boolean>;
  checkSeconds: number;
  actSeconds: number;
  targetSeconds: number;
  mercyAfterSeconds: number;
  mercyRadius: number;
  kindnessWindowSeconds: number;
  kindnessActs: number;
  hoardMinItems: number;
  hoardFactor: number;
  scarcityBounty: number;
}

export type DirectorConfigureParams = {
  enabled?: boolean;
  rules?: Partial<Record<DirectorReason, boolean>>;
  checkSeconds?: number;
  actSeconds?: number;
  targetSeconds?: number;
  mercyAfterSeconds?: number;
  mercyRadius?: number;
  kindnessWindowSeconds?: number;
  kindnessActs?: number;
  hoardMinItems?: number;
  hoardFactor?: number;
  scarcityBounty?: number;
};

// Who asked for an intervention, and the director's reason when it was
// the director. The command receipt holds the rest.
interface InterventionCause {
  commandId: string;
  issuer: CommandIssuer;
  reason?: DirectorReason;
}

export interface InterventionLogPayloads {
  'intervention.blessed': InterventionCause & { target: string };
  'intervention.cursed': InterventionCause & { target: string; need: BasicNeed; level: number };
  'intervention.bounty': InterventionCause & { item: ItemId; quantity: number };
  'intervention.gifted': InterventionCause & { target: string; item: ItemId; quantity: number };
}

interface QuestCause {
  questId: string;
  kind: QuestKind;
  destination: { x: number; y: number };
  // The person a greet or visit is about.
  target?: string;
  // Who assigned it. Missing when the world started it.
  assignedBy?: CommandIssuer;
  // Present on the end of an expedition.
  outcome?: ExpeditionOutcome;
  // The tale chosen for that return. Missing on returns written before tales.
  tale?: ExpeditionTale;
  // The named expedition and its difficulty.
  expedition?: ExpeditionReference;
}

// What a small quest paid out on completion. Renown is their new total.
interface QuestReward {
  reward?: { item: ItemId; quantity: number };
  renown?: number;
}

export interface LifecycleLogPayloads {
  'character.professionChanged': { from: ProfessionId; to: ProfessionId };
  'character.died': { cause: DeathCause; ageSeconds: number };
  // Body removed after corpseSeconds. Any stacks still on it vanish with it.
  'character.decayed': { cause: DecayCause; ageSeconds: number; diedAt: number };
  'quest.started': QuestCause & { expiresAt: number; expeditionPlan?: ExpeditionPlan };
  'quest.completed': QuestCause & QuestReward & { expeditionResult?: ExpeditionResult };
  'quest.abandoned': QuestCause & { reason: QuestAbandonReason };
  // A cache names what was found. A traveller shares a meal and water.
  'character.encountered': { questId: string; encounter: EncounterKind; item?: ItemId; quantity?: number };
  // Living characters before the arrival, and the floor that was under them.
  'character.arrived': { reason: ArrivalReason; living: number; floor: number };
  // Admin/system spawn via character.create. Viewer intros use character.arrived.
  'character.created': { x: number; y: number; commandId: string; issuer: CommandIssuer };
  // Explicit character.remove (not death or decay).
  'character.removed': { commandId: string; issuer: CommandIssuer };
  // Resulting live settings after a configure command. Names nobody.
  'director.configured': { commandId: string; issuer: CommandIssuer; config: DirectorConfig };
}

interface LogEventBase<TType extends SimulationLogType, TPayload> {
  eventId: string;
  type: TType;
  tick: number;
  elapsedSeconds: number;
  // Characters the fact is about. Empty for a fact about a place, such as
  // a bounty pile.
  participants: string[];
  location: { x: number; y: number };
  payload: TPayload;
}

export type ActionLogEvent = LogEventBase<ActionLogType, ActionLogPayload>;

export type InterventionLogEvent = {
  [TType in InterventionLogType]: LogEventBase<TType, InterventionLogPayloads[TType]>;
}[InterventionLogType];

export type LifecycleLogEvent = {
  [TType in LifecycleLogType]: LogEventBase<TType, LifecycleLogPayloads[TType]>;
}[LifecycleLogType];

// One world fact, many participants. Character history is a query over
// this list, not a copy stored on each participant. The payload shape
// follows the type.
export type SimulationLogEvent = ActionLogEvent | InterventionLogEvent | LifecycleLogEvent;

// One page of the world-wide log, newest first. `before` is an event
// sequence, the N in `log-N`; the page holds only events older than it.
export interface LogQuery {
  before?: number;
  limit: number;
  types?: SimulationLogType[];
  participant?: string;
}

export function logSequence(eventId: string): number {
  const match = /^log-(\d+)$/.exec(eventId);

  return match ? Number(match[1]) : 0;
}

export function isInterventionLogEvent(event: SimulationLogEvent): event is InterventionLogEvent {
  return (INTERVENTION_LOG_TYPES as readonly string[]).includes(event.type);
}

export function isLifecycleLogEvent(event: SimulationLogEvent): event is LifecycleLogEvent {
  return (LIFECYCLE_LOG_TYPES as readonly string[]).includes(event.type);
}

export function isActionLogEvent(event: SimulationLogEvent): event is ActionLogEvent {
  return !isInterventionLogEvent(event) && !isLifecycleLogEvent(event);
}

// Presentation priority for a chronicle entry. Scoring chooses a tier; it
// does not change simulation outcomes. Append only.
export const CHRONICLE_TIERS = ['minor', 'notable', 'significant', 'dramatic', 'major'] as const;

export type ChronicleTier = (typeof CHRONICLE_TIERS)[number];

// The lowest tier each presentation channel shows. A feed lists recent
// entries, a notification draws attention to the characters involved, and
// camera focus is kept for dramatic events.
export const CHRONICLE_PRESENTATION = {
  feed: 'notable',
  notify: 'significant',
  focus: 'dramatic',
} as const satisfies Record<string, ChronicleTier>;

export function chronicleTierAtLeast(tier: ChronicleTier, minimum: ChronicleTier): boolean {
  return CHRONICLE_TIERS.indexOf(tier) >= CHRONICLE_TIERS.indexOf(minimum);
}

// A scored, abbreviated view of one SimulationLogEvent. Derived on read;
// not a second event store.
export interface ChronicleEntry {
  eventId: string;
  type: SimulationLogType;
  tick: number;
  elapsedSeconds: number;
  participants: string[];
  // Who acted when the log names an initiator (or the sole lifecycle subject).
  // Null for world-scoped events such as a bounty drop. Presentation only.
  speakerId: string | null;
  // Where it happened, in tiles. The camera focuses here.
  location: { x: number; y: number };
  score: number;
  tier: ChronicleTier;
  summary: string;
  // Set for labour `action.ended` facts so expression can key lines without
  // a second event model. Absent on social and lifecycle chronicle rows.
  action?: ActionId;
  // Set when an expedition returns, so the villager can speak of its outcome.
  expeditionOutcome?: ExpeditionOutcome;
  // Speech-bubble warmth from the pair. Absent when the fact is not between two people.
  tint?: 'warm' | 'cool';
}

// What one listener took from a confide or a believed bluff.
export interface BeliefRecord {
  listenerId: string;
  speakerId: string;
  needs: CharacterNeeds;
  eventId: string;
  tick: number;
}

export interface RelationshipRecord {
  a: string;
  b: string;
  meetings: number;
  lastEventId: string;
  lastTick: number;
  // How warm the pair is, from -1 to 1. A new pair starts at 0.
  valence: number;
  // How far the pair trusts each other, from 0 to 1. A new pair starts at 0.5.
  trust: number;
}

export interface CharacterRelationship {
  otherId: string;
  meetings: number;
  lastEventId: string;
  lastTick: number;
  valence: number;
  trust: number;
}

// Append only. Saved worlds store the name.
export const MEMORY_KINDS = ['greeting', 'comforting', 'keeping', 'confiding', 'bluffing', 'giving', 'trading', 'bringing'] as const;

export type MemoryKind = (typeof MEMORY_KINDS)[number];

// One recollection of a logged fact. Character memories are a query over
// participants, not a copy stored on each of them.
export interface MemoryRecord {
  memoryId: string;
  kind: MemoryKind;
  eventId: string;
  tick: number;
  participants: string[];
}

export const LIFECYCLE_STATES = ['alive', 'dead'] as const;

export type LifecycleState = (typeof LIFECYCLE_STATES)[number];

export interface CharacterProfile {
  name: string;
  attributes: CharacterAttributes;
  personality: CharacterPersonality;
  needs: CharacterNeeds;
  lifecycle: LifecycleState;
}

// Rates the needs system derives from attributes. Computed, not saved.
export interface DerivedStats {
  fatigueGainPerSecond: number;
  fatigueRecoveryPerSecond: number;
  lifespanSeconds: number;
}

export interface PersistedEntity extends CharacterProfile {
  id: string;
  x: number;
  y: number;
  velocityX: number;
  velocityY: number;
  color: number;
  sprite: SpriteId;
  // Seeded for a new character, then stored, so it can change later.
  profession: ProfessionId;
  // Completed visits at their profession's own job.
  practice: number;
  // Remembered so a save during the gap resumes the same recovery. The need
  // alone cannot say, because the same value occurs on the way up and down.
  resting: boolean;
  eating: boolean;
  drinking: boolean;
  working: boolean;
  // Seeded for a new character, then increased while they are alive.
  ageSeconds: number;
  // Elapsed simulation seconds when they died. Null while alive.
  diedAt: number | null;
  // The choice they are committed to, and how long they have held it.
  action: ActionId;
  actionSeconds: number;
  // Seconds before that action can be chosen again. Set when a need interrupts it.
  cooldowns: ActionCooldowns;
  // How the action before this one ended. Null until one has ended.
  outcome: ActionEnding | null;
  // Stable ID of the other character during a social action. Empty otherwise.
  actionTarget: string;
  // The server-issued viewer who owns this character. Null for an NPC.
  viewerId: string | null;
}

// Everything needed to resume the simulation. Unlike WorldSnapshot, which
// is shaped for rendering, this must include all authoritative state.
export interface OtherPracticeRecord {
  characterId: string;
  profession: ProfessionId;
  count: number;
}

export interface PersistedWorld {
  version: number;
  seed: number;
  tick: number;
  elapsedSeconds: number;
  fixedDeltaSeconds: number;
  map: WorldMapData;
  entities: PersistedEntity[];
  relationships: RelationshipRecord[];
  beliefs: BeliefRecord[];
  log: SimulationLogEvent[];
  memories: MemoryRecord[];
  inventories: InventoryRecord[];
  nodes: ResourceNode[];
  returning: PileReturn[];
  director: PersistedDirector;
  // Quests under way, at most one per character.
  quests: QuestRecord[];
  // When each character may set out again after their last quest ended.
  questCooldowns: Array<{ characterId: string; until: number }>;
  // Quests completed, by character. Only those with at least one appear.
  renown: Array<{ characterId: string; renown: number }>;
  // Camps and piles each character has done labour at, as tile indexes.
  usedSites: Array<{ characterId: string; tiles: number[] }>;
  // Timed effects still running.
  effects: EffectRecord[];
  // Open gatherings (pyres). Empty when none are under way.
  gatherings: GatheringRecord[];
  // Who sleeps on which shelter tile. Sites themselves regenerate from the map.
  shelterOccupancy: Array<{ x: number; y: number; characterId: string }>;
  // Who is carrying which body. Empty when nobody is hauling.
  hauling: Array<{ haulerId: string; corpseId: string }>;
  // Completed visits at another profession's job since the last change.
  otherPractice: OtherPracticeRecord[];
  // Returned expeditions, by character. Sparse.
  expeditionHistory: ExpeditionHistory[];
  population: PersistedPopulation;
  // FIFO of viewers waiting for a living slot under the population cap.
  joinQueue: JoinQueueEntry[];
  // Highest life index introduced for each viewer (sequential names).
  viewerLifeCounts: Array<{ viewerId: string; lifeIndex: number }>;
}

// What repopulation remembers. Times are elapsed simulation seconds.
export interface PersistedPopulation {
  // When the last newcomer arrived. Null before the first.
  lastArrivalAt: number | null;
}

// A viewer waiting to enter under the permanent living cap. FIFO.
export interface JoinQueueEntry {
  viewerId: string;
  // Base display name before Roman suffixes.
  displayName: string;
  // 1 = first life (no suffix), 2 = " II", …
  lifeIndex: number;
  enqueuedAt: number;
}

// What the world director remembers between checks. Times are elapsed
// simulation seconds.
export interface PersistedDirector {
  // When it last acted at all. Null before its first act.
  lastActAt: number | null;
  // When it last acted on each character.
  targeted: Array<{ characterId: string; at: number }>;
  // When each character became urgently hungry with no food to hand.
  hungrySince: Array<{ characterId: string; since: number }>;
  // How many items each character held when last cursed for hoarding.
  cursedHoldings: Array<{ characterId: string; total: number }>;
}

export const COMMAND_PROTOCOL_VERSION = 1;

export const COMMAND_SOURCES = ['admin', 'streamer', 'viewer', 'system'] as const;

export type CommandSource = (typeof COMMAND_SOURCES)[number];

// Derived by the server from an authenticated identity, never taken from
// the request itself.
export interface CommandIssuer {
  source: CommandSource;
  id: string;
}

export type CommandRequest =
  | {
      type: 'character.create';
      params: {
        characterId: string;
        x: number;
        y: number;
        velocityX?: number;
        velocityY?: number;
        color?: number;
      };
    }
  | {
      // Viewer-only: enqueue under the permanent living cap. Spawn happens later.
      type: 'viewer.join';
      params: { displayName: string };
    }
  | {
      // Drop a viewer from the join queue (ban, or admin clear).
      type: 'viewer.leaveQueue';
      params: { viewerId: string };
    }
  | {
      type: 'character.remove';
      params: { characterId: string };
    }
  | {
      // Admin/streamer demo: place a dead body on land (optional tile).
      type: 'character.spawnCorpse';
      params: { x?: number; y?: number };
    }
  | {
      // Admin/streamer demo: corpse beside a living host, force burn / pyre.
      type: 'rite.begin';
      params: Record<string, never>;
    }
  | {
      type: 'intervention.bless';
      params: { characterId: string };
    }
  | {
      type: 'intervention.curse';
      params: { characterId: string; need: BasicNeed };
    }
  | {
      // Adds material to a natural pile site: a tile with a pile, or one
      // whose pile is waiting to return.
      type: 'intervention.bounty';
      params: { x: number; y: number; quantity: number };
    }
  | {
      type: 'intervention.gift';
      params: { characterId: string; item: ItemId; quantity: number };
    }
  | {
      // Send a character on a small errand. Without a kind the world picks one
      // that can work for them.
      type: 'quest.assign';
      params: { characterId: string; kind?: AssignableQuestKind; expedition?: ExpeditionAssignment };
    }
  | {
      // Patch the running director. Omitted fields stay as they are. Startup
      // env is unchanged and becomes the default again on the next process.
      type: 'director.configure';
      params: DirectorConfigureParams;
    };

export type CommandType = CommandRequest['type'];

export const INTERVENTION_COMMAND_TYPES = [
  'intervention.bless', 'intervention.curse', 'intervention.bounty', 'intervention.gift',
] as const satisfies readonly CommandType[];

export type InterventionCommandType = (typeof INTERVENTION_COMMAND_TYPES)[number];

// Commands that steer a story beat without changing anyone's needs.
export const QUEST_COMMAND_TYPES = ['quest.assign'] as const satisfies readonly CommandType[];

export type SimulationCommand = CommandRequest & {
  commandId: string;
  issuer: CommandIssuer;
  submittedAt: number;
  // Set only by the world director inside the simulation. The gateway's
  // schema has no such field, so an outside caller cannot claim one.
  reason?: DirectorReason;
};

export const DOMAIN_EVENT_VERSION = 1;

interface DomainEventBase<TType extends string, TPayload> {
  eventId: string;
  type: TType;
  version: number;
  tick: number;
  elapsedSeconds: number;
  causedByCommandId?: string;
  payload: TPayload;
}

export type DomainEvent =
  // Thin receipts that point at the simulation log fact (create/remove/intervene).
  | DomainEventBase<'character.created', { logEventId: string }>
  | DomainEventBase<'character.removed', { logEventId: string }>
  | DomainEventBase<'viewer.queued', {
      viewerId: string;
      displayName: string;
      lifeIndex: number;
      // 1-based position in the FIFO queue after enqueue.
      position: number;
    }>
  | DomainEventBase<'viewer.left_queue', { viewerId: string }>
  | DomainEventBase<'intervention.applied', { logEventId: string; logType: InterventionLogType }>
  | DomainEventBase<'quest.assigned', { logEventId: string; questId: string; kind: QuestKind }>
  | DomainEventBase<'director.configured', { logEventId: string; config: DirectorConfig }>;

export type CommandRejectionReason =
  | 'invalid_command'
  | 'unsupported_version'
  | 'forbidden'
  | 'simulation_unavailable'
  | 'character_exists'
  | 'character_not_found'
  | 'out_of_bounds'
  | 'viewer_has_character'
  | 'viewer_queued'
  | 'not_queued'
  | 'invalid_issuer'
  | 'rate_limited'
  | 'idempotency_conflict'
  | 'banned'
  | 'character_dead'
  | 'character_away'
  | 'tile_unavailable'
  | 'on_cooldown'
  | 'quest_active'
  | 'no_quest_target'
  | 'night';

export type CommandResult =
  | {
      commandId: string;
      status: 'applied';
      tick: number;
      events: DomainEvent[];
      // Optional camera target for operator demos (rite / spawn corpse).
      focus?: { x: number; y: number; characterId?: string };
    }
  | { commandId: string; status: 'rejected'; reason: CommandRejectionReason; message: string };

export interface SimulationStatus {
  tick: number;
  elapsedSeconds: number;
  paused: boolean;
  // Every character, the dead included.
  population: number;
  living: number;
  // Live director settings. enabled is false when the director is off.
  director: DirectorConfig;
  // Since the worker started.
  ticksRun: number;
  // Ticks skipped because the loop fell further behind than its catch-up limit.
  ticksDropped: number;
  // Over the most recent ticks, up to one minute's worth.
  recentTicks: number;
  meanTickMs: number;
  maxTickMs: number;
}

export interface NeedHealth {
  mean: number;
  max: number;
  // Living characters at or above the eat/drink/rest line (0.8).
  critical: number;
}

export interface WorldWatchEntry {
  id: string;
  name: string;
  action: ActionId;
  worstNeed: BasicNeed;
  worstValue: number;
}

export interface WorldRosterEntry {
  id: string;
  name: string;
  profession: ProfessionId;
  action: ActionId;
  lifecycle: LifecycleState;
  away: boolean;
  x: number;
  y: number;
  viewerId: string | null;
}

export interface WorldInspection {
  tick: number;
  elapsedSeconds: number;
  seed: number;
  saveVersion: number;
  living: number;
  dead: number;
  away: number;
  viewerOwned: number;
  needs: Record<BasicNeed, NeedHealth>;
  distressed: number;
  actions: Record<ActionId, number>;
  professions: Record<ProfessionId, number>;
  relationships: { pairs: number; meanValence: number; meanTrust: number };
  quests: { active: number; byKind: Record<QuestKind, number> };
  gatherings: number;
  shelterOccupied: number;
  shelterSites: number;
  effects: number;
  joinQueue: number;
  economy: {
    held: Record<ItemId, number>;
    piled: Record<ItemId, number>;
    returning: number;
  };
  circadian: { phase: DayPhase; cycleSeconds: number; bedtime: boolean };
  watch: WorldWatchEntry[];
  roster: WorldRosterEntry[];
  map: { width: number; height: number };
}

export interface OverviewSample {
  recordedAt: string;
  tick: number;
  elapsedSeconds: number;
  saveVersion: number;
  seed: number;
  living: number;
  dead: number;
  distressed: number;
  meanHunger: number;
  meanThirst: number;
  meanFatigue: number;
  heldFood: number;
  piledMaterial: number;
  socialActions: number;
  labourActions: number;
  meanTickMs: number;
}

export interface IterationCheckpoint {
  id: string;
  label: string;
  source: 'live' | 'save' | 'backup';
  path: string | null;
  recordedAt: string | null;
  saveVersion: number;
  seed: number;
  tick: number;
  elapsedSeconds: number;
  living: number;
  dead: number;
  distressed: number;
  meanHunger: number;
  meanThirst: number;
  meanFatigue: number;
  held: Record<ItemId, number>;
  piled: Record<ItemId, number>;
  relationships: number;
  questsActive: number;
  eventCounts: Record<string, number>;
  comparable: boolean;
}

export interface EntityInspection extends CharacterProfile {
  id: string;
  x: number;
  y: number;
  velocityX: number;
  velocityY: number;
  color: number;
  sprite: SpriteId;
  profession: ProfessionId;
  practice: number;
  // Practice has reached the point where their own job yields twice.
  skilled: boolean;
  // Completed visits toward another profession.
  otherPractice: Array<{ profession: ProfessionId; count: number }>;
  quest: QuestRecord | null;
  expeditionHistory: ExpeditionHistory | null;
  // Small quests completed.
  renown: number;
  // Away on an expedition, and so not in the village.
  away: boolean;
  // Effects running now.
  effects: EffectRecord[];
  resting: boolean;
  eating: boolean;
  drinking: boolean;
  working: boolean;
  ageSeconds: number;
  action: ActionId;
  utilities: Record<ActionId, number>;
  cooldowns: ActionCooldowns;
  // Which actions can be chosen right now. Idle is always available.
  available: Record<ActionId, boolean>;
  outcome: ActionEnding | null;
  actionTarget: string | null;
  relationships: CharacterRelationship[];
  beliefs: BeliefRecord[];
  memories: MemoryRecord[];
  // Stacks this character holds. Empty when they have no record.
  inventory: InventoryStack[];
  // The pile on the tile under this character. Null when the tile has none.
  node: { item: ItemId; quantity: number } | null;
  derived: DerivedStats;
  // Null when the character is an NPC.
  viewerId: string | null;
  // The tile containing the entity. An entity on the far edge of the map
  // reports the last row or column.
  tile: { x: number; y: number; terrain: TerrainType };
}

export type ServerToWorkerMessage =
  | {
      type: 'world.start';
      data?: {
        seed?: number;
        population?: number;
        restore?: PersistedWorld;
      };
    }
  | { type: 'world.pause' }
  | { type: 'world.resume' }
  | { type: 'world.snapshot.request' }
  | { type: 'world.persist.request'; data: { requestId: number } }
  | { type: 'world.persist.ack'; data: { eventIds: string[] } }
  | { type: 'world.command'; data: SimulationCommand }
  | { type: 'world.status.request'; data: { requestId: number } }
  | { type: 'world.inspect.request'; data: { requestId: number; entityId: string } }
  | { type: 'world.inspect.history.request'; data: { requestId: number; entityId: string } }
  | { type: 'world.inspect.log.request'; data: { requestId: number; query: LogQuery } }
  | { type: 'world.inspect.overview.request'; data: { requestId: number } }
  | { type: 'world.inspect.log-after.request'; data: { requestId: number; after: number } };

export type WorkerToServerMessage =
  | {
      type: 'world.ready';
      data: {
        tick: number;
        elapsedSeconds: number;
        population: number;
        restored: boolean;
      };
    }
  | {
      type: 'world.snapshot';
      data: WorldSnapshot;
    }
  | {
      type: 'world.delta';
      data: WorldDelta;
    }
  | {
      // Entries scored from log events written since the previous batch.
      type: 'world.chronicle';
      data: { entries: ChronicleEntry[] };
    }
  | {
      type: 'world.persisted';
      data: {
        requestId: number;
        world: PersistedWorld;
        // Events the live log dropped after the previous confirmed save.
        pendingEvents: SimulationLogEvent[];
      };
    }
  | {
      type: 'world.command.result';
      data: CommandResult;
    }
  | {
      type: 'world.status';
      data: { requestId: number; status: SimulationStatus };
    }
  | {
      type: 'world.inspected';
      data: { requestId: number; entity: EntityInspection | null };
    }
  | {
      type: 'world.inspected.history';
      data: { requestId: number; entityId: string; events: SimulationLogEvent[] | null };
    }
  | {
      // The live log's page for a world-wide query. Events the store
      // already holds may also be here; the server merges by id.
      type: 'world.inspected.log';
      data: { requestId: number; events: SimulationLogEvent[] };
    }
  | {
      type: 'world.inspected.overview';
      data: { requestId: number; overview: WorldInspection };
    }
  | {
      type: 'world.inspected.log-after';
      data: { requestId: number; events: SimulationLogEvent[] };
    }
  | {
      type: 'world.error';
      data: {
        message: string;
      };
    };

export {
  CYCLE_SECONDS,
  DAWN_SECONDS,
  DAY_SECONDS,
  DUSK_SECONDS,
  NIGHT_SECONDS,
  circadianAt,
  cycleSecondsAt,
  dayPhaseLabel,
  dayWashStrength,
} from './circadian.js';
export type { CircadianState, DayPhase } from './circadian.js';

export {
  AGE_BAND_CUTS,
  EXPRESSION_LOG_TYPES,
  LABOUR_EXPRESSION_ACTIONS,
  LABOUR_EXPRESSION_SAMPLE,
  ageBandFor,
  ageBandFromFraction,
  expressionLineFor,
  isExpressionEntry,
  isExpressionLogType,
  isLabourExpressionAction,
  isLabourExpressionEntry,
  labourExpressionSampled,
} from './expression.js';
export type {
  ExpressionLogType,
  ExpressionSpeaker,
  LabourExpressionAction,
} from './expression.js';

export * from './expeditions.js';
