import Svg, { Circle, G, Line, Path, Rect } from 'react-native-svg';

import { colors } from '@/theme/tokens';

export interface ArmColors {
  color: string;
  jointColor: string;
  boltColor: string;
}

/**
 * The arm from logo-v2.html `#arm2`, as an SVG group in the mark's coordinate space
 * (viewBox 0 0 160 100, floor line at y 86..92). Use inside an <Svg> to compose lockups.
 */
export function ArmGroup({ color, jointColor, boltColor }: ArmColors) {
  return (
    <G>
      <Rect x={16} y={86} width={52} height={6} rx={3} fill={color} />
      <Path d="M26 86 L30 76 H54 L58 86 Z" fill={color} />
      <Rect x={32} y={64} width={20} height={14} rx={4} fill={color} />
      <Line x1={42} y1={66} x2={33} y2={36} stroke={color} strokeWidth={12} strokeLinecap="round" />
      <Line x1={33} y1={36} x2={64} y2={25} stroke={color} strokeWidth={10} strokeLinecap="round" />
      <Line x1={64} y1={25} x2={72} y2={34} stroke={color} strokeWidth={8} strokeLinecap="round" />
      <Path
        d="M69 37 L66 45 L70 48"
        stroke={color}
        strokeWidth={4}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M76 32 L84 35 L84 40"
        stroke={color}
        strokeWidth={4}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Circle cx={42} cy={66} r={7.5} fill={jointColor} />
      <Circle cx={42} cy={66} r={2.6} fill={boltColor} />
      <Circle cx={33} cy={36} r={6.5} fill={jointColor} />
      <Circle cx={33} cy={36} r={2.2} fill={boltColor} />
      <Circle cx={64} cy={25} r={5} fill={jointColor} />
      <Circle cx={64} cy={25} r={1.8} fill={boltColor} />
    </G>
  );
}

export interface ArmMarkProps extends Partial<ArmColors> {
  /** Width and height in points (the arm is drawn in a square frame). */
  size?: number;
}

/** Standalone arm mark. Defaults to the light-background colors (navy arm, teal-dark joints). */
export function ArmMark({
  size = 48,
  color = colors.navy,
  jointColor = colors.tealDark,
  boltColor = colors.card,
}: ArmMarkProps) {
  return (
    <Svg width={size} height={size} viewBox="8 10 84 84">
      <ArmGroup color={color} jointColor={jointColor} boltColor={boltColor} />
    </Svg>
  );
}
