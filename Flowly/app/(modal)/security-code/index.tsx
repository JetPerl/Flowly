import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Stack, useRouter } from 'expo-router';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SECURITY_CODE_LENGTH, sanitizeSecurityCode } from '../../../src/securityCode';
import { useSecurityCode } from '../../../src/security/SecurityCodeProvider';
import {
  APP_FONT_FAMILY,
  MODAL_TYPOGRAPHY,
  useModalPalette,
  useThemeColors,
} from '@/shared/theme';

export default function SecurityCodeScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const modalPalette = useModalPalette();

  const [code, setCode] = useState('');
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<any>(null);
  const { enable } = useSecurityCode();

  useEffect(() => {
    const timer = setTimeout(() => inputRef.current?.focus(), 200);
    return () => clearTimeout(timer);
  }, []);

  const handleChange = useCallback((value: string) => {
    setCode(sanitizeSecurityCode(value));
  }, []);

  const handleComplete = useCallback(async () => {
    if (code.length !== SECURITY_CODE_LENGTH || saving) return;
    setSaving(true);
    try {
      await enable(code);
      router.back();
    } finally {
      setSaving(false);
    }
  }, [code, enable, router, saving]);

  const cardBg = modalPalette.block;
  const cellBg = modalPalette.isDark ? modalPalette.blockElevated : modalPalette.background;
  const primaryBtnBg = modalPalette.isDark ? '#FFFFFF' : modalPalette.textPrimary;
  const primaryBtnText = modalPalette.isDark ? '#121417' : '#FFFFFF';
  const activeBorderColor = modalPalette.textPrimary;

  return (
    <View style={[styles.bg, { backgroundColor: modalPalette.background }]}>
      <StatusBar barStyle={modalPalette.isDark ? 'light-content' : 'dark-content'} />

      <SafeAreaView style={styles.safe}>
        <Stack.Screen
          options={{
            title: 'Защитный код',
            headerTransparent: true,
            headerShown: true,
            headerTintColor: modalPalette.textPrimary,
            headerTitleStyle: {
              ...MODAL_TYPOGRAPHY.headerTitle,
              color: modalPalette.textPrimary,
            },
          }}
        />
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.fill}
        >
          <View style={styles.center}>
            <View
              style={[
                styles.card,
                {
                  backgroundColor: cardBg,
                  borderColor: modalPalette.blockBorder,
                  shadowOpacity: colors.isDark ? 0 : 0.08,
                  elevation: colors.isDark ? 0 : 4,
                },
              ]}
            >
              <Text style={[styles.title, { color: modalPalette.textPrimary }]}>
                Введите защитный код
              </Text>
              <Text style={[styles.subtitle, { color: modalPalette.textSecondary }]}>
                Придумайте 4-значный код для блокировки приложения. Держите его в секрете.
              </Text>

              <Pressable style={styles.codeWrap} onPress={() => inputRef.current?.focus()}>
                <View style={styles.codeRow}>
                  {Array.from({ length: SECURITY_CODE_LENGTH }).map((_, idx) => {
                    const filled = idx < code.length;
                    const active = idx === code.length;
                    return (
                      <View
                        key={idx}
                        style={[
                          styles.codeCell,
                          {
                            backgroundColor: cellBg,
                            borderColor: active ? activeBorderColor : modalPalette.blockBorder,
                          },
                          active && {
                            shadowColor: activeBorderColor,
                            shadowOpacity: colors.isDark ? 0 : 0.14,
                            shadowRadius: 6,
                            shadowOffset: { width: 0, height: 2 },
                            elevation: colors.isDark ? 0 : 3,
                          },
                        ]}
                      >
                        <Text style={[styles.codeCellText, { color: modalPalette.textPrimary }]}>
                          {filled ? '•' : ''}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              </Pressable>

              <TextInput
                ref={inputRef}
                value={code}
                onChangeText={handleChange}
                keyboardType="number-pad"
                keyboardAppearance={colors.isDark ? 'dark' : 'light'}
                textContentType="oneTimeCode"
                returnKeyType="done"
                maxLength={SECURITY_CODE_LENGTH}
                secureTextEntry
                autoFocus
                style={styles.hiddenInput}
                onSubmitEditing={handleComplete}
              />

              <View style={styles.actions}>
                <Pressable
                  style={[
                    styles.buttonPrimary,
                    { backgroundColor: primaryBtnBg },
                    (code.length !== SECURITY_CODE_LENGTH || saving) && styles.buttonDisabled,
                  ]}
                  disabled={code.length !== SECURITY_CODE_LENGTH || saving}
                  onPress={handleComplete}
                >
                  <Text style={[styles.buttonPrimaryText, { color: primaryBtnText }]}>
                    {saving ? 'Сохранение...' : 'Сохранить'}
                  </Text>
                </Pressable>
                <Pressable style={styles.buttonGhost} onPress={() => router.back()}>
                  <Text style={[styles.buttonGhostText, { color: modalPalette.textPrimary }]}>
                    Отмена
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  bg: {
    flex: 1,
  },
  safe: {
    flex: 1,
  },
  fill: {
    flex: 1,
  },
  center: {
    flex: 1,
    paddingHorizontal: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  card: {
    width: '100%',
    maxWidth: 380,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 20,
    borderRadius: 18,
    gap: 16,
    shadowColor: '#000',
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  title: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.35,
  },
  subtitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 15,
    lineHeight: 22,
    letterSpacing: -0.23,
  },
  codeWrap: {
    marginTop: 12,
    alignItems: 'center',
  },
  codeRow: {
    flexDirection: 'row',
    gap: 12,
  },
  codeCell: {
    width: 62,
    height: 62,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  codeCellText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 26,
    fontWeight: '700',
  },
  hiddenInput: {
    position: 'absolute',
    opacity: 0,
    height: 1,
    width: 1,
    padding: 0,
  },
  actions: {
    marginTop: 12,
    gap: 12,
  },
  buttonPrimary: {
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonPrimaryText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: -0.31,
  },
  buttonGhost: {
    alignItems: 'center',
    paddingVertical: 10,
  },
  buttonGhostText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.23,
  },
});