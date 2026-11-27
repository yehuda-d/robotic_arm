import { ControlLock } from '../src/control/controlLock';

describe('ControlLock', () => {
  test('first claimer wins', () => {
    const l = new ControlLock();
    expect(l.tryClaim('a')).toBe(true);
    expect(l.holder).toBe('a');
    expect(l.tryClaim('a')).toBe(true);
  });
  test('second claimer refused', () => {
    const l = new ControlLock();
    l.tryClaim('a');
    expect(l.tryClaim('b')).toBe(false);
    expect(l.holder).toBe('a');
  });
  test('take forces', () => {
    const l = new ControlLock();
    l.tryClaim('a');
    l.take('b');
    expect(l.holder).toBe('b');
  });
  test('release on disconnect frees', () => {
    const l = new ControlLock();
    l.tryClaim('a');
    l.release('b');
    expect(l.holder).toBe('a');
    l.release('a');
    expect(l.holder).toBeNull();
    expect(l.tryClaim('b')).toBe(true);
  });
  test('statusFor returns mine/other/free', () => {
    const l = new ControlLock();
    expect(l.statusFor('a')).toBe('free');
    l.tryClaim('a');
    expect(l.statusFor('a')).toBe('mine');
    expect(l.statusFor('b')).toBe('other');
  });
});
