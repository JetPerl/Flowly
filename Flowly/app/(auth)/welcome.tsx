import React, { useEffect } from 'react';
import { StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useThemeColors } from '../../src/theme/useThemeColors';

const startVideoSource = require('../../assets/start.mp4');

export default function WelcomeScreen() {
  const router = useRouter();
  const colors = useThemeColors();

  const player = useVideoPlayer(startVideoSource, p => {
    p.loop = true;
    p.muted = true;
    p.play();
  });

  useEffect(() => {
    try {
      player.loop = true;
      player.muted = true;
      player.play();
    } catch {
      // Игнорируем ошибку автозапуска при переходе между экранами
    }
  }, [player]);

  const gradientColors: readonly [string, string, string] = colors.isDark
    ? ['rgba(6, 9, 13, 0.35)', 'rgba(6, 9, 13, 0.25)', 'rgba(6, 9, 13, 0.78)']
    : ['rgba(255, 255, 255, 0.22)', 'rgba(255, 255, 255, 0.14)', 'rgba(11, 13, 16, 0.72)'];

  const secondaryBtnBg = colors.isDark
    ? 'rgba(20, 23, 28, 0.85)'
    : 'rgba(255, 255, 255, 0.88)';
  const secondaryBtnBorder = colors.isDark
    ? 'rgba(255, 255, 255, 0.24)'
    : 'rgba(11, 13, 16, 0.14)';
  const secondaryBtnTextColor = colors.isDark ? '#FFFFFF' : '#0B0D10';

  return (
    <View style={[styles.container, { backgroundColor: colors.baseSurface }]}>
      <StatusBar barStyle={colors.isDark ? 'light-content' : 'dark-content'} />

      <VideoView
        player={player}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        nativeControls={false}
      />

      <LinearGradient
        colors={gradientColors}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />

      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBlock}>
          <Text style={styles.brandTitle}>Flowly</Text>
        </View>

        <View style={styles.bottomActions}>
          <TouchableOpacity
            activeOpacity={0.88}
            style={styles.createBtn}
            onPress={() => router.push('/(auth)/register')}
          >
            <Text style={styles.createBtnText}>Создать аккаунт</Text>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.85}
            style={[
              styles.loginBtn,
              {
                backgroundColor: secondaryBtnBg,
                borderColor: secondaryBtnBorder,
              },
            ]}
            onPress={() => router.push('/(auth)/login')}
          >
            <Text style={[styles.loginBtnText, { color: secondaryBtnTextColor }]}>
              Войти
            </Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 20,
  },
  centerBlock: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTitle: {
    color: '#FFFFFF',
    fontSize: 40,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  bottomActions: {
    gap: 12,
  },
  createBtn: {
    height: 54,
    borderRadius: 27,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  createBtnText: {
    color: '#0B0D10',
    fontSize: 17,
    fontWeight: '600',
  },
  loginBtn: {
    height: 54,
    borderRadius: 27,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loginBtnText: {
    fontSize: 17,
    fontWeight: '600',
  },
});
