import { describe, expect, it } from 'vitest';

import {
  AGE_BAND_CUTS,
  EXPRESSION_LOG_TYPES,
  ageBandFromFraction,
  expressionLineFor,
  isExpressionLogType,
} from '@simsand/shared';
import type { ExpressionSpeaker } from '@simsand/shared';

function speaker(overrides: Partial<ExpressionSpeaker> = {}): ExpressionSpeaker {
  return {
    ageBand: 'adult',
    profession: 'worker',
    ...overrides,
  };
}

describe('expressionLineFor', () => {
  it('lists the social and trade types that may earn a bubble', () => {
    expect(EXPRESSION_LOG_TYPES).toEqual([
      'character.greeted',
      'character.comforted',
      'character.kept',
      'character.confided',
      'character.bluffed',
      'item.transferred',
      'item.traded',
      'character.burned',
    ]);
    expect(isExpressionLogType('character.greeted')).toBe(true);
    expect(isExpressionLogType('character.burned')).toBe(true);
    expect(isExpressionLogType('character.died')).toBe(false);
  });

  it('splits lifespan into youth, adult, and elder fifths', () => {
    expect(AGE_BAND_CUTS).toEqual([0.2, 0.8]);
    expect(ageBandFromFraction(0)).toBe('youth');
    expect(ageBandFromFraction(0.199)).toBe('youth');
    expect(ageBandFromFraction(0.2)).toBe('adult');
    expect(ageBandFromFraction(0.799)).toBe('adult');
    expect(ageBandFromFraction(0.8)).toBe('elder');
    expect(ageBandFromFraction(1)).toBe('elder');
  });

  it('picks the same line for the same event id', () => {
    const entry = { eventId: 'log-42', type: 'character.greeted' as const };
    const who = speaker();
    const other = speaker({ ageBand: 'adult' });

    expect(expressionLineFor(entry, who, other)).toBe(expressionLineFor(entry, who, other));
    expect(expressionLineFor(entry, who, other)).toMatch(/Well met|Good day|Hail/);
  });

  it('colours greetings by speaker and listener age bands', () => {
    const entry = { eventId: 'log-7', type: 'character.greeted' as const };

    expect(expressionLineFor(entry, speaker({ ageBand: 'adult' }), speaker({ ageBand: 'elder' })))
      .toMatch(/elder|Honour|Good day/);
    expect(expressionLineFor(entry, speaker({ ageBand: 'youth' }), speaker({ ageBand: 'youth' })))
      .toMatch(/Ho there|hello|Bright day/);
    expect(expressionLineFor(entry, speaker({ ageBand: 'elder' }), speaker({ ageBand: 'youth' })))
      .toMatch(/child|spark|little one/);
  });

  it('uses profession-first lines for trade', () => {
    const entry = { eventId: 'log-9', type: 'item.traded' as const };

    expect(expressionLineFor(entry, speaker({ profession: 'crafter' }), speaker({ ageBand: 'elder' })))
      .toMatch(/making|Craft|Hand-wrought/);
    expect(expressionLineFor(entry, speaker({ profession: 'gatherer' })))
      .toMatch(/path|Trail|Forage/);
  });

  it('uses profession-first lines for labour action.ended facts', () => {
    expect(expressionLineFor(
      { eventId: 'log-10', type: 'action.ended', action: 'gather' },
      speaker({ profession: 'gatherer' }),
    )).toMatch(/ground|Pile|Trail/);
    expect(expressionLineFor(
      { eventId: 'log-11', type: 'action.ended', action: 'craft' },
      speaker({ profession: 'crafter' }),
    )).toMatch(/making|Wrought|craft/);
  });

  it('keeps give on the age-pair social catalog', () => {
    const line = expressionLineFor(
      { eventId: 'log-3', type: 'item.transferred' },
      speaker({ ageBand: 'adult' }),
      speaker({ ageBand: 'youth' }),
    );

    expect(line).toMatch(/Here|young one|gift/);
  });

  it('offers accompany on respectful keep', () => {
    const line = expressionLineFor(
      { eventId: 'log-1', type: 'character.kept' },
      speaker({ ageBand: 'adult' }),
      speaker({ ageBand: 'elder' }),
    );

    expect(line).toMatch(/accompany|elder|Still with you/);
  });

  it('skips types outside the expression catalog', () => {
    expect(
      expressionLineFor(
        { eventId: 'log-1', type: 'character.died' },
        speaker(),
      ),
    ).toBeNull();
  });

  it('offers mournful age-pair lines for a burning rite', () => {
    const entry = { eventId: 'log-14', type: 'character.burned' as const };

    expect(expressionLineFor(entry, speaker(), speaker())).toMatch(/Rest|ash|send you/);
    expect(expressionLineFor(entry, speaker({ ageBand: 'youth' }), speaker({ ageBand: 'elder' })))
      .toMatch(/Honour|ash|send you/);
    expect(expressionLineFor(entry, speaker({ ageBand: 'elder' }), speaker({ ageBand: 'youth' })))
      .toMatch(/child|ash|send you/);
  });
});
