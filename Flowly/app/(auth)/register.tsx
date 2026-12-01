import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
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
import { validatePasswordRules } from '../../src/types/auth';
import { useThemeColors } from '../../src/theme/useThemeColors';

export default function RegisterScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const { register } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSubmit = email.trim().length > 0 && password.length > 0 && !submitting;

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

    setSubmitting(true);
    setError(null);
    try {
      await register({ email: trimmedEmail, password });
      ;
    } catch (e: any) {
      setError(e?.message || 'Не удалось зарегистрироваться');
    } finally {
      setSubmitting(false);
    }
  };

  const inputBg = colors.isDark ? '#191B20' : colors.cardSurface;
  const activeBtnBg = colors.isDark ? '#FFFFFF' : '#0B0D10';
  const activeBtnText = colors.isDark ? '#0B0D10' : '#FFFFFF';
  const disabledBtnBg = colors.isDark ? '#2C2F36' : '#E2E6EC';
  const disabledBtnText = colors.isDark ? '#7A7F88' : '#94A3B8';

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.baseSurface }]}>
      <StatusBar barStyle={colors.isDark ? 'light-content' : 'dark-content'} />
      <Stack.Screen
        options={{
          headerShown: true,
          headerTransparent: true,
          headerTitle: '',
          headerBackTitle: '',
          headerBackButtonDisplayMode: 'minimal',
          headerTintColor: colors.textMain,
          headerStyle: { backgroundColor: 'transparent' },
        }}
      />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <View style={styles.inner}>
          <View style={styles.header}>
            <Text style={[styles.title, { color: colors.textMain }]}>Создайте аккаунт Flowly</Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              Укажите email и пароль (8–72 символа, латинские буквы и цифры, без пробелов)
            </Text>
          </View>

          <View style={styles.form}>
            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: inputBg,
                  color: colors.textMain,
                  borderColor: colors.border,
                  borderWidth: colors.isDark ? 0 : StyleSheet.hairlineWidth,
                },
              ]}
              value={email}
              onChangeText={setEmail}
              placeholder="Укажите свой email"
              placeholderTextColor={colors.textSecondary}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardAppearance={colors.isDark ? 'dark' : 'light'}
            />

            <View style={styles.passwordWrap}>
              <TextInput
                style={[
                  styles.input,
                  styles.passwordInput,
                  {
                    backgroundColor: inputBg,
                    color: colors.textMain,
                    borderColor: colors.border,
                    borderWidth: colors.isDark ? 0 : StyleSheet.hairlineWidth,
                  },
                ]}
                value={password}
                onChangeText={setPassword}
                placeholder="Придумайте пароль"
                placeholderTextColor={colors.textSecondary}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardAppearance={colors.isDark ? 'dark' : 'light'}
              />
              <TouchableOpacity
                onPress={() => setShowPassword(prev => !prev)}
                style={styles.eyeBtn}
                hitSlop={8}
              >
                <Ionicons
                  name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                  size={20}
                  color={colors.textSecondary}
                />
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              onPress={() => router.replace('/(auth)/login')}
              activeOpacity={0.7}
            >
              <Text style={[styles.underlineLink, { color: colors.textSecondary }]}>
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
                <ActivityIndicator color={canSubmit ? activeBtnText : colors.textMain} />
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
        </View>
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
  inner: {
    flex: 1,
    paddingHorizontal: 18,
    paddingTop: 64,
    paddingBottom: 20,
  },
  header: {
    gap: 10,
    marginBottom: 26,
  },
  title: {
    fontSize: 32,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  subtitle: {
    fontSize: 16,
    lineHeight: 22,
  },
  form: {
    gap: 14,
  },
  input: {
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
    fontSize: 15,
    textDecorationLine: 'underline',
    marginTop: 2,
  },
  errorText: {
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
    fontSize: 17,
    fontWeight: '600',
  },
});
