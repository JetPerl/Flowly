import React, { useState } from 'react';
import { Image, ScrollView, StatusBar, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack } from 'expo-router';
import { useAvatar } from './avatar/AvatarContext';
import {
  APP_FONT_FAMILY,
  usePagePalette,
  useThemeColors,
  type PagePalette,
  type ThemeColors,
} from './theme/useThemeColors';

type FieldProps = {
  label: string;
  value: string;
  placeholder?: string;
  onChangeText: (text: string) => void;
  keyboardType?: 'default' | 'email-address' | 'phone-pad' | 'numeric';
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  colors: ThemeColors;
  pagePalette: PagePalette;
};

const Field = ({
  label,
  value,
  placeholder,
  onChangeText,
  keyboardType,
  autoCapitalize,
  colors,
  pagePalette,
}: FieldProps) => (
  <View style={styles.field}>
    <Text style={[styles.label, { color: pagePalette.textSecondary }]}>{label}</Text>
    <TextInput
      style={[
        styles.input,
        {
          borderColor: pagePalette.blockBorder,
          backgroundColor: colors.isDark ? pagePalette.blockElevated : pagePalette.background,
          color: pagePalette.textPrimary,
        },
      ]}
      value={value}
      placeholder={placeholder}
      onChangeText={onChangeText}
      keyboardType={keyboardType}
      autoCapitalize={autoCapitalize}
      placeholderTextColor={pagePalette.textSecondary}
      keyboardAppearance={colors.isDark ? 'dark' : 'light'}
    />
  </View>
);

const EditProfile = () => {
  const { avatarSource } = useAvatar();
  const colors = useThemeColors();
  const pagePalette = usePagePalette();

  const [name, setName] = useState('Eliasz Burnas');
  const [primaryEmail, setPrimaryEmail] = useState('ilyaburnas@gmail.com');
  const [email, setEmail] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [gender, setGender] = useState('');
  const [country, setCountry] = useState('');
  const [phone, setPhone] = useState('');

  const cardThemeStyle = {
    backgroundColor: pagePalette.block,
    borderColor: pagePalette.blockBorder,
    shadowOpacity: colors.isDark ? 0 : 1,
    elevation: colors.isDark ? 0 : 2,
  };

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: pagePalette.background }]}
      edges={['left', 'right']}
    >
      <StatusBar barStyle={colors.isDark ? 'light-content' : 'dark-content'} />
      <Stack.Screen
        options={{
          title: 'Личная информация',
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
        keyboardShouldPersistTaps="handled"
      >
        <View style={[styles.card, cardThemeStyle]}>
          <View style={styles.avatarRow}>
            <Image
              source={avatarSource}
              style={[styles.avatar, { backgroundColor: colors.iconSurface }]}
            />
            <View style={styles.avatarInputs}>
              <Field
                label="Имя"
                value={name}
                onChangeText={setName}
                placeholder="Введите имя"
                autoCapitalize="words"
                colors={colors}
                pagePalette={pagePalette}
              />
              <Field
                label="Email"
                value={primaryEmail}
                onChangeText={setPrimaryEmail}
                placeholder="Введите email"
                keyboardType="email-address"
                autoCapitalize="none"
                colors={colors}
                pagePalette={pagePalette}
              />
            </View>
          </View>
        </View>

        <View style={[styles.card, cardThemeStyle]}>
          <Field
            label="Email"
            value={email}
            onChangeText={setEmail}
            placeholder="Введите email"
            keyboardType="email-address"
            autoCapitalize="none"
            colors={colors}
            pagePalette={pagePalette}
          />
          <Field
            label="Дата рождения"
            value={birthDate}
            onChangeText={setBirthDate}
            placeholder="ДД.ММ.ГГГГ"
            keyboardType="numeric"
            colors={colors}
            pagePalette={pagePalette}
          />
          <Field
            label="Пол"
            value={gender}
            onChangeText={setGender}
            placeholder="Укажите пол"
            autoCapitalize="words"
            colors={colors}
            pagePalette={pagePalette}
          />
          <Field
            label="Страна проживания"
            value={country}
            onChangeText={setCountry}
            placeholder="Укажите страну"
            autoCapitalize="words"
            colors={colors}
            pagePalette={pagePalette}
          />
          <Field
            label="Номер телефона"
            value={phone}
            onChangeText={setPhone}
            placeholder="+375 (xx) xxx-xx-xx"
            keyboardType="phone-pad"
            autoCapitalize="none"
            colors={colors}
            pagePalette={pagePalette}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 32,
    gap: 16,
  },
  card: {
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    gap: 12,
    shadowColor: 'rgba(0, 0, 0, 0.05)',
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
  },
  avatarRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 16,
  },
  avatar: {
    width: 96,
    height: 96,
    borderRadius: 48,
  },
  avatarInputs: {
    flex: 1,
    gap: 12,
  },
  field: {
    gap: 6,
  },
  label: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '500',
    letterSpacing: -0.15,
  },
  input: {
    height: 44,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    letterSpacing: -0.31,
  },
});

export default EditProfile;