import { ArmCore } from '../src/arm/armCore';
import { DEFAULT_LIMITS } from '../src/config';

const RELEASED = { mode: 'released', base: null, right: null, left: null, gripper: null };

function readyArm(): ArmCore {
  const c = new ArmCore(DEFAULT_LIMITS, 0);
  c.handle({ type: 'home' }, 0);
  return c;
}

/** Jog base up (slow, 20 deg/s) from home 80 to exactly 120 in 2000ms, then jogStop. Returns end time. */
function baseTo120(c: ArmCore): number {
  for (let t = 0; t <= 2000; t += 100) c.handle({ type: 'jog', joint: 'base', dir: 1, speed: 'slow' }, t);
  c.tick(2000);
  c.handle({ type: 'jogStop' }, 2000);
  expect(c.state.base).toBeCloseTo(120, 5);
  return 2000;
}

describe('ArmCore', () => {
  it('starts released with null angles', () => {
    expect(new ArmCore(DEFAULT_LIMITS, 0).state).toEqual(RELEASED);
  });

  it('jog is ignored while released', () => {
    const c = new ArmCore(DEFAULT_LIMITS, 0);
    c.handle({ type: 'jog', joint: 'base', dir: 1, speed: 'normal' }, 0);
    expect(c.tick(500).base).toBeNull();
    expect(c.state.mode).toBe('released');
  });

  it('home from released with start pose = home becomes ready at once', () => {
    const c = readyArm();
    expect(c.state).toEqual({ mode: 'ready', base: 80, right: 90, left: 90, gripper: 120 });
  });

  it('home from released moves at 20°/s', () => {
    const c = readyArm();
    const t = baseTo120(c);
    c.handle({ type: 'stop' }, t);
    expect(c.state).toEqual(RELEASED);
    c.handle({ type: 'home' }, t);
    const s = c.tick(t + 500);
    expect(s.mode).toBe('moving');
    expect(Math.abs((s.base as number) - 110)).toBeLessThanOrEqual(0.5);
  });

  it('home from ready moves at 45°/s', () => {
    const c = readyArm();
    const t = baseTo120(c);
    c.handle({ type: 'home' }, t);
    expect(Math.abs((c.tick(t + 500).base as number) - 97.5)).toBeLessThanOrEqual(0.5);
    c.handle({ type: 'ping' }, t + 600);
    c.handle({ type: 'ping' }, t + 900);
    expect(c.tick(t + 1000)).toMatchObject({ mode: 'ready', base: 80 });
  });

  it('jog moves at speed and clamps at max', () => {
    const c = readyArm();
    for (let t = 0; t <= 3000; t += 100) c.handle({ type: 'jog', joint: 'base', dir: 1, speed: 'fast' }, t);
    expect(c.tick(3000).base).toBe(135);
    expect(c.state.mode).toBe('moving');
  });

  it('jog stops 300ms after last refresh', () => {
    const c = readyArm();
    c.handle({ type: 'jog', joint: 'base', dir: 1, speed: 'normal' }, 1000);
    expect(c.tick(1250).mode).toBe('moving');
    const at1300 = c.tick(1300).base;
    const s = c.tick(1301);
    expect(s.mode).toBe('ready');
    expect(s.base).toBe(at1300);
    expect(c.tick(2000).base).toBe(at1300);
  });

  it('jogStop stops at once', () => {
    const c = readyArm();
    c.handle({ type: 'jog', joint: 'base', dir: 1, speed: 'normal' }, 0);
    c.handle({ type: 'jogStop' }, 100);
    expect(c.state.mode).toBe('ready');
    expect(c.state.base).toBeCloseTo(84.5, 5);
  });

  it('grip close reaches 60 then ready', () => {
    const c = readyArm();
    c.handle({ type: 'grip', open: false }, 0);
    expect(c.tick(500).mode).toBe('moving');
    expect(c.tick(500).gripper).toBeCloseTo(97.5, 5);
    c.handle({ type: 'ping' }, 500);
    c.handle({ type: 'ping' }, 1000);
    expect(c.tick(1400)).toMatchObject({ mode: 'ready', gripper: 60 });
  });

  it('stop releases from moving', () => {
    const c = readyArm();
    c.handle({ type: 'jog', joint: 'base', dir: 1, speed: 'normal' }, 0);
    c.handle({ type: 'stop' }, 50);
    expect(c.state).toEqual(RELEASED);
  });

  it('ping timeout stops a home move', () => {
    const c = readyArm();
    const t = baseTo120(c);
    c.handle({ type: 'home' }, t);
    const s = c.tick(t + 601);
    expect(s.mode).toBe('ready');
    const frozen = s.base as number;
    expect(frozen).toBeGreaterThan(80);
    expect(frozen).toBeLessThan(120);
    expect(c.tick(t + 5000).base).toBe(frozen);
  });

  it('pings keep a long home move alive', () => {
    const c = readyArm();
    const t = baseTo120(c);
    c.handle({ type: 'home' }, t);
    for (let k = 1; k <= 4; k++) {
      c.handle({ type: 'ping' }, t + k * 200);
      expect(c.tick(t + k * 200).mode).toBe('moving');
    }
    expect(c.tick(t + 1000)).toMatchObject({ mode: 'ready', base: 80 });
  });
});
