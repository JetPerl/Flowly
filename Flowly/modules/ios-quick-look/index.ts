import { Platform } from 'react-native';
import { requireNativeModule } from 'expo';

interface IosQuickLookNativeModule {
  previewImage: (uri: string, title?: string | null) => Promise<boolean>;
}

let cachedModule: IosQuickLookNativeModule | null | undefined;

function getNativeModule(): IosQuickLookNativeModule | null {
  if (Platform.OS !== 'ios') return null;
  if (cachedModule !== undefined) {
    return cachedModule;
  }
  try {
    cachedModule = requireNativeModule<IosQuickLookNativeModule>('IosQuickLook');
    return cachedModule;
  } catch {
    cachedModule = null;
    return null;
  }
}

export function isIosQuickLookAvailable(): boolean {
  return getNativeModule() !== null;
}

export async function previewImageInIosQuickLook(
  uri: string,
  title?: string,
): Promise<boolean> {
  const nativeModule = getNativeModule();
  if (!nativeModule) return false;
  try {
    return await nativeModule.previewImage(uri, title ?? null);
  } catch {
    return false;
  }
}

