import React, { useCallback, useMemo } from 'react';
import {
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAuth } from '@/auth/AuthContext';
import { getSymbolicAvatarGradient } from '@/features/profile';
import { buildUserInitials } from '@/features/security/lockScreenHelpers';
import {
  APP_FONT_FAMILY,
  SCREEN_HORIZONTAL_PADDING,
  usePagePalette,
  useThemeColors,
} from '@/shared/theme';
import {
  OnboardingBottomBar,
  OnboardingFloatingTextField,
  createOnboardingSkipHeaderOptions,
  useOnboardingBottomMetrics,
} from '../components/OnboardingShared';
import { useOnboardingFlow } from '../OnboardingFlowContext';

export function OnboardingNameScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const { user, updateProfile } = useAuth();
  const {
    fullName,
    setFullName,
    savedNameRef,
    submitting,
    setSubmitting,
  } = useOnboardingFlow();
  const { insets, bottomBarPaddingBottom, bottomBlurHeight, scrollBottomPadding } =
    useOnboardingBottomMetrics();

  const avatarGradientColors = useMemo(
    () => getSymbolicAvatarGradient(colors.isDark),
    [colors.isDark],
  );
  const avatarInitials = useMemo(
    () =>
      buildUserInitials(
        user
          ? { ...user, fullName: fullName.trim() || user.fullName || null }
          : null,
      ),
    [fullName, user],
  );

  const handleSkip = useCallback(() => {
    Keyboard.dismiss();
    router.push('/onboarding/currency');
  }, [router]);

  const handleContinue = useCallback(async () => {
    Keyboard.dismiss();
    const trimmed = fullName.trim();
    if (trimmed && trimmed !== savedNameRef.current) {
      setSubmitting(true);
      try {
        await updateProfile({ fullName: trimmed });
        savedNameRef.current = trimmed;
      } catch (e: unknown) {
        const msg =
          e instanceof Error ? e.message : 'Не удалось сохранить имя';
        Alert.alert('Ошибка', msg);
        setSubmitting(false);
        return;
      } finally {
        setSubmitting(false);
      }
    }
    router.push('/onboarding/currency');
  }, [fullName, router, savedNameRef, setSubmitting, updateProfile]);

  const headerOptions = useMemo(
    () =>
      createOnboardingSkipHeaderOptions({
        tintColor: pagePalette.textSecondary,
        disabled: submitting,
        onSkip: handleSkip,
      }),
    [handleSkip, pagePalette.textSecondary, submitting],
  );

  const inputSurfaceBg = pagePalette.isDark
    ? pagePalette.blockElevated
    : '#EAECEF';
  const clearBtnBg = pagePalette.isDark
    ? 'rgba(255, 255, 255, 0.22)'
    : '#B8BCC4';
  const clearIconColor = pagePalette.isDark ? '#1C1C1E' : '#FFFFFF';
  const ctaLabel = fullName.trim() ? 'Продолжить' : 'Продолжить без имени';

  return (
    <View style={[styles.container, { backgroundColor: pagePalette.background }]}>
      <StatusBar barStyle={pagePalette.isDark ? 'light-content' : 'dark-content'} />
      <Stack.Screen
        options={{
          title: 'Знакомство',
          headerBackVisible: false,
          ...headerOptions,
        }}
      />

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          style={styles.flex}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingTop: Platform.OS === 'ios' ? 20 : insets.top + 56 + 20,
              paddingBottom: scrollBottomPadding,
            },
          ]}
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          keyboardShouldPersistTaps="handled"
          indicatorStyle={pagePalette.isDark ? 'white' : 'black'}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.heroCenter}>
            <View style={styles.avatarPreview}>
              <LinearGradient
                colors={avatarGradientColors}
                start={{ x: 0.5, y: 0 }}
                end={{ x: 0.5, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
              {avatarInitials ? (
                <Text
                  style={[
                    styles.avatarInitials,
                    avatarInitials.length > 1 && styles.avatarInitialsMulti,
                  ]}
                >
                  {avatarInitials}
                </Text>
              ) : (
                <Ionicons name="person" size={44} color="#FFFFFF" />
              )}
            </View>
          </View>

          <Text style={[styles.title, { color: pagePalette.textPrimary }]}>
            Добро пожаловать в Flowly
          </Text>
          <Text style={[styles.subtitle, { color: pagePalette.textSecondary }]}>
            Укажите имя — оно отобразится в вашем профиле. Этот шаг можно
            пропустить
          </Text>

          <View style={styles.formSection}>
            <OnboardingFloatingTextField
              label="Ваше имя"
              value={fullName}
              onChangeText={setFullName}
              editable={!submitting}
              maxLength={100}
              autoCapitalize="words"
              surfaceBg={inputSurfaceBg}
              textColor={pagePalette.textPrimary}
              labelColor={pagePalette.textSecondary}
              clearBtnBg={clearBtnBg}
              clearIconColor={clearIconColor}
              isDark={pagePalette.isDark}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <OnboardingBottomBar
        label={ctaLabel}
        loading={submitting}
        disabled={submitting}
        onPress={() => {
          void handleContinue();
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
  avatarPreview: {
    width: 100,
    height: 100,
    borderRadius: 50,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 42,
    fontWeight: '600',
    color: '#FFFFFF',
    letterSpacing: -0.5,
  },
  avatarInitialsMulti: {
    fontSize: 36,
  },
  title: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  subtitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 15,
    lineHeight: 21,
    letterSpacing: -0.2,
    marginTop: -8,
  },
  formSection: {
    marginTop: 4,
  },
});

export default OnboardingNameScreen;

