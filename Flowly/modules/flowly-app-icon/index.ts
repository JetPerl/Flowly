import { requireOptionalNativeModule } from 'expo-modules-core';

interface FlowlyAppIconNativeModule {
  isSupported: () => boolean;
  getAppIconName: () => string | null;
  setAppIconName: (iconName: string | null) => Promise<string | null>;
}

const nativeModule =
  requireOptionalNativeModule<FlowlyAppIconNativeModule>('FlowlyAppIcon');

export function isNativeModuleAvailable(): boolean {
  return nativeModule != null;
}

export function isSupported(): boolean {
  if (!nativeModule) {
    return false;
  }
  try {
    return nativeModule.isSupported();
  } catch {
    return false;
  }
}

export function getAppIconName(): string | null {
  if (!nativeModule) {
    return null;
  }
  try {
    return nativeModule.getAppIconName() ?? null;
  } catch {
    return null;
  }
}

export async function setAppIconName(
  iconName: string | null,
): Promise<{ appliedNatively: boolean; activeIconName: string | null }> {
  if (!nativeModule) {
    return { appliedNatively: false, activeIconName: iconName };
  }
  const activeIconName = await nativeModule.setAppIconName(iconName);
  return { appliedNatively: true, activeIconName: activeIconName ?? null };
}

