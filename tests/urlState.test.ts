import { describe, expect, it } from 'vitest';
import {
  DEFAULT_URL_STATE,
  clampSlice,
  parseUrlState,
  serializeUrlState,
} from '../src/core/urlState';

describe('urlState (STOLITH v6.0)', () => {
  it('returns deterministic defaults on empty or invalid query strings', () => {
    expect(parseUrlState('')).toEqual(DEFAULT_URL_STATE);
    expect(parseUrlState('?view=invalid&shader=blur&focus=BAD!')).toEqual(DEFAULT_URL_STATE);
  });

  it('is strictly idempotent across parse -> serialize -> parse', () => {
    const input = '?view=matrix&shader=ascii&slice=0.42&focus=kithord-v2';
    const parsed = parseUrlState(input);
    const serialized = serializeUrlState(parsed);
    expect(parseUrlState(serialized)).toEqual(parsed);
    expect(serialized).toBe('view=matrix&shader=ascii&slice=0.42&focus=kithord-v2');
  });

  it('clamps slice cleanly at boundaries and handles NaN/Infinity', () => {
    expect(clampSlice(0)).toBe(0);
    expect(clampSlice(1)).toBe(1);
    expect(clampSlice(-0.1)).toBe(0);
    expect(clampSlice(1.5)).toBe(1);
    expect(clampSlice('NaN')).toBe(1);
    expect(clampSlice(Number.POSITIVE_INFINITY)).toBe(1);
    expect(clampSlice('0.337')).toBe(0.34);
  });
});
