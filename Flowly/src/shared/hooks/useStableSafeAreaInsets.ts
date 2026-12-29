import {
  initialWindowMetrics,
  useSafeAreaInsets,
  type EdgeInsets,
} from 'react-native-safe-area-context';

export function useStableSafeAreaInsets(): EdgeInsets {
  const insets = useSafeAreaInsets();
  const initial = initialWindowMetrics?.insets;
  return {
    top: insets.top > 0 ? insets.top : (initial?.top ?? 0),
    bottom: insets.bottom > 0 ? insets.bottom : (initial?.bottom ?? 0),
    left: insets.left > 0 ? insets.left : (initial?.left ?? 0),
    right: insets.right > 0 ? insets.right : (initial?.right ?? 0),
  };
}

