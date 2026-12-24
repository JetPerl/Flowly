import React from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  APP_FONT_FAMILY,
  MODAL_TYPOGRAPHY,
  useModalPalette,
  useThemeColors,
} from '@/shared/theme';
import { ENTITY_COLORS, resolveTagIconGlyph } from './entityConstants';

export const CrudSectionCard: React.FC<{
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}> = ({ children, style }) => {
  const modalPalette = useModalPalette();
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: modalPalette.block,
          borderColor: modalPalette.blockBorder,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
};

export const CrudGroupedCard: React.FC<{
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}> = ({ children, style }) => {
  const modalPalette = useModalPalette();
  return (
    <View
      style={[
        styles.groupedCard,
        {
          backgroundColor: modalPalette.block,
          borderColor: modalPalette.blockBorder,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
};

export const CrudSectionHeader: React.FC<{
  title: string;
}> = ({ title }) => {
  const modalPalette = useModalPalette();
  return (
    <Text style={[styles.sectionHeader, { color: modalPalette.textSecondary }]}>
      {title}
    </Text>
  );
};

export const CrudHelperText: React.FC<{
  text: string;
}> = ({ text }) => {
  const modalPalette = useModalPalette();
  return (
    <Text style={[styles.helperText, { color: modalPalette.textSecondary }]}>
      {text}
    </Text>
  );
};

export const CrudRow: React.FC<{
  label: string;
  right?: React.ReactNode;
  left?: React.ReactNode;
  onPress?: () => void;
  showDivider?: boolean;
  disabled?: boolean;
}> = ({ label, right, left, onPress, showDivider = false, disabled = false }) => {
  const colors = useThemeColors();
  const modalPalette = useModalPalette();
  const content = (
    <View
      style={[
        styles.groupedRow,
        showDivider && {
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.divider,
        },
      ]}
    >
      {left ? <View style={styles.groupedRowLeft}>{left}</View> : null}
      <Text
        style={[
          styles.groupedRowLabel,
          { color: disabled ? colors.disabledText : modalPalette.textPrimary },
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
      {right ? <View style={styles.groupedRowRight}>{right}</View> : null}
    </View>
  );

  if (onPress) {
    return (
      <TouchableOpacity
        activeOpacity={0.65}
        onPress={onPress}
        disabled={disabled}
      >
        {content}
      </TouchableOpacity>
    );
  }

  return content;
};

export const CrudFieldLabel: React.FC<{
  label: string;
  hint?: string;
}> = ({ label, hint }) => {
  const modalPalette = useModalPalette();
  return (
    <View style={styles.labelRow}>
      <Text style={[styles.label, { color: modalPalette.textSecondary }]}>{label}</Text>
      {hint ? (
        <Text style={[styles.labelHint, { color: modalPalette.textSecondary }]}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
};

export const CrudColorDot: React.FC<{
  color: string;
  size?: number;
}> = ({ color, size = 20 }) => (
  <View
    style={{
      width: size,
      height: size,
      borderRadius: size / 2,
      backgroundColor: color,
    }}
  />
);

export const CrudPreviewSlot: React.FC<{
  children: React.ReactNode;
}> = ({ children }) => <View style={styles.previewSlot}>{children}</View>;

export const CrudColorPicker: React.FC<{
  value: string;
  onChange: (hex: string) => void;
}> = ({ value, onChange }) => {
  const colors = useThemeColors();
  const normalized = (value || '').trim().toUpperCase();

  return (
    <View style={styles.colorGrid}>
      {ENTITY_COLORS.map((hex) => {
        const selected = hex.toUpperCase() === normalized;
        return (
          <TouchableOpacity
            key={hex}
            activeOpacity={0.8}
            onPress={() => onChange(hex)}
            style={[
              styles.colorSwatchWrap,
              selected && {
                borderColor: colors.textMain,
                borderWidth: 2,
              },
            ]}
          >
            <View style={[styles.colorSwatch, { backgroundColor: hex }]}>
              {selected ? (
                <Ionicons name="checkmark" size={16} color="#FFFFFF" />
              ) : null}
            </View>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

export const TagIconBadge: React.FC<{
  icon?: string | null;
  color?: string | null;
  size?: number;
}> = ({ icon, color, size = 34 }) => {
  const colors = useThemeColors();
  const resolvedColor = color || (colors.isDark ? '#94A3B8' : '#64748B');
  const glyph = resolveTagIconGlyph(icon);
  const trimmedColor = color?.trim();
  const bg =
    trimmedColor && /^#[0-9a-fA-F]{6}$/.test(trimmedColor)
      ? `${trimmedColor}${colors.isDark ? '26' : '1C'}`
      : colors.iconSurface;

  return (
    <View
      style={[
        styles.tagBadge,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: bg,
        },
      ]}
    >
      <Ionicons name={glyph} size={Math.round(size * 0.56)} color={resolvedColor} />
    </View>
  );
};

export const CrudPrimaryButton: React.FC<{
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  accentColor?: string;
}> = ({ label, onPress, loading, disabled, accentColor }) => {
  const colors = useThemeColors();
  const bg = accentColor || colors.income || '#2BAF8C';
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      disabled={disabled || loading}
      onPress={onPress}
      style={[
        styles.primaryButton,
        {
          backgroundColor: bg,
          opacity: disabled || loading ? 0.55 : 1,
        },
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color="#FFFFFF" />
      ) : (
        <Text style={styles.primaryButtonText}>{label}</Text>
      )}
    </TouchableOpacity>
  );
};

export const CrudSecondaryButton: React.FC<{
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  tone?: 'neutral' | 'warning' | 'danger';
  disabled?: boolean;
}> = ({ label, icon, onPress, tone = 'neutral', disabled }) => {
  const colors = useThemeColors();
  const tint =
    tone === 'danger'
      ? colors.danger
      : tone === 'warning'
        ? colors.warning
        : colors.textMain;
  const bg =
    tone === 'danger'
      ? colors.dangerSoft
      : tone === 'warning'
        ? colors.warningSoft
        : colors.isDark
          ? 'rgba(255, 255, 255, 0.07)'
          : 'rgba(15, 23, 42, 0.05)';

  return (
    <TouchableOpacity
      activeOpacity={0.8}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.secondaryButton,
        { backgroundColor: bg, opacity: disabled ? 0.55 : 1 },
      ]}
    >
      <Ionicons name={icon} size={18} color={tint} />
      <Text style={[styles.secondaryButtonText, { color: tint }]}>{label}</Text>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    marginBottom: 14,
  },
  groupedCard: {
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    marginBottom: 14,
  },
  sectionHeader: {
    ...MODAL_TYPOGRAPHY.secondary,
    marginHorizontal: 14,
    marginBottom: 6,
    marginTop: 4,
  },
  helperText: {
    ...MODAL_TYPOGRAPHY.secondary,
    marginHorizontal: 14,
    marginTop: -6,
    marginBottom: 16,
  },
  groupedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 50,
    paddingHorizontal: 16,
    paddingVertical: 11,
  },
  groupedRowLeft: {
    marginRight: 12,
  },
  groupedRowLabel: {
    flex: 1,
    ...MODAL_TYPOGRAPHY.rowTitle,
  },
  groupedRowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginLeft: 12,
  },
  previewSlot: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  label: {
    ...MODAL_TYPOGRAPHY.secondaryMedium,
    letterSpacing: 0.2,
  },
  labelHint: {
    ...MODAL_TYPOGRAPHY.secondary,
    opacity: 0.8,
  },
  colorGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  colorSwatchWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 2,
  },
  colorSwatch: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tagBadge: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButton: {
    height: 50,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  primaryButtonText: {
    fontFamily: APP_FONT_FAMILY,
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  secondaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 46,
    borderRadius: 14,
    marginTop: 10,
  },
  secondaryButtonText: {
    ...MODAL_TYPOGRAPHY.rowTitleMedium,
  },
});
