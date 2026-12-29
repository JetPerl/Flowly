import React, { useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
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
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAuth } from '../../src/auth/AuthContext';
import { APP_FONT_FAMILY, usePagePalette, useThemeColors } from '@/shared/theme';
import { FlowlyLogo } from '@/shared/ui';

export default function LoginScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const { login } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const emailInputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const passwordInputRef = useRef<ComponentRef<typeof TextInput>>(null);

  const canSubmit = email.trim().length > 0 && password.length > 0 && !submitting;

  const handleSubmit = async () => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError('Введите email и пароль');
      return;
    }
    emailInputRef.current?.blur();
    passwordInputRef.current?.blur();
    Keyboard.dismiss();
    setSubmitting(true);
    setError(null);
    try {
      await login({ email: trimmedEmail, password });
    } catch (e: any) {
      setError(e?.message || 'Не удалось выполнить вход');
      setSubmitting(false);
    }
  };

  const inputBg = pagePalette.block;
  const activeBtnBg = pagePalette.isDark ? '#FFFFFF' : '#0B0D10';
  const activeBtnText = pagePalette.isDark ? '#0B0D10' : '#FFFFFF';
  const disabledBtnBg = pagePalette.isDark ? '#242426' : '#E2E6EC';
  const disabledBtnText = pagePalette.textSecondary;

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
            <Text style={[styles.title, { color: pagePalette.textPrimary }]}>С возвращением</Text>
            <Text style={[styles.subtitle, { color: pagePalette.textSecondary }]}>
              Введите email и пароль, связанные с вашим аккаунтом Flowly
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
                placeholder="Введите пароль"
                placeholderTextColor={pagePalette.textSecondary}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                autoCorrect={false}
                textContentType="password"
                autoComplete="current-password"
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

            <View style={styles.linksRow}>
              <TouchableOpacity
                onPress={() => router.push('/(auth)/register')}
                activeOpacity={0.7}
              >
                <Text style={[styles.underlineLink, { color: pagePalette.textSecondary }]}>
                  Нет аккаунта Flowly?
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() =>
                  router.push({
                    pathname: '/(auth)/forgot-password',
                    params: email.trim() ? { email: email.trim() } : undefined,
                  })
                }
                activeOpacity={0.7}
              >
                <Text style={[styles.underlineLink, { color: pagePalette.textSecondary }]}>
                  Забыли пароль?
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {error ? (
            <Text style={[styles.errorText, { color: colors.expense || '#EF4444' }]}>
              {error}
            </Text>
          ) : null}

          <View style={styles.bottomBlock}>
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
  linksRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 12,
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
