import React, { useCallback, useMemo } from 'react';
import { Stack, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import {
  ScrollView,
  StatusBar,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import CategoryIcon from '@/components/CategoryIcon';
import {
  findIconPackById,
  resolveTagIconGlyph,
  type AppearanceEntity,
} from '@/components/crud/entityConstants';
import { usePickerSessionStore } from '@/features/pickers';
import { MODAL_TYPOGRAPHY, useModalPalette } from '@/shared/theme';
import { createModalHeaderButtons } from '@/shared/ui';

export default function IconPackDetailModal() {
  const router = useRouter();
  const navigation = useNavigation();
  const params = useLocalSearchParams();
  const modalPalette = useModalPalette();

  const sessionId =
    typeof params.sessionId === 'string' && params.sessionId.trim()
      ? params.sessionId
      : undefined;
  const entity: AppearanceEntity =
    params.entity === 'account' || params.entity === 'category' || params.entity === 'tag'
      ? params.entity
      : 'category';
  const packId = typeof params.packId === 'string' ? params.packId : '';
  const selectedIcon =
    typeof params.selectedIcon === 'string' ? params.selectedIcon.trim().toLowerCase() : '';

  const resolveAppearancePicker = usePickerSessionStore(s => s.resolveAppearancePicker);

  const pack = useMemo(() => findIconPackById(entity, packId), [entity, packId]);
  const icons = useMemo(() => pack?.icons ?? [], [pack]);

  const handleSelectIcon = useCallback(
    (iconName: string) => {
      if (sessionId) {
        resolveAppearancePicker(sessionId, { icon: iconName });
      }
      // Close the entire appearance-picker modal stack back to the calling form modal
      const transactionStackNav = navigation.getParent()?.getParent();
      if (transactionStackNav && transactionStackNav.canGoBack()) {
        transactionStackNav.goBack();
      } else {
        router.back();
      }
    },
    [navigation, resolveAppearancePicker, router, sessionId],
  );

  const headerButtons = useMemo(
    () =>
      createModalHeaderButtons({
        tintColor: modalPalette.textPrimary,
        onClose: () => router.back(),
      }),
    [modalPalette.textPrimary, router],
  );

  const modalBg = modalPalette.background;
  const defaultIconTint = modalPalette.isDark ? '#CBD5E1' : '#4A4F57';
  const selectedBg = modalPalette.textPrimary;
  const selectedIconTint = modalBg;

  return (
    <View style={[styles.container, { backgroundColor: modalBg }]}>
      <StatusBar barStyle={modalPalette.isDark ? 'light-content' : 'dark-content'} />
      <Stack.Screen
        options={{
          title: 'Иконки',
          headerShown: true,
          headerTransparent: true,
          headerShadowVisible: false,
          headerTintColor: modalPalette.textPrimary,
          headerTitleStyle: {
            ...MODAL_TYPOGRAPHY.headerTitle,
            color: modalPalette.textPrimary,
          },
          contentStyle: { backgroundColor: modalBg },
          ...headerButtons,
        }}
      />

      <ScrollView
        contentContainerStyle={styles.grid}
        contentInsetAdjustmentBehavior="automatic"
        showsVerticalScrollIndicator={false}
      >
        {icons.map(iconName => {
          const isSelected = iconName.toLowerCase() === selectedIcon;
          const tint = isSelected ? selectedIconTint : defaultIconTint;
          return (
            <TouchableOpacity
              key={iconName}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel={iconName}
              accessibilityState={{ selected: isSelected }}
              onPress={() => handleSelectIcon(iconName)}
              style={styles.iconSlot}
            >
              <View
                style={[
                  styles.iconCircle,
                  isSelected && { backgroundColor: selectedBg },
                ]}
              >
                {entity === 'tag' ? (
                  <Ionicons
                    name={resolveTagIconGlyph(iconName)}
                    size={28}
                    color={tint}
                  />
                ) : (
                  <CategoryIcon
                    name={iconName}
                    color={tint}
                    backgroundColor="transparent"
                    size={36}
                  />
                )}
              </View>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 36,
  },
  iconSlot: {
    width: '14.2857%',
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  iconCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
