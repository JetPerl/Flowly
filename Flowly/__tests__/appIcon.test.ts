import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  getAppIconName,
  isNativeModuleAvailable,
  setAppIconName,
} from '../modules/flowly-app-icon';
import {
  APP_ICON_STORAGE_KEY,
  useAppIconStore,
} from '../src/features/appearance/appIcon';

jest.mock('../assets/app_icon_light.png', () => 1);
jest.mock('../assets/app_icon_dark.png', () => 2);

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(() => Promise.resolve()),
}));

jest.mock('../modules/flowly-app-icon', () => ({
  isNativeModuleAvailable: jest.fn(),
  isSupported: jest.fn(),
  getAppIconName: jest.fn(),
  setAppIconName: jest.fn(),
}));

const mockGetItem = AsyncStorage.getItem as jest.Mock;
const mockSetItem = AsyncStorage.setItem as jest.Mock;
const mockIsNativeAvailable = isNativeModuleAvailable as jest.Mock;
const mockGetAppIconName = getAppIconName as jest.Mock;
const mockSetAppIconName = setAppIconName as jest.Mock;

describe('useAppIconStore', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useAppIconStore.setState({
      iconId: 'default',
      hydrated: false,
      isChanging: false,
    });
  });

  it('hydrates from native module when available and syncs AsyncStorage', async () => {
    mockIsNativeAvailable.mockReturnValue(true);
    mockGetAppIconName.mockReturnValue('AppIconDark');

    await useAppIconStore.getState().hydrate();

    expect(useAppIconStore.getState().iconId).toBe('dark');
    expect(useAppIconStore.getState().hydrated).toBe(true);
    expect(mockSetItem).toHaveBeenCalledWith(APP_ICON_STORAGE_KEY, 'dark');
    expect(mockGetItem).not.toHaveBeenCalled();
  });

  it('falls back to AsyncStorage when native module is unavailable', async () => {
    mockIsNativeAvailable.mockReturnValue(false);
    mockGetItem.mockResolvedValue('dark');

    await useAppIconStore.getState().hydrate();

    expect(useAppIconStore.getState().iconId).toBe('dark');
    expect(useAppIconStore.getState().hydrated).toBe(true);
    expect(mockGetAppIconName).not.toHaveBeenCalled();
  });

  it('switches to dark icon natively and persists preference', async () => {
    mockIsNativeAvailable.mockReturnValue(true);
    mockSetAppIconName.mockResolvedValue({
      appliedNatively: true,
      activeIconName: 'AppIconDark',
    });

    const result = await useAppIconStore.getState().setAppIcon('dark');

    expect(result).toEqual({ ok: true, appliedNatively: true });
    expect(mockSetAppIconName).toHaveBeenCalledWith('AppIconDark');
    expect(mockSetItem).toHaveBeenCalledWith(APP_ICON_STORAGE_KEY, 'dark');
    expect(useAppIconStore.getState().iconId).toBe('dark');
    expect(useAppIconStore.getState().isChanging).toBe(false);
  });

  it('restores default icon by passing null to native module', async () => {
    useAppIconStore.setState({ iconId: 'dark' });
    mockIsNativeAvailable.mockReturnValue(true);
    mockSetAppIconName.mockResolvedValue({
      appliedNatively: true,
      activeIconName: null,
    });

    const result = await useAppIconStore.getState().setAppIcon('default');

    expect(result).toEqual({ ok: true, appliedNatively: true });
    expect(mockSetAppIconName).toHaveBeenCalledWith(null);
    expect(mockSetItem).toHaveBeenCalledWith(APP_ICON_STORAGE_KEY, 'default');
    expect(useAppIconStore.getState().iconId).toBe('default');
  });

  it('saves preference with appliedNatively=false when native module is missing', async () => {
    mockIsNativeAvailable.mockReturnValue(false);
    mockSetAppIconName.mockResolvedValue({
      appliedNatively: false,
      activeIconName: 'AppIconDark',
    });

    const result = await useAppIconStore.getState().setAppIcon('dark');

    expect(result).toEqual({ ok: true, appliedNatively: false });
    expect(mockSetItem).toHaveBeenCalledWith(APP_ICON_STORAGE_KEY, 'dark');
    expect(useAppIconStore.getState().iconId).toBe('dark');
  });

  it('preserves previous icon state when native change fails', async () => {
    mockIsNativeAvailable.mockReturnValue(true);
    mockSetAppIconName.mockRejectedValue(new Error('iOS rejected icon change'));

    const result = await useAppIconStore.getState().setAppIcon('dark');

    expect(result).toEqual({
      ok: false,
      appliedNatively: false,
      error: 'iOS rejected icon change',
    });
    expect(useAppIconStore.getState().iconId).toBe('default');
    expect(useAppIconStore.getState().isChanging).toBe(false);
    expect(mockSetItem).not.toHaveBeenCalled();
  });
});

