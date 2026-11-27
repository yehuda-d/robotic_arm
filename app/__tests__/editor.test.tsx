import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { BIN_PALETTE, type Bin, type WasteType } from '@shared/protocol';

import Editor from '@/app/editor';
import { api, ApiError } from '@/lib/api';
import { useConnection } from '@/lib/connection';

const mockBack = jest.fn();
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: mockBack, push: jest.fn() }),
  useLocalSearchParams: () => mockParams,
}));
// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(),
  requestMediaLibraryPermissionsAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@/lib/api', () => ({
  ...jest.requireActual('@/lib/api'),
  api: {
    wasteTypes: jest.fn(),
    createWasteType: jest.fn(),
    updateWasteType: jest.fn(),
    deleteWasteType: jest.fn(),
    uploadPhoto: jest.fn(),
    createBin: jest.fn(),
    updateBin: jest.fn(),
    deleteBin: jest.fn(),
    emptyBin: jest.fn(),
  },
}));
// eslint-disable-next-line @typescript-eslint/no-require-imports
const picker = require('expo-image-picker');

const bins: Bin[] = [
  { id: 1, name: 'פלסטיק', color: '#2f6fd6', capacity: 20, count: 5, fillPercent: 25, slot: 0 },
  { id: 2, name: 'נייר', color: '#f2b705', capacity: 20, count: 4, fillPercent: 20, slot: 1 },
];
const waste: WasteType = { id: 10, name: 'בקבוק', binId: 1, photoUrl: null };

const flush = () =>
  act(async () => {
    await Promise.resolve();
  });

beforeEach(() => {
  mockBack.mockClear();
  mockParams = {};
  Object.values(api).forEach((f) => (f as jest.Mock).mockReset());
  Object.values(picker).forEach((f) => (f as jest.Mock).mockReset());
  (api.wasteTypes as jest.Mock).mockResolvedValue([waste]);
  useConnection.setState({ bins });
});

describe('editor', () => {
  it('save new waste type calls create then uploadPhoto when photo chosen', async () => {
    mockParams = { kind: 'waste' };
    (api.createWasteType as jest.Mock).mockResolvedValue({ ...waste, id: 20, name: 'חדש' });
    (api.uploadPhoto as jest.Mock).mockResolvedValue({});
    picker.requestMediaLibraryPermissionsAsync.mockResolvedValue({ granted: true });
    picker.launchImageLibraryAsync.mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///p.jpg' }] });
    await render(<Editor />);
    await flush();
    expect(screen.getByText('הוסף חדש')).toBeTruthy();
    await fireEvent.changeText(screen.getByPlaceholderText('שם הפסולת'), 'חדש');
    await fireEvent.press(screen.getByLabelText('נייר'));
    await fireEvent.press(screen.getByText('בחר מהגלריה'));
    await flush();
    await fireEvent.press(screen.getByText('שמירה'));
    await flush();
    expect(api.createWasteType).toHaveBeenCalledWith({ name: 'חדש', binId: 2 });
    expect(api.uploadPhoto).toHaveBeenCalledWith(20, 'file:///p.jpg');
    expect((api.createWasteType as jest.Mock).mock.invocationCallOrder[0]).toBeLessThan(
      (api.uploadPhoto as jest.Mock).mock.invocationCallOrder[0],
    );
    expect(mockBack).toHaveBeenCalled();
  });

  it('shows a Hebrew message when photo permission is denied', async () => {
    mockParams = { kind: 'waste' };
    picker.requestCameraPermissionsAsync.mockResolvedValue({ granted: false });
    await render(<Editor />);
    await flush();
    await fireEvent.press(screen.getByText('צלם'));
    await flush();
    expect(screen.getByText('אין הרשאה למצלמה. אפשר לאשר בהגדרות המכשיר.')).toBeTruthy();
    expect(picker.launchCameraAsync).not.toHaveBeenCalled();
  });

  it('deleting a bin with waste types shows the server message', async () => {
    mockParams = { kind: 'bin', id: '1' };
    (api.deleteBin as jest.Mock).mockRejectedValue(new ApiError(409, 'לא ניתן למחוק פח שיש בו סוגי פסולת'));
    await render(<Editor />);
    await flush();
    expect(screen.getByText('ערוך קיים')).toBeTruthy();
    await fireEvent.press(screen.getByText('מחיקה'));
    expect(screen.getByText('למחוק את פלסטיק?')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('אישור מחיקה'));
    await flush();
    expect(api.deleteBin).toHaveBeenCalledWith(1);
    expect(screen.getByText('לא ניתן למחוק פח שיש בו סוגי פסולת')).toBeTruthy();
    expect(mockBack).not.toHaveBeenCalled();
  });

  it('bin color choices are the 6 palette colors', async () => {
    mockParams = { kind: 'bin' };
    await render(<Editor />);
    await flush();
    const swatches = screen.getAllByLabelText(/^צבע /);
    expect(swatches).toHaveLength(6);
    expect(swatches.map((s) => s.props.testID)).toEqual(BIN_PALETTE.map((c) => `swatch-${c}`));
  });

  it('empty bin button shows the new fill', async () => {
    mockParams = { kind: 'bin', id: '1' };
    (api.emptyBin as jest.Mock).mockResolvedValue({ ...bins[0], count: 0, fillPercent: 0 });
    await render(<Editor />);
    await flush();
    expect(screen.getByText('מלא 25%')).toBeTruthy();
    await fireEvent.press(screen.getByText('רוקן פח'));
    await flush();
    expect(api.emptyBin).toHaveBeenCalledWith(1);
    expect(screen.getByText('מלא 0%')).toBeTruthy();
  });

  it('saves an edited bin with updateBin', async () => {
    mockParams = { kind: 'bin', id: '1' };
    (api.updateBin as jest.Mock).mockResolvedValue(bins[0]);
    await render(<Editor />);
    await flush();
    await fireEvent.changeText(screen.getByPlaceholderText('שם'), 'פלסטיק 2');
    await fireEvent.press(screen.getByText('שמירה'));
    await flush();
    expect(api.updateBin).toHaveBeenCalledWith(1, { name: 'פלסטיק 2', color: '#2f6fd6', capacity: 20 });
    expect(mockBack).toHaveBeenCalled();
  });

  it('shows server errors inline on save', async () => {
    mockParams = { kind: 'bin' };
    (api.createBin as jest.Mock).mockRejectedValue(new ApiError(409, 'שם הפח כבר קיים'));
    await render(<Editor />);
    await flush();
    await fireEvent.changeText(screen.getByPlaceholderText('שם'), 'פלסטיק');
    await fireEvent.press(screen.getByText('שמירה'));
    await flush();
    expect(screen.getByText('שם הפח כבר קיים')).toBeTruthy();
  });

  it('retry after a failed photo upload updates instead of creating a duplicate', async () => {
    mockParams = { kind: 'waste' };
    (api.createWasteType as jest.Mock).mockResolvedValue({ ...waste, id: 20, name: 'חדש' });
    (api.updateWasteType as jest.Mock).mockResolvedValue({ ...waste, id: 20, name: 'חדש' });
    (api.uploadPhoto as jest.Mock).mockRejectedValueOnce(new ApiError(500, 'העלאה נכשלה')).mockResolvedValue({});
    picker.requestMediaLibraryPermissionsAsync.mockResolvedValue({ granted: true });
    picker.launchImageLibraryAsync.mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///p.jpg' }] });
    await render(<Editor />);
    await flush();
    await fireEvent.changeText(screen.getByPlaceholderText('שם הפסולת'), 'חדש');
    await fireEvent.press(screen.getByText('בחר מהגלריה'));
    await flush();
    await fireEvent.press(screen.getByText('שמירה'));
    await flush();
    expect(screen.getByText('העלאה נכשלה')).toBeTruthy();
    expect(mockBack).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText('שמירה'));
    await flush();
    expect(api.createWasteType).toHaveBeenCalledTimes(1);
    expect(api.updateWasteType).toHaveBeenCalledWith(20, { name: 'חדש', binId: 1 });
    expect(api.uploadPhoto).toHaveBeenCalledTimes(2);
    expect(mockBack).toHaveBeenCalled();
  });

  it('edit existing waste prefills and saves with updateWasteType', async () => {
    mockParams = { kind: 'waste', id: '10' };
    (api.updateWasteType as jest.Mock).mockResolvedValue(waste);
    await render(<Editor />);
    await flush();
    expect(screen.getByDisplayValue('בקבוק')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('נייר'));
    await fireEvent.press(screen.getByText('שמירה'));
    await flush();
    expect(api.updateWasteType).toHaveBeenCalledWith(10, { name: 'בקבוק', binId: 2 });
    expect(api.createWasteType).not.toHaveBeenCalled();
    expect(mockBack).toHaveBeenCalled();
  });

  it('deleting a waste type calls delete then goes back', async () => {
    mockParams = { kind: 'waste', id: '10' };
    (api.deleteWasteType as jest.Mock).mockResolvedValue(undefined);
    await render(<Editor />);
    await flush();
    await fireEvent.press(screen.getByText('מחיקה'));
    expect(screen.getByText('למחוק את בקבוק?')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('אישור מחיקה'));
    await flush();
    expect(api.deleteWasteType).toHaveBeenCalledWith(10);
    expect(mockBack).toHaveBeenCalled();
  });

  it('shows not-found for an unknown waste id and loading for bins not yet loaded', async () => {
    mockParams = { kind: 'waste', id: '99' };
    const r = await render(<Editor />);
    await flush();
    expect(screen.getByText('סוג הפסולת לא נמצא')).toBeTruthy();
    r.unmount();
    useConnection.setState({ bins: [] });
    mockParams = { kind: 'bin', id: '1' };
    await render(<Editor />);
    expect(screen.getByLabelText('טוען')).toBeTruthy();
    await act(async () => useConnection.setState({ bins }));
    expect(screen.getByDisplayValue('פלסטיק')).toBeTruthy();
  });
});
