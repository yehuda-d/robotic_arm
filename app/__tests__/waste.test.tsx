import { act, fireEvent, render, screen } from '@testing-library/react-native';

import type { Bin, WasteType } from '@shared/protocol';

import WasteScreen from '@/app/(tabs)/waste';
import { api } from '@/lib/api';
import { useConnection } from '@/lib/connection';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: jest.fn() }),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, []),
}));
// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@/lib/api', () => ({
  ...jest.requireActual('@/lib/api'),
  api: { wasteTypes: jest.fn() },
}));

const bins: Bin[] = [
  { id: 1, name: 'פלסטיק', color: '#2f6fd6', capacity: 20, count: 2, fillPercent: 10, slot: 0 },
  { id: 2, name: 'נייר', color: '#f2b705', capacity: 20, count: 4, fillPercent: 20, slot: 1 },
];
const wastes: WasteType[] = [
  { id: 10, name: 'בקבוק', binId: 1, photoUrl: null },
  { id: 11, name: 'קופסה', binId: 2, photoUrl: null },
];

beforeEach(() => {
  jest.useFakeTimers();
  mockPush.mockClear();
  (api.wasteTypes as jest.Mock).mockReset().mockResolvedValue(wastes);
  useConnection.setState({ bins });
});
afterEach(() => jest.useRealTimers());

const flush = () =>
  act(async () => {
    await Promise.resolve();
  });

describe('waste list', () => {
  it('search calls api with q after debounce', async () => {
    await render(<WasteScreen />);
    await flush();
    (api.wasteTypes as jest.Mock).mockClear();
    await fireEvent.changeText(screen.getByPlaceholderText('חיפוש פסולת…'), 'בק');
    expect(api.wasteTypes).not.toHaveBeenCalled();
    await act(async () => {
      jest.advanceTimersByTime(250);
    });
    expect(api.wasteTypes).toHaveBeenCalledWith('בק');
  });

  it('row shows bin name', async () => {
    await render(<WasteScreen />);
    await flush();
    expect(screen.getByText('בקבוק')).toBeTruthy();
    expect(screen.getByText('פח: פלסטיק')).toBeTruthy();
    expect(screen.getByText('פח: נייר')).toBeTruthy();
  });

  it('row and FAB open the editor', async () => {
    await render(<WasteScreen />);
    await flush();
    await fireEvent.press(screen.getByText('בקבוק'));
    expect(mockPush).toHaveBeenCalledWith('/editor?kind=waste&id=10');
    await fireEvent.press(screen.getByLabelText('הוספת פסולת'));
    expect(mockPush).toHaveBeenCalledWith('/editor?kind=waste');
  });

  it('shows an empty state when nothing matches', async () => {
    (api.wasteTypes as jest.Mock).mockResolvedValue([]);
    await render(<WasteScreen />);
    await flush();
    expect(screen.getByText('אין סוגי פסולת')).toBeTruthy();
  });
});
