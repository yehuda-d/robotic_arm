import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import type { ArmLimits } from '@shared/protocol';

import Settings from '@/app/(tabs)/settings';
import { api } from '@/lib/api';
import { useConnection } from '@/lib/connection';
import { setServerUrl } from '@/lib/settings';

// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@/lib/settings', () => ({
  getServerUrl: jest.fn().mockResolvedValue(null),
  setServerUrl: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('@/lib/api', () => ({
  ...jest.requireActual('@/lib/api'),
  api: { simulateSort: jest.fn().mockResolvedValue(undefined) },
}));

const initial = useConnection.getState();
const limits: ArmLimits = {
  base: { min: 25, max: 135, home: 90 },
  right: { min: 40, max: 140, home: 90 },
  left: { min: 30, max: 120, home: 90 },
  gripper: { min: 0, max: 90, home: 0, open: 80, closed: 10 },
};

beforeEach(() => {
  jest.clearAllMocks();
  useConnection.setState(initial, true);
});

describe('Settings', () => {
  it('settings saves url and calls connect', async () => {
    const connect = jest.fn();
    useConnection.setState({ connect });
    await render(<Settings />);
    await fireEvent.changeText(screen.getByPlaceholderText('192.168.1.20:3000'), '10.0.0.5:3000');
    await fireEvent.press(screen.getByRole('button', { name: 'שמירה וחיבור' }));
    await waitFor(() => expect(connect).toHaveBeenCalledWith('10.0.0.5:3000'));
    expect(setServerUrl).toHaveBeenCalledWith('10.0.0.5:3000');
  });

  it('settings shows limits 25–135 for base', async () => {
    useConnection.setState({ limits });
    await render(<Settings />);
    expect(screen.getByText('25–135°')).toBeTruthy();
    expect(screen.getByText('בסיס')).toBeTruthy();
  });

  it('simulate sort calls the api when connected', async () => {
    useConnection.setState({ server: 'connected' });
    await render(<Settings />);
    await fireEvent.press(screen.getByRole('button', { name: 'מיון מדומה' }));
    await waitFor(() => expect(api.simulateSort).toHaveBeenCalled());
  });

  it('simulate sort is disabled without a server', async () => {
    await render(<Settings />);
    expect(screen.getByRole('button', { name: 'מיון מדומה' })).toBeDisabled();
  });

  it('shows the app version', async () => {
    await render(<Settings />);
    expect(screen.getByText(/גרסה/)).toBeTruthy();
  });
});
