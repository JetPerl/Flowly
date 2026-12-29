import React, { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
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
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { requestPasswordReset } from '@/api/auth.api';
import { getUserFacingErrorMessage } from '@/services/http';
import { SUPPORT_EMAIL } from '@/shared/legal/legalDocuments';
import { APP_FONT_FAMILY, usePagePalette, useThemeColors } from '@/shared/theme';
import { FlowlyLogo } from '@/shared/ui';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESEND_COOLDOWN_SECONDS = 60;

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const params = useLocalSearchParams<{ email?: string }>();

  const [email, setEmail] = useState(
    typeof params.email === 'string' ? params.email : '',
  );
  const [submitting, setSubmitting] = useState(false);
  const [sentEmail, setSentEmail] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const emailInputRef = useRef<ComponentRef<typeof TextInput>>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown(prev => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const handleOpenSupport = useCallback(() => {
    const url = `mailto:${SUPPORT_EMAIL}?subject=Flowly%20Password%20Reset`;
    Linking.openURL(url).catch(() => {
      Alert.alert('Поддержка', `Напишите нам на ${SUPPORT_EMAIL}`, undefined, {
        userInterfaceStyle: pagePalette.isDark ? 'dark' : 'light',
      });
    });
  }, [pagePalette.isDark]);

  const sendReset = useCallback(async (rawEmail: string) => {
    const trimmed = rawEmail.trim();
    if (!trimmed || !EMAIL_REGEX.test(trimmed)) {
      setError('Введите корректный email');
      return;
    }

    emailInputRef.current?.blur();
    Keyboard.dismiss();
    setSubmitting(true);
    setError(null);
    try {
      await requestPasswordReset({ email: trimmed });
      setSentEmail(trimmed);
      setCooldown(RESEND_COOLDOWN_SECONDS);
    } catch (e: unknown) {
      setError(
        getUserFacingErrorMessage(
          e,
          'Не удалось отправить письмо для сброса пароля. Попробуйте позже.',
        ),
      );
    } finally {
      setSubmitting(false);
    }
  }, []);

  const canSubmit = email.trim().length > 0 && !submitting;
  const inputBg = pagePalette.block;
  const activeBtnBg = pagePalette.isDark ? '#FFFFFF' : '#0B0D10';
  const activeBtnText = pagePalette.isDark ? '#0B0D10' : '#FFFFFF';
  const disabledBtnBg = pagePalette.isDark ? '#242426' : '#E2E6EC';
  const disabledBtnText = pagePalette.textSecondary;

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: pagePalette.background }]}
    >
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
          {sentEmail ? (
            <>
              <View style={styles.header}>
                <View
                  style={[
                    styles.iconBadge,
                    { backgroundColor: colors.iconSurface },
                  ]}
                >
                  <Ionicons
                    name="mail-open-outline"
                    size={28}
                    color={pagePalette.textPrimary}
                  />
                </View>
                <Text
                  style={[styles.title, { color: pagePalette.textPrimary }]}
                >
                  Проверьте почту
                </Text>
                <Text
                  style={[
                    styles.subtitle,
                    { color: pagePalette.textSecondary },
                  ]}
                >
                  {`Если аккаунт с адресом ${sentEmail} зарегистрирован, мы отправили инструкцию по сбросу пароля.`}
                </Text>
              </View>

              {error ? (
                <Text
                  style={[
                    styles.errorText,
                    { color: colors.expense || '#EF4444' },
                  ]}
                >
                  {error}
                </Text>
              ) : null}

              <View style={styles.bottomBlock}>
                <TouchableOpacity
                  onPress={() => router.back()}
                  activeOpacity={0.85}
                  style={[styles.primaryBtn, { backgroundColor: activeBtnBg }]}
                >
                  <Text
                    style={[styles.primaryBtnText, { color: activeBtnText }]}
                  >
                    Вернуться ко входу
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => {
                    if (cooldown <= 0 && !submitting) {
                      sendReset(sentEmail).catch(() => {});
                    }
                  }}
                  disabled={cooldown > 0 || submitting}
                  activeOpacity={0.75}
                  style={[
                    styles.secondaryBtn,
                    {
                      backgroundColor: pagePalette.block,
                      borderColor: pagePalette.blockBorder,
                    },
                  ]}
                >
                  {submitting ? (
                    <ActivityIndicator color={pagePalette.textPrimary} />
                  ) : (
                    <Text
                      style={[
                        styles.secondaryBtnText,
                        {
                          color:
                            cooldown > 0
                              ? pagePalette.textSecondary
                              : pagePalette.textPrimary,
                        },
                      ]}
                    >
                      {cooldown > 0
                        ? `Отправить повторно (${cooldown} сек.)`
                        : 'Отправить повторно'}
                    </Text>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={handleOpenSupport}
                  activeOpacity={0.7}
                  style={styles.supportLinkWrap}
                >
                  <Text
                    style={[
                      styles.underlineLink,
                      { color: pagePalette.textSecondary },
                    ]}
                  >
                    Не пришло письмо? Написать в поддержку
                  </Text>
                </TouchableOpacity>
              </View>
            </>
          ) : (
            <>
              <View style={styles.header}>
                <View style={styles.logoWrap}>
                  <FlowlyLogo
                    variant="badge"
                    tone={pagePalette.isDark ? 'white' : 'black'}
                    size={48}
                  />
                </View>
                <Text
                  style={[styles.title, { color: pagePalette.textPrimary }]}
                >
                  Восстановление пароля
                </Text>
                <Text
                  style={[
                    styles.subtitle,
                    { color: pagePalette.textSecondary },
                  ]}
                >
                  Укажите email от вашего аккаунта — мы отправим ссылку для создания нового пароля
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
                      borderWidth: pagePalette.isDark
                        ? 0
                        : StyleSheet.hairlineWidth,
                    },
                  ]}
                  value={email}
                  onChangeText={val => {
                    setEmail(val);
                    if (error) setError(null);
                  }}
                  placeholder="Укажите свой email"
                  placeholderTextColor={pagePalette.textSecondary}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  textContentType="emailAddress"
                  autoComplete="email"
                  returnKeyType="done"
                  onSubmitEditing={() => {
                    if (canSubmit) {
                      sendReset(email).catch(() => {});
                    }
                  }}
                  keyboardAppearance={pagePalette.isDark ? 'dark' : 'light'}
                />

                <TouchableOpacity
                  onPress={handleOpenSupport}
                  activeOpacity={0.7}
                >
                  <Text
                    style={[
                      styles.underlineLink,
                      { color: pagePalette.textSecondary },
                    ]}
                  >
                    Нужна помощь? Написать в поддержку
                  </Text>
                </TouchableOpacity>
              </View>

              {error ? (
                <Text
                  style={[
                    styles.errorText,
                    { color: colors.expense || '#EF4444' },
                  ]}
                >
                  {error}
                </Text>
              ) : null}

              <View style={styles.bottomBlock}>
                <TouchableOpacity
                  onPress={() => {
                    sendReset(email).catch(() => {});
                  }}
                  disabled={!canSubmit}
                  activeOpacity={0.85}
                  style={[
                    styles.primaryBtn,
                    { backgroundColor: canSubmit ? activeBtnBg : disabledBtnBg },
                  ]}
                >
                  {submitting ? (
                    <ActivityIndicator
                      color={canSubmit ? activeBtnText : pagePalette.textPrimary}
                    />
                  ) : (
                    <Text
                      style={[
                        styles.primaryBtnText,
                        { color: canSubmit ? activeBtnText : disabledBtnText },
                      ]}
                    >
                      Отправить ссылку
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            </>
          )}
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
  iconBadge: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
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
    gap: 12,
  },
  primaryBtn: {
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 17,
    fontWeight: '600',
  },
  secondaryBtn: {
    height: 50,
    borderRadius: 25,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 15,
    fontWeight: '600',
  },
  supportLinkWrap: {
    alignItems: 'center',
    paddingTop: 4,
  },
});

