import React, { useCallback } from 'react';
import {
  Alert,
  Keyboard,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Stack } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAuth } from '@/auth/AuthContext';
import {
  APP_FONT_FAMILY,
  SCREEN_HORIZONTAL_PADDING,
  usePagePalette,
} from '@/shared/theme';
import {
  OnboardingBottomBar,
  SoftCheckmarkIcon,
  useOnboardingBottomMetrics,
} from '../components/OnboardingShared';
import { ONBOARDING_GUIDE_ITEMS } from '../domain/onboardingHelpers';
import { useOnboardingFlow } from '../OnboardingFlowContext';
import { useFirstOperationTourStore } from '../store/firstOperationTourStore';

export function OnboardingReadyScreen() {
  const pagePalette = usePagePalette();
  const { updateProfile } = useAuth();
  const { fullName, savedNameRef, submitting, setSubmitting } =
    useOnboardingFlow();
  const { insets, bottomBarPaddingBottom, bottomBlurHeight, scrollBottomPadding } =
    useOnboardingBottomMetrics();

  const handleFinish = useCallback(async () => {
    Keyboard.dismiss();
    setSubmitting(true);
    try {
      const trimmedName = fullName.trim();
      useFirstOperationTourStore.getState().startTour();
      await updateProfile({
        onboardingCompleted: true,
        ...(trimmedName && trimmedName !== savedNameRef.current
          ? { fullName: trimmedName }
          : {}),
      });
    } catch (e: unknown) {
      useFirstOperationTourStore.getState().dismissTour();
      const msg =
        e instanceof Error
          ? e.message
          : 'Не удалось завершить настройку. Попробуйте ещё раз';
      Alert.alert('Ошибка', msg);
    } finally {
      setSubmitting(false);
    }
  }, [fullName, savedNameRef, setSubmitting, updateProfile]);

  const accentCheckBg = pagePalette.isDark ? '#FFFFFF' : '#111827';
  const accentCheckFg = pagePalette.isDark ? '#111827' : '#FFFFFF';

  return (
    <View style={[styles.container, { backgroundColor: pagePalette.background }]}>
      <StatusBar barStyle={pagePalette.isDark ? 'light-content' : 'dark-content'} />
      <Stack.Screen
        options={{
          title: '',
        }}
      />

      <ScrollView
        style={styles.flex}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Platform.OS === 'ios' ? 16 : insets.top + 56 + 16,
            paddingBottom: scrollBottomPadding,
          },
        ]}
        indicatorStyle={pagePalette.isDark ? 'white' : 'black'}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.heroCenter}>
          <View
            style={[styles.readyBadge, { backgroundColor: accentCheckBg }]}
          >
            <SoftCheckmarkIcon
              size={34}
              color={accentCheckFg}
              strokeWidth={2.5}
            />
          </View>
        </View>

        <Text style={[styles.title, { color: pagePalette.textPrimary }]}>
          Всё готово!
        </Text>
        <Text style={[styles.subtitle, { color: pagePalette.textSecondary }]}>
          Несколько приёмов, которые сделают работу с Flowly ещё удобнее
        </Text>

        <View
          style={[
            styles.guideCard,
            {
              backgroundColor: pagePalette.block,
              borderColor: pagePalette.blockBorder,
            },
          ]}
        >
          {ONBOARDING_GUIDE_ITEMS.map(item => (
            <View key={item.id} style={styles.guideRow}>
              <View style={styles.guideIconSlot}>
                <Ionicons
                  name={item.icon}
                  size={20}
                  color={pagePalette.textPrimary}
                />
              </View>
              <View style={styles.guideTextCol}>
                <Text
                  style={[
                    styles.rowTitle,
                    { color: pagePalette.textPrimary },
                  ]}
                >
                  {item.title}
                </Text>
                <Text
                  style={[
                    styles.rowSubtitle,
                    { color: pagePalette.textSecondary },
                  ]}
                >
                  {item.subtitle}
                </Text>
              </View>
            </View>
          ))}
        </View>
      </ScrollView>

      <OnboardingBottomBar
        label={submitting ? 'Завершаем...' : 'Начать работу'}
        loading={submitting}
        disabled={submitting}
        onPress={() => {
          void handleFinish();
        }}
        bottomBarPaddingBottom={bottomBarPaddingBottom}
        bottomBlurHeight={bottomBlurHeight}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
    gap: 16,
  },
  heroCenter: {
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 4,
  },
  readyBadge: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '700',
    letterSpacing: -0.4,
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 15,
    lineHeight: 21,
    letterSpacing: -0.2,
    textAlign: 'center',
    paddingHorizontal: 8,
    marginTop: -8,
  },
  guideCard: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    paddingVertical: 8,
    marginTop: 4,
  },
  guideRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: 20,
    paddingVertical: 12,
    gap: 16,
  },
  guideIconSlot: {
    width: 24,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  guideTextCol: {
    flex: 1,
    minWidth: 0,
  },
  rowTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 20,
    fontWeight: '500',
    letterSpacing: -0.31,
  },
  rowSubtitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '400',
    letterSpacing: -0.15,
    marginTop: 2,
  },
});

export default OnboardingReadyScreen;

