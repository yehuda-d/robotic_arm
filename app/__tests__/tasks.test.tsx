import { act, fireEvent, render, screen } from '@testing-library/react-native';

import type { ArmLimits, MachineStatus, RunView, Task } from '@shared/protocol';

import ControlScreen from '@/app/(tabs)/control';
import TasksScreen from '@/app/(tabs)/tasks';
import ActivityScreen from '@/app/activity';
import TaskEditor from '@/app/task-editor';
import { api, ApiError } from '@/lib/api';
import { useConnection } from '@/lib/connection';

const mockPush = jest.fn();
const mockBack = jest.fn();
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: mockBack }),
  useLocalSearchParams: () => mockParams,
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]),
}));
// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('react-native-webview', () => ({ WebView: () => null }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(() => Promise.resolve()), ImpactFeedbackStyle: { Light: 'light' } }));
jest.mock('@/lib/api', () => ({
  ...jest.requireActual('@/lib/api'),
  api: { tasks: jest.fn(), createTask: jest.fn(), updateTask: jest.fn(), deleteTask: jest.fn(), activity: jest.fn() },
}));
const mockApi = api as jest.Mocked<typeof api>;

const task: Task = {
  id: 3,
  name: 'העברת בקבוק',
  updatedAt: '',
  steps: [
    { type: 'move', base: 100, speed: 'fast' },
    { type: 'grip', open: false },
  ],
};
const run: RunView = {
  id: 9,
  taskId: 3,
  taskName: task.name,
  status: 'running',
  stepIndex: 1,
  steps: task.steps,
  startedAt: '',
  endedAt: null,
  error: null,
};
const READY: MachineStatus = { mode: 'task', phase: 'ready', armOnline: true, positionKnown: true, fault: null, run: null };
const limits: ArmLimits = {
  base: { min: 25, max: 135, home: 80 },
  right: { min: 55, max: 125, home: 90 },
  left: { min: 75, max: 105, home: 90 },
  gripper: { min: 55, max: 125, home: 120, open: 120, closed: 60 },
};
const initial = useConnection.getState();
const startTask = jest.fn();
const stopTask = jest.fn();
const send = jest.fn();
const isDisabled = (label: string) => screen.getByLabelText(label).props.accessibilityState?.disabled === true;
const setMachine = (m: Partial<MachineStatus>, fresh = true) =>
  useConnection.setState({ machine: { ...READY, ...m }, machineFresh: fresh });
const show = async (el: React.ReactElement) => {
  await render(el);
  await act(async () => {});
};

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = {};
  mockApi.tasks.mockResolvedValue([task]);
  startTask.mockResolvedValue({ ok: true });
  stopTask.mockResolvedValue({ ok: true });
  useConnection.setState(
    { ...initial, server: 'connected', armOnline: true, control: 'mine', limits, startTask, stopTask, send: send as never },
    true,
  );
  setMachine({});
});

describe('Tasks screen', () => {
  it('starts a task when the machine is ready', async () => {
    await show(<TasksScreen />);
    await fireEvent.press(screen.getByLabelText('הפעל העברת בקבוק'));
    expect(startTask).toHaveBeenCalledWith(3);
  });

  it('shows why the server refused', async () => {
    startTask.mockResolvedValue({ ok: false, message: 'מתבצעת משימה. יש לעצור אותה קודם.' });
    await show(<TasksScreen />);
    await fireEvent.press(screen.getByLabelText('הפעל העברת בקבוק'));
    expect(await screen.findByText('מתבצעת משימה. יש לעצור אותה קודם.')).toBeTruthy();
  });

  it('shows the running task, the current action and a stop', async () => {
    setMachine({ phase: 'running', run });
    await show(<TasksScreen />);
    expect(screen.getByText('מבצעת משימה')).toBeTruthy();
    expect(screen.getByText('פעולה 2 מתוך 2: סגירת תפסנית')).toBeTruthy();
    expect(isDisabled('הפעל העברת בקבוק')).toBe(true);
    await fireEvent.press(screen.getByLabelText('עצור משימה'));
    expect(stopTask).toHaveBeenCalled();
  });

  it('shows the fault and offers a reset only when the arm is back', async () => {
    const failed: RunView = { ...run, status: 'failed' };
    setMachine({ phase: 'fault', armOnline: false, fault: { code: 'X', message: 'הקשר נותק' }, run: failed });
    await show(<TasksScreen />);
    expect(screen.getByText('הקשר נותק')).toBeTruthy();
    expect(screen.getByText('העברת בקבוק: נכשלה')).toBeTruthy();
    expect(isDisabled('אישור ואיפוס')).toBe(true);
    await act(async () => setMachine({ phase: 'fault', fault: { code: 'X', message: 'הקשר נותק' }, run: failed }));
    expect(isDisabled('אישור ואיפוס')).toBe(false);
  });

  it('says so when the information is old, and blocks starting', async () => {
    setMachine({}, false);
    await show(<TasksScreen />);
    expect(screen.getByText(/המידע לא עדכני/)).toBeTruthy();
    expect(isDisabled('הפעל העברת בקבוק')).toBe(true);
  });

  it('keeps the red button active while a task runs', async () => {
    setMachine({ phase: 'running', run });
    await show(<TasksScreen />);
    await fireEvent.press(screen.getByLabelText('עצירה'));
    expect(send).toHaveBeenCalledWith('arm:stop');
  });
});

describe('Control screen during a task', () => {
  it('blocks the arrows and explains, but not the red button', async () => {
    useConnection.setState({ arm: { mode: 'moving', base: 90, right: 90, left: 90, gripper: 90 } });
    setMachine({ phase: 'running', run });
    await show(<ControlScreen />);
    expect(screen.getByText('אין שליטה ידנית בזמן משימה')).toBeTruthy();
    await fireEvent(screen.getByLabelText('סובב ימינה'), 'pressIn');
    expect(send).not.toHaveBeenCalledWith('arm:jog', expect.anything());
    await fireEvent.press(screen.getByLabelText('עצירה'));
    expect(send).toHaveBeenCalledWith('arm:stop');
  });
});

describe('Task editor', () => {
  it('builds a task from added actions, using the live arm position', async () => {
    useConnection.setState({ arm: { mode: 'ready', base: 100.4, right: 90, left: 80, gripper: 120 } });
    mockApi.createTask.mockResolvedValue(task);
    await show(<TaskEditor />);
    await fireEvent.changeText(screen.getByLabelText('שם המשימה'), 'חדשה');
    await fireEvent.press(screen.getByLabelText('הוספת תנועה'));
    await fireEvent.press(screen.getByLabelText('קח את מיקום הזרוע עכשיו'));
    await fireEvent.press(screen.getByLabelText('הוספת המתנה'));
    await fireEvent.changeText(screen.getByLabelText('שניות המתנה בפעולה 2'), '1.5');
    await fireEvent.press(screen.getByLabelText('העלאת פעולה 2'));
    await fireEvent.press(screen.getByLabelText('שמירה'));
    expect(mockApi.createTask).toHaveBeenCalledWith({
      name: 'חדשה',
      steps: [
        { type: 'wait', ms: 1500 },
        { type: 'move', speed: 'normal', base: 100, right: 90, left: 80 },
      ],
    });
    expect(mockBack).toHaveBeenCalled();
  });

  it.each(['170', 'abc'])('refuses the angle %s before sending', async (value) => {
    mockParams = { id: '3' };
    await show(<TaskEditor />);
    await fireEvent.changeText(screen.getByLabelText('זווית בסיס בפעולה 1'), value);
    await fireEvent.press(screen.getByLabelText('שמירה'));
    expect(screen.getByText(/פעולה 1: בסיס .* מחוץ לטווח/)).toBeTruthy();
    expect(mockApi.updateTask).not.toHaveBeenCalled();
  });

  it('shows the server error and stays open', async () => {
    mockParams = { id: '3' };
    mockApi.updateTask.mockRejectedValue(new ApiError(409, 'מתבצעת משימה'));
    await show(<TaskEditor />);
    await fireEvent.press(screen.getByLabelText('שמירה'));
    expect(await screen.findByText('מתבצעת משימה')).toBeTruthy();
    expect(mockBack).not.toHaveBeenCalled();
  });
});

describe('Activity screen', () => {
  it('lists events and narrows to one run', async () => {
    mockApi.activity.mockResolvedValue([
      { id: 1, at: '2026-12-26T10:00:00Z', level: 'error', kind: 'fault', code: 'NO_ACK', message: 'אין אישור', runId: 9, stepIndex: 0, actor: null, data: null },
    ]);
    await show(<ActivityScreen />);
    expect(screen.getByText('תקלה · אין אישור')).toBeTruthy();
    await fireEvent.press(screen.getByText('תקלה · אין אישור'));
    expect(mockApi.activity).toHaveBeenLastCalledWith({ problems: false, runId: 9 });
  });
});
