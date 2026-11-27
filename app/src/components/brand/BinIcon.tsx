import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

import { binColors, brand } from '@/theme/tokens';

export interface BinColors {
  color: string;
  /** Lid handle and rim shade. Defaults to the mockup shade for the three mockup bins, else 25% darker. */
  shade?: string;
}

/** Darken a #rrggbb color by 25% (for bins without a mockup shade). */
function darken(hex: string): string {
  const n = parseInt(hex.slice(1, 7), 16);
  const ch = (shift: number) => Math.round(((n >> shift) & 0xff) * 0.75);
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`;
}

const shadeFor = (color: string, shade?: string) =>
  shade ?? brand.binShade[color.toLowerCase()] ?? darken(color);

/**
 * The wheelie bin from logo-v2.html `#bin`, as an SVG group in its own 40x52 space.
 * Use inside an <Svg> (with a transform) to compose lockups.
 */
export function BinGroup({ color, shade }: BinColors) {
  const s = shadeFor(color, shade);
  return (
    <G>
      <Rect x={15} y={0.5} width={10} height={4} rx={1.6} fill={s} />
      <Rect x={1.5} y={4} width={37} height={7} rx={2.2} fill={color} />
      <Rect x={1.5} y={9} width={37} height={2} fill={s} opacity={0.55} />
      <Path d="M5 11 H35 L32.2 45 Q32 47 30 47 H10 Q8 47 7.8 45 Z" fill={color} />
      <Path d="M5 11 H9.5 L11.5 47 H10 Q8 47 7.8 45 Z" fill={brand.white} opacity={0.16} />
      <Path
        d="M13.5 24 L20 19 L26.5 24"
        stroke={brand.white}
        strokeWidth={2.2}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M26.5 29 L20 34 L13.5 29"
        stroke={brand.white}
        strokeWidth={2.2}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Circle cx={20} cy={26.5} r={1.6} fill={brand.white} />
      <Circle cx={11} cy={47.5} r={3.6} fill={brand.wheel} />
      <Circle cx={11} cy={47.5} r={1.3} fill={brand.hub} />
      <Circle cx={29} cy={47.5} r={3.6} fill={brand.wheel} />
      <Circle cx={29} cy={47.5} r={1.3} fill={brand.hub} />
    </G>
  );
}

export interface BinIconProps extends Partial<BinColors> {
  /** Height in points; width follows the 40:52 aspect ratio. */
  size?: number;
}

/** A bin illustration. Bin colors are for bins only. */
export function BinIcon({ size = 60, color = binColors.blue, shade }: BinIconProps) {
  return (
    <Svg width={(size * 40) / 52} height={size} viewBox="0 0 40 52">
      <BinGroup color={color} shade={shade} />
    </Svg>
  );
}
