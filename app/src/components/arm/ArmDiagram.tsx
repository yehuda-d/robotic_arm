import { View } from 'react-native';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';

import type { ArmLimits, ArmState } from '@shared/protocol';

import { colors, jointCard } from '@/theme/tokens';

import { along, armPose, type Point } from './armPose';

export interface ArmDiagramProps {
  state: ArmState;
  limits: ArmLimits;
}

const pt = (p: Point) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`;

/**
 * Live side view of the arm on the dark hero, in the ArmMark style (thick rounded links, teal joints).
 * The upper arm follows `state.right`, the forearm `state.left`. Grey and static when released or unknown.
 */
export function ArmDiagram({ state, limits }: ArmDiagramProps) {
  const pose = armPose(state, limits);
  const link = pose.muted ? colors.disabledContent : colors.card;
  const joint = pose.muted ? colors.disabledFill : colors.teal;
  const bolt = colors.heroTo;

  // Gripper: a short tool link angled down from the forearm, then two jaws (ArmMark proportions x1.3).
  const g = pose.foreDeg - 65;
  const tool = along(pose.wrist, g, 10);
  const lowStart = along(tool, g - 87, 5.5);
  const lowMid = along(lowStart, g - 62, 11);
  const lowTip = along(lowMid, g + 11, 6.5);
  const upStart = along(tool, g + 75, 6);
  const upMid = along(upStart, g + 27, 11);
  const upTip = along(upMid, g - 42, 6.5);

  const { shoulder: s, elbow: e, wrist: w } = pose;
  const label = pose.muted ? 'תרשים הזרוע: משוחררת' : 'תרשים הזרוע';

  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={{ width: '100%', aspectRatio: 2 }}>
      <Svg width="100%" height="100%" viewBox="0 0 240 120">
        {/* Floor plate under the base, a quiet reference line for the pose. */}
        <Rect x={40} y={112} width={160} height={2} rx={1} fill={jointCard.border} />
        <Rect x={66} y={112} width={68} height={8} rx={4} fill={link} />
        <Path d="M79 112 L84 99 H116 L121 112 Z" fill={link} />
        <Rect x={87} y={83.4} width={26} height={18} rx={5} fill={link} />
        <Line x1={s.x} y1={s.y} x2={e.x} y2={e.y} stroke={link} strokeWidth={14} strokeLinecap="round" />
        <Line x1={e.x} y1={e.y} x2={w.x} y2={w.y} stroke={link} strokeWidth={12} strokeLinecap="round" />
        <Line x1={w.x} y1={w.y} x2={tool.x} y2={tool.y} stroke={link} strokeWidth={9} strokeLinecap="round" />
        <Path
          d={`M${pt(lowStart)} L${pt(lowMid)} L${pt(lowTip)}`}
          stroke={link}
          strokeWidth={5}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <Path
          d={`M${pt(upStart)} L${pt(upMid)} L${pt(upTip)}`}
          stroke={link}
          strokeWidth={5}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <Circle cx={s.x} cy={s.y} r={9.5} fill={joint} />
        <Circle cx={s.x} cy={s.y} r={3.4} fill={bolt} />
        <Circle cx={e.x} cy={e.y} r={8.5} fill={joint} />
        <Circle cx={e.x} cy={e.y} r={2.9} fill={bolt} />
        <Circle cx={w.x} cy={w.y} r={6.5} fill={joint} />
        <Circle cx={w.x} cy={w.y} r={2.3} fill={bolt} />
      </Svg>
    </View>
  );
}
