import { fillPercent } from '../../shared/protocol';
import { DEFAULT_LIMITS } from '../src/config';

describe('fillPercent', () => {
  it('computes a rounded percentage', () => {
    expect(fillPercent(7, 20)).toBe(35);
  });
  it('rounds 29/200 to 15', () => {
    expect(fillPercent(29, 200)).toBe(15);
  });
  it('clamps negative counts to 0', () => {
    expect(fillPercent(-3, 20)).toBe(0);
  });
  it('caps at 100', () => {
    expect(fillPercent(30, 20)).toBe(100);
  });
  it('returns 0 when capacity is not positive', () => {
    expect(fillPercent(0, 0)).toBe(0);
  });
});

describe('DEFAULT_LIMITS', () => {
  it('has the base joint limits', () => {
    expect(DEFAULT_LIMITS.base).toEqual({ min: 25, max: 135, home: 80 });
  });
});
