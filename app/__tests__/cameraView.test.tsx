import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { CameraView } from '@/components/control/CameraView';
import { setApiBase } from '@/lib/api';

jest.mock('react-native-webview', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require('react-native');
  return {
    WebView: ({ source }: { source: { html: string } }) => <View testID="webview" accessibilityHint={source.html} />,
  };
});

const SERVER = 'http://192.168.1.20:3000';

beforeEach(() => {
  jest.useFakeTimers();
  setApiBase(SERVER);
});
afterEach(() => jest.useRealTimers());

const live = { online: true, fps: 12 };

describe('CameraView', () => {
  it('shows OFF when the camera is offline', async () => {
    await render(<CameraView status={{ online: false, fps: 0 }} serverConnected active />);
    expect(screen.getByText('CAM · OFF')).toBeTruthy();
    expect(screen.getByText('המצלמה לא מחוברת')).toBeTruthy();
    expect(screen.queryByTestId('webview')).toBeNull();
  });

  it('shows OFF when the server is not connected even if status says online', async () => {
    await render(<CameraView status={live} serverConnected={false} active />);
    expect(screen.getByText('CAM · OFF')).toBeTruthy();
    expect(screen.queryByTestId('webview')).toBeNull();
  });

  it('shows LIVE and the stream when online and active', async () => {
    await render(<CameraView status={live} serverConnected active />);
    expect(screen.getByText('CAM · LIVE')).toBeTruthy();
    expect(screen.getByTestId('webview').props.accessibilityHint).toContain(`${SERVER}/camera/stream`);
  });

  it('does not open the stream when not active (screen unfocused)', async () => {
    await render(<CameraView status={live} serverConnected active={false} />);
    expect(screen.queryByTestId('webview')).toBeNull();
  });

  it('shows the stalled overlay after 3 s at 0 fps', async () => {
    const { rerender } = await render(<CameraView status={{ online: true, fps: 0 }} serverConnected active />);
    await act(async () => {
      jest.advanceTimersByTime(2999);
    });
    expect(screen.queryByText('התמונה לא מתעדכנת')).toBeNull();
    await act(async () => {
      jest.advanceTimersByTime(1);
    });
    expect(screen.getByText('התמונה לא מתעדכנת')).toBeTruthy();
    expect(screen.getByText('CAM · ...')).toBeTruthy();
    expect(screen.queryByText('CAM · LIVE')).toBeNull();
    await rerender(<CameraView status={{ online: true, fps: 12 }} serverConnected active />);
    expect(screen.queryByText('התמונה לא מתעדכנת')).toBeNull();
  });

  it('tapping live video opens fullscreen and סגור closes it', async () => {
    await render(<CameraView status={live} serverConnected active />);
    expect(screen.getAllByTestId('webview')).toHaveLength(1);
    await fireEvent.press(screen.getByLabelText('וידאו מהמצלמה, לחצו להגדלה'));
    expect(screen.getAllByTestId('webview')).toHaveLength(2);
    await fireEvent.press(screen.getByText('סגור'));
    expect(screen.getAllByTestId('webview')).toHaveLength(1);
    expect(screen.queryByText('סגור')).toBeNull();
  });

  it('does not open fullscreen while OFF', async () => {
    await render(<CameraView status={{ online: false, fps: 0 }} serverConnected active />);
    expect(screen.queryByLabelText('וידאו מהמצלמה, לחצו להגדלה')).toBeNull();
    expect(screen.queryByText('סגור')).toBeNull();
  });
});
