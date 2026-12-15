import {
  AGE_BANDS,
  type AgeBand,
  type ChronicleEntry,
  type ProfessionId,
  type SimulationLogType,
} from './index.js';

export { AGE_BANDS };

// Chronicle types that may earn a speech bubble. Feed-only noise stays quiet.
export const EXPRESSION_LOG_TYPES = [
  'character.greeted',
  'character.comforted',
  'character.kept',
  'character.confided',
  'character.bluffed',
  'item.transferred',
  'item.traded',
] as const satisfies readonly SimulationLogType[];

export type ExpressionLogType = (typeof EXPRESSION_LOG_TYPES)[number];

export function isExpressionLogType(type: SimulationLogType): type is ExpressionLogType {
  return (EXPRESSION_LOG_TYPES as readonly string[]).includes(type);
}

export interface ExpressionSpeaker {
  ageBand: AgeBand;
  profession: ProfessionId;
}

// Cuts are upper bounds of each band as a fraction of lifespan (last band
// fills the remainder). Inserting a band later means adding a name in
// AGE_BANDS and a cut here — pair tables grow, but the scale stays one axis.
// Youth < 1/5, adult through 4/5, elder the last fifth.
export const AGE_BAND_CUTS = [0.2, 0.8] as const;

export function ageBandFromFraction(fraction: number): AgeBand {
  const t = Number.isFinite(fraction) ? Math.min(1, Math.max(0, fraction)) : 1;

  for (let i = 0; i < AGE_BAND_CUTS.length; i++) {
    if (t < AGE_BAND_CUTS[i]!) return AGE_BANDS[i]!;
  }

  return AGE_BANDS[AGE_BANDS.length - 1]!;
}

export function ageBandFor(ageSeconds: number, lifespan: number): AgeBand {
  return ageBandFromFraction(lifespan > 0 ? ageSeconds / lifespan : 1);
}

type AgePairKey = `${AgeBand}:${AgeBand}`;

function pairKey(speaker: AgeBand, listener: AgeBand): AgePairKey {
  return `${speaker}:${listener}`;
}

function hashEventId(eventId: string): number {
  let hash = 2166136261;

  for (let i = 0; i < eventId.length; i++) {
    hash ^= eventId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  return hash >>> 0;
}

function pick(lines: readonly string[], eventId: string): string {
  return lines[hashEventId(eventId) % lines.length]!;
}

// Light fantasy, ≤6 words. Tone follows speaker→listener age pair.
// Personality traits and sprite looks do not colour these lines.
const SOCIAL: Record<
  Exclude<ExpressionLogType, 'item.traded'>,
  Partial<Record<AgePairKey, readonly string[]>>
> = {
  'character.greeted': {
    'adult:adult': ['Well met.', 'Good day.', 'Hail, friend.'],
    'youth:youth': ['Ho there!', 'Come, say hello!', 'Bright day to you!'],
    'elder:elder': ['Well met.', 'Peace to you.', 'Good day, friend.'],
    'adult:elder': ['Well met, elder.', 'Honour to you.', 'Good day to you.'],
    'adult:youth': ['Easy now, young one.', 'Steady — hello.', 'Peace, little spark.'],
    'youth:adult': ['Well met, good folk.', 'Hail — may I?', 'Good day to you.'],
    'youth:elder': ['Honour to you, elder.', 'Well met, wise one.', 'Peace, good elder.'],
    'elder:adult': ['Well met.', 'Good day.', 'Hail, friend.'],
    'elder:youth': ['Steady, child.', 'Easy, young spark.', 'Peace, little one.'],
  },
  'character.comforted': {
    'adult:adult': ['Steady now.', 'I am with you.', 'Take heart.'],
    'youth:youth': ['Chin up!', 'We face it!', 'Hold fast, friend!'],
    'elder:elder': ['Take heart.', 'This too softens.', 'I stand with you.'],
    'adult:elder': ['Ease, good elder.', 'Honour — and rest.', 'Take heart, elder.'],
    'adult:youth': ['Courage, young one.', 'Easy — I am here.', 'Peace, little spark.'],
    'youth:adult': ['Take heart, good folk.', 'I stand with you.', 'Ease — if I may.'],
    'youth:elder': ['Take heart, wise one.', 'Honour — I am here.', 'Ease, good elder.'],
    'elder:adult': ['Take heart.', 'Steady now.', 'I am with you.'],
    'elder:youth': ['Steady, child.', 'Easy, young spark.', 'Peace — it passes.'],
  },
  'character.kept': {
    'adult:adult': ['I will stay.', 'Still with you.', 'Holding here.'],
    'youth:youth': ['I stay!', 'Not leaving!', 'Right beside you!'],
    'elder:elder': ['I will stay.', 'Still beside you.', 'Holding here.'],
    'adult:elder': [
      'Allow me to accompany you.',
      'I stay, good elder.',
      'Still with you, elder.',
    ],
    'adult:youth': ['Fear not — I stay.', 'Easy — still here.', 'Peace, I hold with you.'],
    'youth:adult': [
      'Allow me to accompany you.',
      'I stay, good folk.',
      'Still with you, if I may.',
    ],
    'youth:elder': [
      'Allow me to accompany you.',
      'I stay, wise one.',
      'Still with you, elder.',
    ],
    'elder:adult': ['I will stay.', 'Still with you.', 'Holding here.'],
    'elder:youth': ['Fear not — I stay.', 'Easy, child — still here.', 'Peace, I hold with you.'],
  },
  'character.confided': {
    'adult:adult': ['Keep this close.', 'Between us.', 'I must share this.'],
    'youth:youth': ['Secret — hear me!', 'Just us, quick!', 'Can I tell you?'],
    'elder:elder': ['Keep this close.', 'Between us, friend.', 'Hear me a moment.'],
    'adult:elder': ['Keep this close, elder.', 'Between us, with honour.', 'Hear me, good elder.'],
    'adult:youth': ['Quiet — keep this close.', 'Easy — between us.', 'Peace — hear me.'],
    'youth:adult': ['Keep this close, good folk.', 'Between us, if I may.', 'Hear me with care.'],
    'youth:elder': ['Keep this close, wise one.', 'Between us, good elder.', 'Hear me, with honour.'],
    'elder:adult': ['Keep this close.', 'Between us.', 'Hear me a moment.'],
    'elder:youth': ['Quiet — keep this close.', 'Easy, child — between us.', 'Peace — hear me.'],
  },
  'character.bluffed': {
    'adult:adult': ['Trust my word.', 'As I say.', 'Believe it so.'],
    'youth:youth': ['Trust me — true!', 'No doubt!', 'Believe it!'],
    'elder:elder': ['Trust my word.', 'As I say, friend.', 'Believe it so.'],
    'adult:elder': ['Trust my word, elder.', 'As I say, with honour.', 'Believe it, good elder.'],
    'adult:youth': ['Truly — trust my word.', 'Easy — as I say.', 'Peace — believe it so.'],
    'youth:adult': ['Trust my word, good folk.', 'As I say, if I may.', 'Believe it with care.'],
    'youth:elder': ['Trust my word, wise one.', 'As I say, good elder.', 'Believe it, with honour.'],
    'elder:adult': ['Trust my word.', 'As I say.', 'Believe it so.'],
    'elder:youth': ['Truly — trust my word.', 'Easy, child — as I say.', 'Peace — believe it so.'],
  },
  'item.transferred': {
    'adult:adult': ['For you.', 'Take this.', 'A share for you.'],
    'youth:youth': ['Here — catch!', 'For you, quick!', 'Share with me!'],
    'elder:elder': ['For you.', 'Take this gift.', 'A share, friend.'],
    'adult:elder': ['For you, elder.', 'Honour — take this.', 'A share for you.'],
    'adult:youth': ['Here — for you.', 'Take this, young one.', 'Easy — a gift.'],
    'youth:adult': ['For you, good folk.', 'Take this, if it please.', 'A share for you.'],
    'youth:elder': ['For you, wise one.', 'Honour — take this.', 'A gift, good elder.'],
    'elder:adult': ['For you.', 'Take this.', 'A share for you.'],
    'elder:youth': ['For you, child.', 'Steady — take this.', 'A gift, young spark.'],
  },
};

// Trade is profession-first. Age softens address only when we later add
// listener-aware profession lines; for now the craft voice stands alone.
const TRADE_BY_PROFESSION: Record<ProfessionId, readonly string[]> = {
  worker: ["Fair work's worth.", 'Labour for goods.', "Honest toil's price."],
  gatherer: ['From the path.', 'Trail-found, fair traded.', 'Forage for goods.'],
  crafter: ['Of my making.', "Craft for craft's due.", 'Hand-wrought, fair traded.'],
};

const FALLBACK_PAIR: AgePairKey = 'adult:adult';

/** Deterministic line for one chronicle moment, or null when expression skips it. */
export function expressionLineFor(
  entry: Pick<ChronicleEntry, 'eventId' | 'type'>,
  speaker: ExpressionSpeaker,
  listener?: ExpressionSpeaker | null,
): string | null {
  if (!isExpressionLogType(entry.type)) return null;

  if (entry.type === 'item.traded') {
    return pick(TRADE_BY_PROFESSION[speaker.profession], entry.eventId);
  }

  const listenerBand = listener?.ageBand ?? speaker.ageBand;
  const key = pairKey(speaker.ageBand, listenerBand);
  const byPair = SOCIAL[entry.type];
  const lines = byPair[key] ?? byPair[FALLBACK_PAIR];

  if (!lines || lines.length === 0) return null;

  return pick(lines, entry.eventId);
}
