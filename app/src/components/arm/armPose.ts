import type { ArmLimits, ArmState, JointLimit } from '@shared/protocol';

export interface Point {
  x: number;
  y: number;
}

export interface ArmPose {
  /** Upper arm angle in degrees, counter-clockwise from pointing right (screen y up). */
  upperDeg: number;
  /** Forearm angle in degrees, same convention (absolute, not relative to the upper arm). */
  foreDeg: number;
  shoulder: Point;
  elbow: Point;
  wrist: Point;
  /** True when the arm is released or an angle is unknown: draw grey and static. */
  muted: boolean;
}

/** Geometry in the ArmDiagram viewBox (0 0 240 120). The ArmMark proportions scaled by 1.3. */
export const ARM_GEOMETRY = {
  shoulder: { x: 100, y: 86 },
  upperLen: 40,
  foreLen: 44,
} as const;

/**
 * Visual angle ranges. `right` (shoulder servo) leans the upper arm from back (125) to forward (55);
 * `left` (elbow servo) lifts the forearm from slightly below horizontal (-15) to above it (50).
 */
export const VISUAL_RANGE = {
  upper: [125, 55],
  fore: [-15, 50],
} as const;

/** The pose of the brand ArmMark; used whenever the live angles are not meaningful. */
export const REST_POSE = { upperDeg: 107, foreDeg: 20 } as const;

const rad = (deg: number) => (deg * Math.PI) / 180;

/** Point at `len` from `p` in direction `deg` (screen y grows downwards). */
export function along(p: Point, deg: number, len: number): Point {
  return { x: p.x + len * Math.cos(rad(deg)), y: p.y - len * Math.sin(rad(deg)) };
}

function mapRange(value: number, limit: JointLimit, [from, to]: readonly [number, number]): number {
  const span = limit.max - limit.min;
  const t = span === 0 ? 0.5 : Math.min(1, Math.max(0, (value - limit.min) / span));
  return from + (to - from) * t;
}

/** Pure mapping from the arm state to a side-view pose for ArmDiagram. */
export function armPose(state: ArmState, limits: ArmLimits): ArmPose {
  const muted = state.mode === 'released' || state.right == null || state.left == null;
  const upperDeg = muted ? REST_POSE.upperDeg : mapRange(state.right as number, limits.right, VISUAL_RANGE.upper);
  const foreDeg = muted ? REST_POSE.foreDeg : mapRange(state.left as number, limits.left, VISUAL_RANGE.fore);
  const shoulder = { ...ARM_GEOMETRY.shoulder };
  const elbow = along(shoulder, upperDeg, ARM_GEOMETRY.upperLen);
  const wrist = along(elbow, foreDeg, ARM_GEOMETRY.foreLen);
  return { upperDeg, foreDeg, shoulder, elbow, wrist, muted };
}
