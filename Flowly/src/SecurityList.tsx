import React, { useEffect, useState } from 'react';
import { Stack, useRouter } from 'expo-router';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { getIsOnline } from './core/offline';
import { useAuth } from './auth/AuthContext';
import { validatePasswordRules } from './types/auth';
import { useSecurityCode } from './security/SecurityCodeProvider';
import {
  APP_FONT_FAMILY,
  usePagePalette,
  useThemeColors,
} from './theme/useThemeColors';
import { SCREEN_HORIZONTAL_PADDING } from '@/shared/theme';

const SecurityList = () => {
  const router = useRouter();
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const { changePassword, deleteAccount } = useAuth();
  const {
    enabled,
    disable,
    loading,
    biometricsEnabled,
    biometricsAvailable,
    biometricsReason,
    setBiometricsEnabled,
  } = useSecurityCode();

  const [pinEnabled, setPinEnabled] = useState(enabled);
  const [faceIdEnabled, setFaceIdEnabled] = useState(biometricsEnabled);
  const [widgetsEnabled, setWidgetsEnabled] = useState(false);

  // Смена пароля
  const [changePasswordVisible, setChangePasswordVisible] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [changePasswordError, setChangePasswordError] = useState<string | null>(null);
  const [changePasswordLoading, setChangePasswordLoading] = useState(false);

  // Удаление аккаунта
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  useEffect(() => {
    setPinEnabled(enabled);
  }, [enabled]);

  useEffect(() => {
    setFaceIdEnabled(biometricsEnabled);
  }, [biometricsEnabled]);

  const handlePinToggle = async (next: boolean) => {
    if (next) {
      router.push('/security-code');
      return;
    }
    setPinEnabled(false);
    await disable();
  };

  const handleFaceToggle = async (next: boolean) => {
    if (!biometricsAvailable) return;
    if (!enabled && next) {
      router.push({
        pathname: '/security-code',
        params: { enableBiometrics: '1' },
      });
      return;
    }
    const applied = await setBiometricsEnabled(next);
    setFaceIdEnabled(applied);
  };

  const alertOptions = {
    userInterfaceStyle: (colors.isDark ? 'dark' : 'light') as 'dark' | 'light',
  };

  const submitChangePassword = async (
    currentPwd: string,
    nextPwd: string,
    onError: (msg: string) => void,
    onSuccess?: () => void,
  ) => {
    setChangePasswordLoading(true);
    try {
      await changePassword({ currentPassword: currentPwd, newPassword: nextPwd });
      onSuccess?.();
      Alert.alert(
        'Пароль изменён',
        'Новый пароль сохранён, а все остальные сессии на других устройствах завершены.',
        undefined,
        alertOptions,
      );
    } catch (e: unknown) {
      const msg = e instanceof Error && e.message ? e.message : 'Не удалось изменить пароль';
      onError(msg);
    } finally {
      setChangePasswordLoading(false);
    }
  };

  const submitDeleteAccount = async (
    password: string,
    onError: (msg: string) => void,
    onSuccess?: () => void,
  ) => {
    setDeleteLoading(true);
    try {
      await deleteAccount({ password });
      onSuccess?.();
      router.replace('/(auth)/welcome');
    } catch (e: unknown) {
      const msg = e instanceof Error && e.message ? e.message : 'Не удалось удалить аккаунт';
      onError(msg);
    } finally {
      setDeleteLoading(false);
    }
  };

  const promptConfirmPassword = (currentPwd: string, nextPwd: string) => {
    Alert.prompt(
      'Подтвердите пароль',
      'Шаг 3 из 3. Повторите новый пароль. Все остальные сессии будут завершены.',
      [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Сохранить',
          onPress: (confirmPwd?: string) => {
            const value = confirmPwd ?? '';
            if (value !== nextPwd) {
              Alert.alert(
                'Некорректный пароль',
                'Новые пароли не совпадают.',
                [
                  { text: 'Отмена', style: 'cancel' },
                  {
                    text: 'Повторить',
                    onPress: () => promptConfirmPassword(currentPwd, nextPwd),
                  },
                ],
                alertOptions,
              );
              return;
            }
            void submitChangePassword(currentPwd, nextPwd, msg => {
              Alert.alert('Ошибка', msg, undefined, alertOptions);
            });
          },
        },
      ],
      'secure-text',
      '',
      undefined,
      alertOptions,
    );
  };

  const promptNewPassword = (currentPwd: string) => {
    Alert.prompt(
      'Новый пароль',
      'Шаг 2 из 3. 8–72 символа, латинские буквы и минимум 1 цифра, без пробелов.',
      [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Далее',
          onPress: (nextPwd?: string) => {
            const value = nextPwd ?? '';
            const rulesError = validatePasswordRules(value);
            if (rulesError) {
              Alert.alert(
                'Некорректный пароль',
                rulesError,
                [
                  { text: 'Отмена', style: 'cancel' },
                  {
                    text: 'Повторить',
                    onPress: () => promptNewPassword(currentPwd),
                  },
                ],
                alertOptions,
              );
              return;
            }
            if (value === currentPwd) {
              Alert.alert(
                'Некорректный пароль',
                'Новый пароль должен отличаться от текущего.',
                [
                  { text: 'Отмена', style: 'cancel' },
                  {
                    text: 'Повторить',
                    onPress: () => promptNewPassword(currentPwd),
                  },
                ],
                alertOptions,
              );
              return;
            }
            promptConfirmPassword(currentPwd, value);
          },
        },
      ],
      'secure-text',
      '',
      undefined,
      alertOptions,
    );
  };

  const promptCurrentPassword = () => {
    Alert.prompt(
      'Сменить пароль',
      'Шаг 1 из 3. Введите текущий пароль.',
      [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Далее',
          onPress: (pwd?: string) => {
            const value = pwd ?? '';
            if (!value) {
              Alert.alert(
                'Сменить пароль',
                'Введите текущий пароль.',
                [
                  { text: 'Отмена', style: 'cancel' },
                  { text: 'Повторить', onPress: promptCurrentPassword },
                ],
                alertOptions,
              );
              return;
            }
            promptNewPassword(value);
          },
        },
      ],
      'secure-text',
      '',
      undefined,
      alertOptions,
    );
  };

  const openChangePasswordModal = () => {
    if (changePasswordLoading || deleteLoading) return;
    if (!getIsOnline()) {
      Alert.alert(
        'Нет подключения к интернету',
        'Смена пароля доступна только при подключении к интернету.',
        undefined,
        alertOptions,
      );
      return;
    }
    if (Platform.OS === 'ios') {
      promptCurrentPassword();
      return;
    }
    setCurrentPassword('');
    setNewPassword('');
    setConfirmNewPassword('');
    setChangePasswordError(null);
    setChangePasswordVisible(true);
  };

  const handleChangePasswordSubmit = async () => {
    if (!currentPassword) {
      setChangePasswordError('Введите текущий пароль');
      return;
    }
    const rulesError = validatePasswordRules(newPassword);
    if (rulesError) {
      setChangePasswordError(rulesError);
      return;
    }
    if (newPassword === currentPassword) {
      setChangePasswordError('Новый пароль должен отличаться от текущего');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setChangePasswordError('Новые пароли не совпадают');
      return;
    }

    setChangePasswordError(null);
    await submitChangePassword(
      currentPassword,
      newPassword,
      msg => setChangePasswordError(msg),
      () => setChangePasswordVisible(false),
    );
  };

  const openDeleteModal = () => {
    if (changePasswordLoading || deleteLoading) return;
    if (!getIsOnline()) {
      Alert.alert(
        'Нет подключения к интернету',
        'Удаление аккаунта доступно только при подключении к интернету.',
        undefined,
        alertOptions,
      );
      return;
    }
    if (Platform.OS === 'ios') {
      Alert.prompt(
        'Удалить аккаунт',
        'Это действие необратимо. Все ваши счета, операции, категории, метки и загруженные чеки будут удалены без возможности восстановления. Введите текущий пароль для подтверждения.',
        [
          { text: 'Отмена', style: 'cancel' },
          {
            text: 'Удалить',
            style: 'destructive',
            onPress: (pwd?: string) => {
              const value = pwd ?? '';
              if (!value) {
                Alert.alert(
                  'Удалить аккаунт',
                  'Введите пароль для подтверждения.',
                  [
                    { text: 'Отмена', style: 'cancel' },
                    { text: 'Повторить', onPress: openDeleteModal },
                  ],
                  alertOptions,
                );
                return;
              }
              void submitDeleteAccount(value, msg => {
                Alert.alert(
                  'Не удалось удалить аккаунт',
                  msg,
                  undefined,
                  alertOptions,
                );
              });
            },
          },
        ],
        'secure-text',
        '',
        undefined,
        alertOptions,
      );
      return;
    }
    setDeletePassword('');
    setDeleteError(null);
    setDeleteModalVisible(true);
  };

  const handleDeleteAccountSubmit = async () => {
    if (!deletePassword) {
      setDeleteError('Введите пароль для подтверждения');
      return;
    }

    setDeleteError(null);
    await submitDeleteAccount(
      deletePassword,
      msg => setDeleteError(msg),
      () => setDeleteModalVisible(false),
    );
  };

  const trackOffColor = colors.isDark ? 'rgba(255, 255, 255, 0.2)' : '#C8CDD3';
  const trackOnColor = colors.income;
  const dangerColor = colors.danger;
  const primaryBtnBg = colors.isDark ? '#FFFFFF' : '#0B0D10';
  const primaryBtnText = colors.isDark ? '#0B0D10' : '#FFFFFF';
  const inputBg = colors.isDark ? 'rgba(255, 255, 255, 0.08)' : '#F2F4F7';

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: pagePalette.background }]}>
      <StatusBar barStyle={colors.isDark ? 'light-content' : 'dark-content'} />
      <Stack.Screen
        options={{
          title: 'Безопасность',
          headerTransparent: true,
          headerTintColor: pagePalette.textPrimary,
          headerTitleStyle: {
            color: pagePalette.textPrimary,
            fontFamily: APP_FONT_FAMILY,
            fontSize: 17,
            fontWeight: '600',
          },
        }}
      />
      <ScrollView
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
        indicatorStyle={colors.isDark ? 'white' : 'black'}
      >
        <View
          style={[
            styles.listCard,
            {
              backgroundColor: pagePalette.block,
              borderColor: pagePalette.blockBorder,
            },
          ]}
        >
          <View style={[styles.row, styles.rowDivider, { borderBottomColor: colors.divider }]}>
            <Text style={[styles.label, { color: pagePalette.textPrimary }]}>Защитный код</Text>
            <Switch
              value={pinEnabled}
              onValueChange={handlePinToggle}
              disabled={loading}
              trackColor={{ false: trackOffColor, true: trackOnColor }}
              thumbColor="#FFFFFF"
              ios_backgroundColor={trackOffColor}
            />
          </View>

          <View style={[styles.row, styles.rowDivider, { borderBottomColor: colors.divider }]}>
            <Text style={[styles.label, { color: pagePalette.textPrimary }]}>Face ID</Text>
            <Switch
              value={faceIdEnabled}
              onValueChange={handleFaceToggle}
              disabled={!enabled || loading || !biometricsAvailable}
              trackColor={{ false: trackOffColor, true: trackOnColor }}
              thumbColor="#FFFFFF"
              ios_backgroundColor={trackOffColor}
            />
          </View>
          {!biometricsAvailable ? (
            <View style={styles.infoRow}>
              <Text style={[styles.infoText, { color: pagePalette.textSecondary }]}>
                {biometricsReason || 'Биометрия недоступна.'}
              </Text>
            </View>
          ) : null}

          <View style={styles.row}>
            <Text style={[styles.label, { color: pagePalette.textPrimary }]}>
              Разрешить виджеты
            </Text>
            <Switch
              value={widgetsEnabled}
              onValueChange={setWidgetsEnabled}
              trackColor={{ false: trackOffColor, true: trackOnColor }}
              thumbColor="#FFFFFF"
              ios_backgroundColor={trackOffColor}
            />
          </View>
        </View>

        <Text style={[styles.sectionTitle, { color: pagePalette.textSecondary }]}>
          АККАУНТ
        </Text>
        <View
          style={[
            styles.listCard,
            {
              backgroundColor: pagePalette.block,
              borderColor: pagePalette.blockBorder,
            },
          ]}
        >
          <TouchableOpacity
            style={[styles.row, styles.rowDivider, { borderBottomColor: colors.divider }]}
            onPress={openChangePasswordModal}
            disabled={changePasswordLoading || deleteLoading}
            activeOpacity={0.7}
          >
            <Text style={[styles.label, { color: pagePalette.textPrimary }]}>Сменить пароль</Text>
            {changePasswordLoading ? (
              <ActivityIndicator size="small" color={pagePalette.textSecondary} />
            ) : (
              <Ionicons name="chevron-forward" size={18} color={pagePalette.textSecondary} />
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.row}
            onPress={openDeleteModal}
            disabled={changePasswordLoading || deleteLoading}
            activeOpacity={0.7}
          >
            <Text style={[styles.label, { color: dangerColor }]}>Удалить аккаунт</Text>
            {deleteLoading ? (
              <ActivityIndicator size="small" color={dangerColor} />
            ) : (
              <Ionicons name="chevron-forward" size={18} color={dangerColor} />
            )}
          </TouchableOpacity>
        </View>
      </ScrollView>

      {Platform.OS !== 'ios' ? (
        <>
          {/* Модальное окно смены пароля (fallback для Android) */}
          <Modal
        visible={changePasswordVisible}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!changePasswordLoading) {
            setChangePasswordVisible(false);
          }
        }}
      >
        <KeyboardAvoidingView style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: pagePalette.block,
                borderColor: pagePalette.blockBorder,
              },
            ]}
          >
            <Text style={[styles.modalTitle, { color: pagePalette.textPrimary }]}>
              Сменить пароль
            </Text>
            <Text style={[styles.modalSubtitle, { color: pagePalette.textSecondary }]}>
              8–72 символа, латинские буквы и минимум 1 цифра, без пробелов. Все остальные сессии будут завершены.
            </Text>

            <TextInput
              style={[styles.modalInput, { backgroundColor: inputBg, color: pagePalette.textPrimary }]}
              value={currentPassword}
              onChangeText={setCurrentPassword}
              placeholder="Текущий пароль"
              placeholderTextColor={pagePalette.textSecondary}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              keyboardAppearance={colors.isDark ? 'dark' : 'light'}
            />

            <TextInput
              style={[styles.modalInput, { backgroundColor: inputBg, color: pagePalette.textPrimary }]}
              value={newPassword}
              onChangeText={setNewPassword}
              placeholder="Новый пароль"
              placeholderTextColor={pagePalette.textSecondary}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              keyboardAppearance={colors.isDark ? 'dark' : 'light'}
            />

            <TextInput
              style={[styles.modalInput, { backgroundColor: inputBg, color: pagePalette.textPrimary }]}
              value={confirmNewPassword}
              onChangeText={setConfirmNewPassword}
              placeholder="Повторите новый пароль"
              placeholderTextColor={pagePalette.textSecondary}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              keyboardAppearance={colors.isDark ? 'dark' : 'light'}
            />

            {changePasswordError ? (
              <Text style={[styles.modalError, { color: dangerColor }]}>
                {changePasswordError}
              </Text>
            ) : null}

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: inputBg }]}
                onPress={() => setChangePasswordVisible(false)}
                disabled={changePasswordLoading}
              >
                <Text style={[styles.modalBtnText, { color: pagePalette.textPrimary }]}>
                  Отмена
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: primaryBtnBg }]}
                onPress={handleChangePasswordSubmit}
                disabled={changePasswordLoading}
              >
                {changePasswordLoading ? (
                  <ActivityIndicator size="small" color={primaryBtnText} />
                ) : (
                  <Text style={[styles.modalBtnText, { color: primaryBtnText }]}>Сохранить</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Модальное окно удаления аккаунта */}
      <Modal
        visible={deleteModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!deleteLoading) {
            setDeleteModalVisible(false);
          }
        }}
      >
        <KeyboardAvoidingView style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: pagePalette.block,
                borderColor: pagePalette.blockBorder,
              },
            ]}
          >
            <Text style={[styles.modalTitle, { color: dangerColor }]}>Удалить аккаунт</Text>
            <Text style={[styles.modalSubtitle, { color: pagePalette.textSecondary }]}>
              Это действие необратимо. Все ваши счета, операции, категории, метки и загруженные чеки будут удалены без возможности восстановления.
            </Text>

            <TextInput
              style={[styles.modalInput, { backgroundColor: inputBg, color: pagePalette.textPrimary }]}
              value={deletePassword}
              onChangeText={setDeletePassword}
              placeholder="Подтвердите текущим паролем"
              placeholderTextColor={pagePalette.textSecondary}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              keyboardAppearance={colors.isDark ? 'dark' : 'light'}
            />

            {deleteError ? (
              <Text style={[styles.modalError, { color: dangerColor }]}>{deleteError}</Text>
            ) : null}

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: inputBg }]}
                onPress={() => setDeleteModalVisible(false)}
                disabled={deleteLoading}
              >
                <Text style={[styles.modalBtnText, { color: pagePalette.textPrimary }]}>
                  Отмена
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: dangerColor }]}
                onPress={handleDeleteAccountSubmit}
                disabled={deleteLoading}
              >
                {deleteLoading ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={[styles.modalBtnText, { color: '#FFFFFF' }]}>Удалить</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
        </>
      ) : null}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  content: {
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
    paddingTop: 12,
    paddingBottom: 32,
  },
  sectionTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.4,
    marginTop: 24,
    marginBottom: 8,
    marginLeft: 12,
  },
  listCard: {
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  rowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  label: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 22,
    letterSpacing: -0.31,
  },
  infoRow: {
    paddingHorizontal: 16,
    paddingBottom: 12,
    paddingTop: 4,
  },
  infoText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    lineHeight: 18,
    letterSpacing: -0.08,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  modalCard: {
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 20,
    gap: 12,
  },
  modalTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 19,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  modalSubtitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    lineHeight: 20,
  },
  modalInput: {
    fontFamily: APP_FONT_FAMILY,
    height: 48,
    borderRadius: 14,
    paddingHorizontal: 14,
    fontSize: 15,
  },
  modalError: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    lineHeight: 18,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  modalBtn: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBtnText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 15,
    fontWeight: '600',
  },
});

export default SecurityList;
