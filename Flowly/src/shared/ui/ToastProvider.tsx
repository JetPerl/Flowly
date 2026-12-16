import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/shared/theme';

export type ToastTone = 'info' | 'success' | 'warning' | 'error';

export interface ToastOptions {
  message: string;
  tone?: ToastTone;
  durationMs?: number;
}

interface ActiveToast {
  id: number;
  message: string;
  tone: ToastTone;
}

interface ToastContextValue {
  showToast: (options: ToastOptions | string) => void;
  hideToast: () => void;
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

const DEFAULT_DURATION_MS = 3200;

export function ToastProvider({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<ActiveToast | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seqRef = useRef(0);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const hideToast = useCallback(() => {
    clearTimer();
    setToast(null);
  }, [clearTimer]);

  const showToast = useCallback(
    (input: ToastOptions | string) => {
      const options: ToastOptions = typeof input === 'string' ? { message: input } : input;
      const trimmed = options.message.trim();
      if (!trimmed) return;

      clearTimer();
      seqRef.current += 1;
      setToast({
        id: seqRef.current,
        message: trimmed,
        tone: options.tone ?? 'info',
      });

      const duration = options.durationMs ?? DEFAULT_DURATION_MS;
      if (duration > 0) {
        timerRef.current = setTimeout(() => {
          setToast(null);
          timerRef.current = null;
        }, duration);
      }
    },
    [clearTimer],
  );

  useEffect(() => {
    return () => clearTimer();
  }, [clearTimer]);

  const value = useMemo<ToastContextValue>(
    () => ({ showToast, hideToast }),
    [showToast, hideToast],
  );

  const toneStyle = useMemo(() => {
    if (!toast) return null;
    switch (toast.tone) {
      case 'success':
        return { icon: 'checkmark-circle' as const, accent: colors.success };
      case 'warning':
        return { icon: 'warning' as const, accent: colors.warning };
      case 'error':
        return { icon: 'alert-circle' as const, accent: colors.danger };
      default:
        return { icon: 'information-circle' as const, accent: colors.primary };
    }
  }, [colors.danger, colors.primary, colors.success, colors.warning, toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      {toast && toneStyle ? (
        <View
          pointerEvents="box-none"
          style={[styles.overlay, { top: insets.top + SPACING.xs }]}
        >
          <Pressable
            onPress={hideToast}
            style={[
              styles.banner,
              {
                backgroundColor: colors.elevatedSurface,
                borderColor: colors.cardBorder,
              },
            ]}
          >
            <Ionicons name={toneStyle.icon} size={20} color={toneStyle.accent} />
            <Text style={[styles.message, { color: colors.textMain }]} numberOfLines={3}>
              {toast.message}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within ToastProvider');
  }
  return ctx;
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    left: SPACING.md,
    right: SPACING.md,
    zIndex: 9999,
    alignItems: 'center',
  },
  banner: {
    width: '100%',
    maxWidth: 460,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADII.lg,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  message: {
    ...TYPOGRAPHY.caption,
    flex: 1,
    fontWeight: '500',
  },
});

