import { render, screen } from '@testing-library/react-native';
import { processColor } from 'react-native';

import { BIN_PALETTE } from '@shared/protocol';

import { ArmMark } from '@/components/brand/ArmMark';
import { BinIcon } from '@/components/brand/BinIcon';
import { Logo } from '@/components/brand/Logo';
import { binColors, colors } from '@/theme/tokens';

interface HostNode {
  type: string;
  props: { fill?: { payload?: number } };
  children: (HostNode | string)[] | null;
}

/** Host SVG nodes of a type (e.g. RNSVGCircle) whose fill is `color`. */
function filled(type: string, color: string): HostNode[] {
  const want = processColor(color);
  const out: HostNode[] = [];
  const walk = (n: HostNode | HostNode[] | string | null) => {
    if (!n || typeof n === 'string') return;
    if (Array.isArray(n)) return n.forEach(walk);
    if (n.type === type && n.props.fill?.payload === want) out.push(n);
    n.children?.forEach(walk);
  };
  walk(screen.toJSON() as HostNode | HostNode[] | null);
  return out;
}

describe('brand', () => {
  it('ArmMark renders 3 joints', async () => {
    const joint = '#3fd0c0';
    await render(<ArmMark size={64} color="#ffffff" jointColor={joint} boltColor="#123a6b" />);
    expect(filled('RNSVGCircle', joint)).toHaveLength(3);
  });

  it('BinIcon uses given color', async () => {
    const color = BIN_PALETTE[1];
    await render(<BinIcon size={60} color={color} />);
    expect(filled('RNSVGPath', color)).toHaveLength(1); // body
    expect(filled('RNSVGRect', color)).toHaveLength(1); // lid
  });

  it('Logo horizontal shows SortArm text', async () => {
    await render(<Logo variant="horizontal-dark" />);
    expect(screen.getByText('SortArm')).toBeTruthy();
    expect(screen.getByText('מיון פסולת רובוטי')).toBeTruthy();
  });

  it('Logo icon draws the arm and the three bins', async () => {
    await render(<Logo variant="icon" />);
    expect(filled('RNSVGCircle', '#3fd0c0')).toHaveLength(3);
    for (const bin of BIN_PALETTE.slice(0, 3)) expect(filled('RNSVGPath', bin)).toHaveLength(1);
  });

  it('Logo stacked shows the wordmark without the tagline', async () => {
    await render(<Logo variant="stacked" />);
    expect(screen.getByText('SortArm')).toBeTruthy();
    expect(screen.queryByText('מיון פסולת רובוטי')).toBeNull();
  });

  it('BinIcon derives a visible shade for bins without a mockup shade', async () => {
    for (const color of BIN_PALETTE.slice(3)) {
      await render(<BinIcon size={60} color={color} />);
      // Lid handle and rim are the only Rects not filled with the body color.
      const shaded = filled('RNSVGRect', color);
      expect(shaded).toHaveLength(1); // only the lid itself uses the body color
    }
  });

  it('Logo mark viewBox fits the third bin lid', async () => {
    await render(<Logo variant="stacked" />);
    const svg = screen.toJSON() as unknown as { children: { type: string; props: { vbWidth: number } }[] };
    const mark = svg.children.find((c) => c.type === 'RNSVGSvgView');
    expect(mark?.props.vbWidth).toBe(164);
  });
});

describe('tokens', () => {
  it('muted text is #5a6476, never the grey bin color', () => {
    expect(colors.muted).toBe('#5a6476');
    expect(Object.values(colors)).not.toContain(BIN_PALETTE[5]);
  });

  it('bin colors are the shared 6-color palette', () => {
    expect(Object.values(binColors)).toEqual([...BIN_PALETTE]);
  });
});
