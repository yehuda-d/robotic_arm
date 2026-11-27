import { Platform } from 'react-native';

import { BIN_PALETTE } from '@shared/protocol';

// SortArm design tokens. Source of truth: .claude/skills/app-design/references/design-language.md
// (spec section 7). Never add a value here that is not in that file, except the logo-only
// `brand` colors below, which come straight from the approved logo mockup.

export const colors = {
  navy: '#123a6b',
  heroFrom: '#1d5590', // hero-bright, light corner of the hero gradient
  heroMid: '#0f2a4c',
  heroTo: '#0b1f3a', // hero-dark, gradient end; also the splash background
  teal: '#3fd0c0',
  tealDark: '#21a99a', // fills and icons only, never text on light
  tealText: '#0f7f72', // teal text on light backgrounds
  tealTint: '#e3f6f3', // open-gripper button fill
  tealTintBorder: '#b9e8e1',
  tealOnDark: '#7ff0e2', // connection pill text on the hero
  bg: '#eef1f6',
  card: '#ffffff',
  text: '#152033',
  muted: '#5a6476', // secondary text on light, everywhere
  line: '#e1e6ee', // hairline borders on white
  segmentedTrack: '#e2e7ef',
  disabledFill: '#e2e7ef',
  disabledContent: '#9aa3b2',
  cameraFrom: '#1a2233',
  cameraTo: '#121826',
  cameraIcon: '#8b97ad',
  stop: '#d93025', // stop button and destructive confirmation only
  shadow: '#102446', // floating-control shadow color (design language: 0 6px 18px at 10%)
  scrim: 'rgba(11,31,58,0.5)', // modal backdrop (hero-dark at 50%)
} as const;

/** Joint cards on the dark hero: default and active (moving joint). */
export const jointCard = {
  fill: 'rgba(255,255,255,0.07)',
  border: 'rgba(255,255,255,0.1)',
  activeFill: 'rgba(63,208,192,0.16)',
  activeBorder: '#3fd0c0',
} as const;

/** Bin colors are reserved for bins only (illustrations, chips, bin progress bars, bin tags). */
export const binColors = {
  blue: BIN_PALETTE[0],
  yellow: BIN_PALETTE[1],
  brown: BIN_PALETTE[2],
  green: BIN_PALETTE[3],
  purple: BIN_PALETTE[4],
  grey: BIN_PALETTE[5],
} as const;

/**
 * Logo-only colors, ported 1:1 from the approved logo mockup (logo-v2.html). Used inside the
 * brand SVGs only (bin lid/rim shades, wheels, wordmark tagline on the dark hero).
 */
export const brand = {
  binShade: { [binColors.blue]: '#1d4f9e', [binColors.yellow]: '#b88700', [binColors.brown]: '#6d4224' } as Record<string, string>,
  wheel: '#1c2430',
  hub: '#8a96a8',
  white: '#ffffff',
  taglineOnDark: '#a9bbd6',
} as const;

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32 } as const;

export const radius = { card: 12, control: 16, pill: 999 } as const;

export const fonts = {
  regular: 'Heebo_400Regular',
  semibold: 'Heebo_600SemiBold',
  bold: 'Heebo_700Bold',
  extrabold: 'Heebo_800ExtraBold',
} as const;

export const type = {
  size: { xs: 12, s: 14, m: 16, l: 20, xl: 28 },
  weight: { body: '400', label: '600', title: '700' },
  family: fonts,
  /** Digits and angles: platform monospace so values do not jitter. */
  mono: Platform.select({ ios: 'Menlo', default: 'monospace' }),
} as const;
