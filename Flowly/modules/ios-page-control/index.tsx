import React from 'react';
import { Platform, type ColorValue, type StyleProp, type ViewStyle } from 'react-native';
import { requireNativeModule, requireNativeView } from 'expo';

export type IosPageControlProps = {
    numberOfPages: number;
    currentPage: number;
    currentPageIndicatorTintColor?: ColorValue;
    pageIndicatorTintColor?: ColorValue;
    indicatorScale?: number;
    onPageChange?: (event: { nativeEvent: { page: number } }) => void;
    style?: StyleProp<ViewStyle>;
};

let cachedNativeView: React.ComponentType<IosPageControlProps> | null | undefined;

export function isIosPageControlAvailable(): boolean {
    if (Platform.OS !== 'ios') return false;
    if (cachedNativeView !== undefined) {
        return cachedNativeView !== null;
    }
    try {
        requireNativeModule('IosPageControl');
        cachedNativeView = requireNativeView<IosPageControlProps>(
            'IosPageControl',
            'IosPageControlView',
        );
        return true;
    } catch {
        cachedNativeView = null;
        return false;
    }
}

export const IosPageControl: React.FC<IosPageControlProps> = (props) => {
    if (!isIosPageControlAvailable() || !cachedNativeView) {
        return null;
    }
    const NativeView = cachedNativeView;
    return <NativeView {...props} />;
};

