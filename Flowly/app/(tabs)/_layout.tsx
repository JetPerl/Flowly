import React, { useMemo } from 'react';
import { Platform, StyleSheet, View, DynamicColorIOS } from 'react-native';
import { Tabs } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { APP_FONT_FAMILY } from '@/shared/theme';
import { useTabBarVisibilityStore } from '@/shared/navigation/tabBarVisibilityStore';
import { useThemeColors } from '../../src/theme/useThemeColors';

export default function TabLayout() {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const tabBarHidden = useTabBarVisibilityStore(s => s.hidden);

  const tabTintColor = useMemo(
    () =>
      Platform.OS === 'ios'
        ? DynamicColorIOS({
            dark: '#FFFFFF',
            light: '#000000',
          })
        : colors.isDark
          ? '#FFFFFF'
          : '#000000',
    [colors.isDark],
  );

  const tabBarBg = colors.isDark ? colors.elevatedSurface : colors.cardSurface;
  const androidBottomInset = Math.max(insets.bottom, 8);
  const androidActiveTint = colors.isDark ? '#FFFFFF' : '#000000';

  if (Platform.OS !== 'ios') {
    return (
      <View style={[styles.container, { backgroundColor: colors.baseSurface }]}>
        <Tabs
          screenOptions={{
            headerShown: false,
            tabBarActiveTintColor: androidActiveTint,
            tabBarInactiveTintColor: colors.textSecondary,
            tabBarStyle: tabBarHidden
              ? { display: 'none' }
              : {
                  backgroundColor: tabBarBg,
                  borderTopColor: colors.border,
                  borderTopWidth: StyleSheet.hairlineWidth,
                  paddingTop: 6,
                  paddingBottom: androidBottomInset,
                  height: 58 + androidBottomInset,
                  elevation: 8,
                },
            tabBarLabelStyle: {
              fontFamily: APP_FONT_FAMILY,
              fontSize: 11,
              fontWeight: '600',
            },
          }}
        >
          <Tabs.Screen
            name="(home)"
            options={{
              title: 'Главная',
              tabBarIcon: ({ focused }) => (
                <Ionicons
                  name={focused ? 'home' : 'home-outline'}
                  size={22}
                  color={focused ? androidActiveTint : colors.textSecondary}
                />
              ),
            }}
          />
          <Tabs.Screen
            name="report"
            options={{
              title: 'Аналитика',
              tabBarIcon: ({ focused }) => (
                <Ionicons
                  name={focused ? 'pie-chart' : 'pie-chart-outline'}
                  size={22}
                  color={focused ? androidActiveTint : colors.textSecondary}
                />
              ),
            }}
          />
          <Tabs.Screen
            name="converter"
            options={{
              title: 'Конвертер',
              tabBarIcon: ({ focused }) => (
                <Ionicons
                  name={focused ? 'swap-horizontal' : 'swap-horizontal-outline'}
                  size={22}
                  color={focused ? androidActiveTint : colors.textSecondary}
                />
              ),
            }}
          />
        </Tabs>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.baseSurface }]}>
      <NativeTabs
        tintColor={tabTintColor}
        backgroundColor={tabBarBg}
        hidden={tabBarHidden}
      >
        <NativeTabs.Trigger name="(home)">
          <NativeTabs.Trigger.Icon sf="house.fill" />
          <NativeTabs.Trigger.Label>Главная</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>

        <NativeTabs.Trigger name="report">
          <NativeTabs.Trigger.Icon sf="chart.pie.fill" />
          <NativeTabs.Trigger.Label>Аналитика</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>

        <NativeTabs.Trigger name="converter" disableAutomaticContentInsets>
          <NativeTabs.Trigger.Icon sf="arrow.left.arrow.right" />
          <NativeTabs.Trigger.Label>Конвертер</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      </NativeTabs>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
