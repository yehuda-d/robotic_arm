import { fireEvent, render, screen } from '@testing-library/react-native';

import type { ArmLimits, Bin } from '@shared/protocol';

import Home from '@/app/(tabs)/index';
import { useConnection } from '@/lib/connection';

// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush, navigate: mockPush }) }));

const initial = useConnection.getState();
const bin = (id: number, name: string, color: string, pct: number): Bin => ({
  id,
  name,
  color,
  capacity: 10,
  count: pct / 10,
  fillPercent: pct,
  slot: id,
});
const limits: ArmLimits = {
  base: { min: 25, max: 135, home: 90 },
  right: { min: 40, max: 140, home: 90 },
  left: { min: 30, max: 120, home: 90 },
  gripper: { min: 0, max: 90, home: 0, open: 80, closed: 10 },
};

beforeEach(() => {
  mockPush.mockClear();
  useConnection.setState(initial, true);
});

describe('Home', () => {
  it('home shows 3 bins from store', async () => {
    useConnection.setState({
      server: 'connected',
      armOnline: true,
      limits,
      arm: { mode: 'ready', base: 90, right: 80, left: 70, gripper: 10 },
      bins: [bin(1, 'נייר', '#2f6fd6', 35), bin(2, 'פלסטיק', '#f2b705', 70), bin(3, 'מתכת', '#9a6238', 20)],
    });
    await render(<Home />);
    expect(screen.getByText('נייר')).toBeTruthy();
    expect(screen.getByText('פלסטיק')).toBeTruthy();
    expect(screen.getByText('מתכת')).toBeTruthy();
    expect(screen.getByText('70%')).toBeTruthy();
    expect(screen.getByText('90°')).toBeTruthy();
  });

  it('pressing a bin card opens the bin editor', async () => {
    useConnection.setState({ server: 'connected', armOnline: true, bins: [bin(7, 'נייר', '#2f6fd6', 35)] });
    await render(<Home />);
    await fireEvent.press(screen.getByRole('button', { name: /נייר/ }));
    expect(mockPush).toHaveBeenCalledWith('/editor?kind=bin&id=7');
  });

  it('home shows server-unavailable state with settings action', async () => {
    useConnection.setState({ server: 'unreachable' });
    await render(<Home />);
    expect(screen.getByRole('header', { name: 'השרת לא זמין' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'להגדרות' }));
    expect(mockPush).toHaveBeenCalledWith('/settings');
  });

  it('home with no server asks to set an address', async () => {
    await render(<Home />);
    expect(screen.getByText('הגדירו כתובת שרת')).toBeTruthy();
  });

  it('auto-sort button is disabled', async () => {
    useConnection.setState({ server: 'connected', armOnline: true });
    await render(<Home />);
    expect(screen.getByRole('button', { name: 'מיון אוטומטי' })).toBeDisabled();
    expect(screen.getByText('בקרוב')).toBeTruthy();
  });

  it('manual control navigates to the control tab', async () => {
    useConnection.setState({ server: 'connected', armOnline: true });
    await render(<Home />);
    await fireEvent.press(screen.getByRole('button', { name: 'שליטה ידנית' }));
    expect(mockPush).toHaveBeenCalledWith('/control');
  });

  it('lists the last 5 history items', async () => {
    const ev = (id: number) => ({
      id,
      wasteTypeName: `פריט ${id}`,
      binName: 'צהוב',
      binColor: '#f2b705',
      createdAt: new Date().toISOString(),
      photoUrl: null,
    });
    useConnection.setState({ server: 'connected', armOnline: true, history: [1, 2, 3, 4, 5, 6].map(ev) });
    await render(<Home />);
    expect(screen.getByText('פריט 5')).toBeTruthy();
    expect(screen.queryByText('פריט 6')).toBeNull();
  });
});
