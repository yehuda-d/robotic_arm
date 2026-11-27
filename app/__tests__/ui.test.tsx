import { fireEvent, render, screen } from '@testing-library/react-native';
import { processColor, Text } from 'react-native';

import type { ArmLimits, ArmState, Bin } from '@shared/protocol';

import { ArmDiagram } from '@/components/arm/ArmDiagram';
import { armPose, REST_POSE } from '@/components/arm/armPose';
import { BinCard } from '@/components/ui/BinCard';
import { Button } from '@/components/ui/Button';
import { ConnectionPill } from '@/components/ui/ConnectionPill';
import { EmptyState } from '@/components/ui/EmptyState';
import { HeroHeader } from '@/components/ui/HeroHeader';
import { JointChip } from '@/components/ui/JointChip';
import { colors } from '@/theme/tokens';

// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

interface HostNode {
  type: string;
  props: Record<string, unknown> & { fill?: { payload?: number }; stroke?: { payload?: number } };
  children: (HostNode | string)[] | null;
}

/** Every host node in the rendered tree. */
function hostNodes(): HostNode[] {
  const out: HostNode[] = [];
  const walk = (n: HostNode | HostNode[] | string | null) => {
    if (!n || typeof n === 'string') return;
    if (Array.isArray(n)) return n.forEach(walk);
    out.push(n);
    n.children?.forEach(walk);
  };
  walk(screen.toJSON() as HostNode | HostNode[] | null);
  return out;
}

/** SVG nodes painted (fill or stroke) with `color`. */
function painted(color: string): HostNode[] {
  const want = processColor(color);
  return hostNodes().filter((n) => n.type.startsWith('RNSVG') && (n.props.fill?.payload === want || n.props.stroke?.payload === want));
}

const limits: ArmLimits = {
  base: { min: 0, max: 180, home: 90 },
  right: { min: 40, max: 160, home: 100 },
  left: { min: 30, max: 150, home: 90 },
  gripper: { min: 10, max: 80, home: 40, open: 80, closed: 10 },
};

const bin: Bin = { id: 1, name: 'נייר', color: '#2f6fd6', capacity: 20, count: 7, fillPercent: 35, slot: 1 };

describe('JointChip', () => {
  it('JointChip shows משוחרר for null', async () => {
    await render(<JointChip label="ימני" angle={null} />);
    expect(screen.getByText('משוחרר')).toBeTruthy();
    expect(screen.getByText('ימני')).toBeTruthy();
  });

  it('JointChip shows the angle with a degree sign', async () => {
    await render(<JointChip label="בסיס" angle={90.4} />);
    expect(screen.getByText('90°')).toBeTruthy();
  });

  it('JointChip gripper shows פתוחה when open', async () => {
    await render(<JointChip label="תפסנית" angle={80} kind="gripper" gripperOpen />);
    expect(screen.getByText('פתוחה')).toBeTruthy();
  });

  it('JointChip gripper shows סגורה when closed', async () => {
    await render(<JointChip label="תפסנית" angle={10} kind="gripper" gripperOpen={false} />);
    expect(screen.getByText('סגורה')).toBeTruthy();
  });
});

describe('BinCard', () => {
  it('BinCard shows 35% and bar width 35%', async () => {
    await render(<BinCard bin={bin} />);
    expect(screen.getByText('35%')).toBeTruthy();
    expect(screen.getByText('נייר')).toBeTruthy();
    expect(screen.getByTestId('bin-bar-fill')).toHaveStyle({ width: '35%', backgroundColor: '#2f6fd6' });
  });

  it('BinCard clamps the bar to 0..100', async () => {
    await render(<BinCard bin={{ ...bin, fillPercent: 130 }} />);
    expect(screen.getByTestId('bin-bar-fill')).toHaveStyle({ width: '100%' });
  });

  it('BinCard calls onPress', async () => {
    const onPress = jest.fn();
    await render(<BinCard bin={bin} onPress={onPress} />);
    fireEvent.press(screen.getByRole('button'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('ConnectionPill', () => {
  it('ConnectionPill unreachable text', async () => {
    await render(<ConnectionPill state="unreachable" />);
    expect(screen.getByText('השרת לא זמין')).toBeTruthy();
  });

  it('ConnectionPill labels every state', async () => {
    const cases = [
      ['connected', 'מחובר · 18ms'],
      ['connecting', 'מתחבר…'],
      ['arm-offline', 'הזרוע לא מחוברת'],
      ['no-server', 'לא הוגדר שרת'],
    ] as const;
    for (const [state, label] of cases) {
      await render(<ConnectionPill state={state} latencyMs={18} />);
      expect(screen.getByText(label)).toBeTruthy();
    }
  });
});

describe('Button', () => {
  it('Button disabled is not pressable', async () => {
    const onPress = jest.fn();
    await render(<Button label="מיון אוטומטי" variant="primary" disabled onPress={onPress} />);
    fireEvent.press(screen.getByRole('button'));
    expect(onPress).not.toHaveBeenCalled();
    expect(screen.getByRole('button')).toBeDisabled();
    expect(screen.getByRole('button')).toHaveStyle({ backgroundColor: colors.disabledFill });
  });

  it('Button presses and has a 44pt touch target', async () => {
    const onPress = jest.fn();
    await render(<Button label="שליטה ידנית" variant="secondary" onPress={onPress} />);
    fireEvent.press(screen.getByRole('button'));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button')).toHaveStyle({ minHeight: 44 });
  });

  it('Button danger uses the stop red', async () => {
    await render(<Button label="מחק" variant="danger" onPress={() => {}} />);
    expect(screen.getByRole('button')).toHaveStyle({ backgroundColor: colors.stop });
  });
});

describe('HeroHeader and EmptyState', () => {
  it('HeroHeader renders the title, the trailing slot and children', async () => {
    await render(
      <HeroHeader title="שליטה ידנית" right={<ConnectionPill state="connecting" />}>
        <Text>תוכן</Text>
      </HeroHeader>,
    );
    expect(screen.getByText('שליטה ידנית')).toBeTruthy();
    expect(screen.getByText('מתחבר…')).toBeTruthy();
    expect(screen.getByText('תוכן')).toBeTruthy();
  });

  it('EmptyState shows title, body and action', async () => {
    await render(<EmptyState icon={null} title="אין פחים" body="הוסף פח ראשון" action={<Button label="הוסף פח" variant="primary" onPress={() => {}} />} />);
    expect(screen.getByText('אין פחים')).toBeTruthy();
    expect(screen.getByText('הוסף פח ראשון')).toBeTruthy();
    expect(screen.getByText('הוסף פח')).toBeTruthy();
  });
});

describe('ArmDiagram', () => {
  const ready: ArmState = { mode: 'ready', base: 90, right: 100, left: 90, gripper: 40 };

  it('ArmDiagram released renders muted color', async () => {
    await render(<ArmDiagram state={{ ...ready, mode: 'released' }} limits={limits} />);
    expect(painted(colors.disabledContent).length).toBeGreaterThan(0);
    expect(painted(colors.teal)).toHaveLength(0);
    expect(screen.getByLabelText('תרשים הזרוע: משוחררת')).toBeTruthy();
  });

  it('ArmDiagram ready draws teal joints', async () => {
    await render(<ArmDiagram state={ready} limits={limits} />);
    expect(painted(colors.teal)).toHaveLength(3);
    expect(painted(colors.disabledContent)).toHaveLength(0);
  });

  it('armPose maps each joint range onto its visual range', () => {
    const lo = armPose({ ...ready, right: 40, left: 30 }, limits);
    const hi = armPose({ ...ready, right: 160, left: 150 }, limits);
    expect(lo.upperDeg).toBeCloseTo(125);
    expect(hi.upperDeg).toBeCloseTo(55);
    expect(lo.foreDeg).toBeCloseTo(-15);
    expect(hi.foreDeg).toBeCloseTo(50);
    expect(hi.muted).toBe(false);
  });

  it('armPose upper arm follows right, forearm follows left', () => {
    const a = armPose({ ...ready, right: 100, left: 30 }, limits);
    const b = armPose({ ...ready, right: 160, left: 30 }, limits);
    expect(b.upperDeg).not.toBeCloseTo(a.upperDeg);
    expect(b.foreDeg).toBeCloseTo(a.foreDeg);
    // Elbow sits at the end of the upper arm, wrist at the end of the forearm.
    expect(b.elbow.x).toBeGreaterThan(a.elbow.x);
    expect(b.wrist.x - b.elbow.x).toBeCloseTo(a.wrist.x - a.elbow.x);
  });

  it('armPose clamps out-of-range angles', () => {
    const p = armPose({ ...ready, right: 400, left: -50 }, limits);
    expect(p.upperDeg).toBeCloseTo(55);
    expect(p.foreDeg).toBeCloseTo(-15);
  });

  it('armPose is muted and static when released or angles are null', () => {
    const released = armPose({ ...ready, mode: 'released' }, limits);
    const unknown = armPose({ ...ready, right: null }, limits);
    for (const p of [released, unknown]) {
      expect(p.muted).toBe(true);
      expect(p.upperDeg).toBe(REST_POSE.upperDeg);
      expect(p.foreDeg).toBe(REST_POSE.foreDeg);
    }
  });
});

describe('BinCard tile', () => {
  it('BinCard tile layout shows the same percent and bar', async () => {
    await render(<BinCard bin={bin} layout="tile" />);
    expect(screen.getByText('35%')).toBeTruthy();
    expect(screen.getByText('נייר')).toBeTruthy();
    expect(screen.getByTestId('bin-bar-fill')).toHaveStyle({ width: '35%' });
  });
});

describe('review fixes', () => {
  it('JointChip gripper shows — when gripperOpen is unknown', async () => {
    await render(<JointChip label="תפסנית" angle={40} kind="gripper" />);
    expect(screen.getByText('—')).toBeTruthy();
    expect(screen.queryByText('סגורה')).toBeNull();
  });

  it('BinCard without onPress keeps its accessibility label', async () => {
    await render(<BinCard bin={bin} />);
    expect(screen.getByLabelText('נייר, מלא 35 אחוז')).toBeTruthy();
  });

  it('text uses natural (RTL-aware) alignment, never physical left/right', async () => {
    await render(
      <>
        <BinCard bin={bin} />
        <HeroHeader title="בית" />
      </>,
    );
    for (const t of ['נייר', '35%', 'בית']) {
      expect(screen.getByText(t)).not.toHaveStyle({ textAlign: 'left' });
      expect(screen.getByText(t)).not.toHaveStyle({ textAlign: 'right' });
    }
  });

  it('HeroHeader gradient id is unique per instance', async () => {
    await render(
      <>
        <HeroHeader title="א" />
        <HeroHeader title="ב" />
      </>,
    );
    const ids = hostNodes()
      .filter((n) => n.type === 'RNSVGRadialGradient')
      .map((n) => n.props.name);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
  });
});
