import React, { useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import Ionicons from '@expo/vector-icons/Ionicons';
import Svg, { Path } from 'react-native-svg';
import { useAuth } from '../../src/auth/AuthContext';
import { validatePasswordRules } from '../../src/types/auth';
import { APP_FONT_FAMILY, usePagePalette, useThemeColors } from '@/shared/theme';
import { FlowlyLogo } from '@/shared/ui';

export default function RegisterScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const { register } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [acceptedLegal, setAcceptedLegal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const emailInputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const passwordInputRef = useRef<ComponentRef<typeof TextInput>>(null);

  const canSubmit =
    email.trim().length > 0 &&
    password.length > 0 &&
    acceptedLegal &&
    !submitting;

  const handleSubmit = async () => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Введите корректный email');
      return;
    }
    const passwordError = validatePasswordRules(password);
    if (passwordError) {
      setError(passwordError);
      return;
    }
    if (!acceptedLegal) {
      setError('Примите Условия использования и Политику конфиденциальности');
      return;
    }

    emailInputRef.current?.blur();
    passwordInputRef.current?.blur();
    Keyboard.dismiss();
    setSubmitting(true);
    setError(null);
    try {
      await register({ email: trimmedEmail, password });
    } catch (e: any) {
      setError(e?.message || 'Не удалось зарегистрироваться');
      setSubmitting(false);
    }
  };

  const inputBg = pagePalette.block;
  const activeBtnBg = pagePalette.isDark ? '#FFFFFF' : '#0B0D10';
  const activeBtnText = pagePalette.isDark ? '#0B0D10' : '#FFFFFF';
  const disabledBtnBg = pagePalette.isDark ? '#242426' : '#E2E6EC';
  const disabledBtnText = pagePalette.textSecondary;
  const checkboxCheckedBg = pagePalette.isDark ? '#FFFFFF' : pagePalette.textPrimary;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: pagePalette.background }]}>
      <StatusBar barStyle={pagePalette.isDark ? 'light-content' : 'dark-content'} />
      <Stack.Screen
        options={{
          headerShown: true,
          headerTransparent: true,
          headerTitle: '',
          headerBackTitle: '',
          headerBackButtonDisplayMode: 'minimal',
          headerTintColor: pagePalette.textPrimary,
          headerStyle: { backgroundColor: 'transparent' },
        }}
      />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.header}>
            <View style={styles.logoWrap}>
              <FlowlyLogo
                variant="badge"
                tone={pagePalette.isDark ? 'white' : 'black'}
                size={48}
              />
            </View>
            <Text style={[styles.title, { color: pagePalette.textPrimary }]}>Создайте аккаунт Flowly</Text>
            <Text style={[styles.subtitle, { color: pagePalette.textSecondary }]}>
              Укажите email и пароль (8–72 символа, латинские буквы и цифры, без пробелов)
            </Text>
          </View>

          <View style={styles.form}>
            <TextInput
              ref={emailInputRef}
              editable={!submitting}
              style={[
                styles.input,
                {
                  backgroundColor: inputBg,
                  color: pagePalette.textPrimary,
                  borderColor: pagePalette.blockBorder,
                  borderWidth: pagePalette.isDark ? 0 : StyleSheet.hairlineWidth,
                },
              ]}
              value={email}
              onChangeText={setEmail}
              placeholder="Укажите свой email"
              placeholderTextColor={pagePalette.textSecondary}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              textContentType="emailAddress"
              autoComplete="email"
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => passwordInputRef.current?.focus()}
              keyboardAppearance={pagePalette.isDark ? 'dark' : 'light'}
            />

            <View style={styles.passwordWrap}>
              <TextInput
                ref={passwordInputRef}
                editable={!submitting}
                style={[
                  styles.input,
                  styles.passwordInput,
                  {
                    backgroundColor: inputBg,
                    color: pagePalette.textPrimary,
                    borderColor: pagePalette.blockBorder,
                    borderWidth: pagePalette.isDark ? 0 : StyleSheet.hairlineWidth,
                  },
                ]}
                value={password}
                onChangeText={setPassword}
                placeholder="Придумайте пароль"
                placeholderTextColor={pagePalette.textSecondary}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                autoCorrect={false}
                textContentType="newPassword"
                autoComplete="new-password"
                returnKeyType="done"
                submitBehavior="blurAndSubmit"
                onSubmitEditing={() => {
                  if (canSubmit) {
                    handleSubmit().catch(() => {});
                  }
                }}
                keyboardAppearance={pagePalette.isDark ? 'dark' : 'light'}
              />
              <TouchableOpacity
                onPress={() => setShowPassword(prev => !prev)}
                style={styles.eyeBtn}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
              >
                <Ionicons
                  name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                  size={20}
                  color={pagePalette.textSecondary}
                />
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              onPress={() => router.replace('/(auth)/login')}
              activeOpacity={0.7}
            >
              <Text style={[styles.underlineLink, { color: pagePalette.textSecondary }]}>
                У вас уже есть аккаунт Flowly?
              </Text>
            </TouchableOpacity>
          </View>

          {error ? (
            <Text style={[styles.errorText, { color: colors.expense || '#EF4444' }]}>
              {error}
            </Text>
          ) : null}

          <View style={styles.bottomBlock}>
            <View style={styles.consentRow}>
              <Pressable
                onPress={() => {
                  void Haptics.selectionAsync().catch(() => {});
                  setAcceptedLegal(prev => !prev);
                  if (error) setError(null);
                }}
                hitSlop={8}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: acceptedLegal }}
                accessibilityLabel="Принять Условия использования и Политику конфиденциальности"
                style={[
                  styles.checkbox,
                  acceptedLegal
                    ? {
                        backgroundColor: checkboxCheckedBg,
                        borderColor: checkboxCheckedBg,
                      }
                    : pagePalette.isDark
                      ? styles.checkboxUncheckedDark
                      : styles.checkboxUncheckedLight,
                ]}
              >
                {acceptedLegal ? (
                  <Svg width={12} height={12} viewBox="0 0 14 14" fill="none">
                    <Path
                      d="M2.8 7.3L5.6 10.1L11.2 4.2"
                      stroke={pagePalette.isDark ? '#121417' : '#FFFFFF'}
                      strokeWidth={2.4}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </Svg>
                ) : null}
              </Pressable>
              <Text
                style={[
                  styles.consentText,
                  { color: pagePalette.textSecondary },
                ]}
              >
                {'Я принимаю '}
                <Text
                  style={[
                    styles.consentLink,
                    { color: pagePalette.textPrimary },
                  ]}
                  onPress={() => router.push('/terms-of-service')}
                >
                  Условия использования
                </Text>
                {' и '}
                <Text
                  style={[
                    styles.consentLink,
                    { color: pagePalette.textPrimary },
                  ]}
                  onPress={() => router.push('/privacy-policy')}
                >
                  Политику конфиденциальности
                </Text>
              </Text>
            </View>

            <TouchableOpacity
              onPress={handleSubmit}
              disabled={!canSubmit}
              activeOpacity={0.85}
              style={[
                styles.continueBtn,
                { backgroundColor: canSubmit ? activeBtnBg : disabledBtnBg },
              ]}
            >
              {submitting ? (
                <ActivityIndicator color={canSubmit ? activeBtnText : pagePalette.textPrimary} />
              ) : (
                <Text
                  style={[
                    styles.continueBtnText,
                    { color: canSubmit ? activeBtnText : disabledBtnText },
                  ]}
                >
                  Продолжить
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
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
    flexGrow: 1,
    paddingHorizontal: 18,
    paddingTop: 64,
    paddingBottom: 20,
  },
  header: {
    gap: 10,
    marginBottom: 26,
  },
  logoWrap: {
    marginBottom: 6,
  },
  title: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 32,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  subtitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 22,
  },
  form: {
    gap: 14,
  },
  input: {
    fontFamily: APP_FONT_FAMILY,
    height: 54,
    borderRadius: 16,
    paddingHorizontal: 16,
    fontSize: 16,
  },
  passwordWrap: {
    position: 'relative',
    justifyContent: 'center',
  },
  passwordInput: {
    paddingRight: 48,
  },
  eyeBtn: {
    position: 'absolute',
    right: 14,
    height: 54,
    justifyContent: 'center',
  },
  underlineLink: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 15,
    textDecorationLine: 'underline',
    marginTop: 2,
  },
  errorText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    marginTop: 12,
  },
  bottomBlock: {
    marginTop: 'auto',
    paddingTop: 16,
    gap: 14,
  },
  consentRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingHorizontal: 2,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    marginTop: 1,
  },
  checkboxUncheckedDark: {
    backgroundColor: 'transparent',
    borderColor: 'rgba(255, 255, 255, 0.32)',
  },
  checkboxUncheckedLight: {
    backgroundColor: 'transparent',
    borderColor: 'rgba(15, 23, 42, 0.28)',
  },
  consentText: {
    flex: 1,
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    lineHeight: 19,
  },
  consentLink: {
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  continueBtn: {
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
  },
  continueBtnText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 17,
    fontWeight: '600',
  },
});
