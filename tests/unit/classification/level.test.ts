import { describe, expect, it } from 'vitest';
import { classifyGame } from '@/classification/classify';
import { DEFAULT_CLASSIFICATION as config } from '@/classification/config';
import { atLevel, levelOf } from '@/classification/level';
import { cp, evidenceFor, lineOf } from '../../support/evidence';

describe('the level of a game', () => {
  it('is the average rating, or the only one that is known', () => {
    expect(levelOf({ WhiteElo: '1200', BlackElo: '1400' })).toBe(1300);
    expect(levelOf({ WhiteElo: '1200', BlackElo: '?' })).toBe(1200);
    expect(levelOf({ BlackElo: '900' })).toBe(900);
  });

  it('is not known without anything that can be a rating', () => {
    for (const text of ['?', '-', '', '0', '99999', 'none']) expect(levelOf({ WhiteElo: text, BlackElo: text })).toBeNull();
    expect(levelOf({})).toBeNull();
  });
});

describe('the limits at a level', () => {
  const scale = (level: number) => atLevel(config, level).curve / config.curve;

  it('have a flatter curve for weak players and a steeper one for strong players', () => {
    expect([400, 750, 1325, 1900, 2800].map((level) => Number(scale(level).toFixed(4)))).toEqual([0.9, 0.9, 1.325, 1.75, 1.75]);
    expect(atLevel(config, 2800)).toEqual({ ...config, curve: config.curve * 1.75 });
  });

  it('stay the same when the level is not known', () => expect(atLevel(config, null)).toBe(config));

  it('make the same slip count for more between strong players', () => {
    const line = lineOf('a3');
    const kind = (centipawns: number, level: number | null) => {
      const evidence = evidenceFor(line, { 0: { lines: [['e4', cp(centipawns / 2)]] }, 1: { lines: [['e5', cp(-centipawns / 2)]] } });
      return classifyGame({ line, evidence, bookPlies: 0, config: atLevel(config, level) })[0]!.kind;
    };
    expect([600, null, 2500].map((level) => kind(56, level))).toEqual(['good', 'inaccuracy', 'inaccuracy']);
    expect([600, null, 2500].map((level) => kind(80, level))).toEqual(['inaccuracy', 'inaccuracy', 'mistake']);
  });
});
