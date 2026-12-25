import React, { useCallback, useEffect, useRef } from 'react';
import {
  Image,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useVideoPlayer, VideoView } from 'expo-video';
import { APP_FONT_FAMILY, usePagePalette } from '@/shared/theme';
import { FlowlyLogo } from '@/shared/ui';

const startVideoSource = require('../../assets/start.mp4');
const startPosterSource = require('../../assets/start-poster.jpg');

export default function WelcomeScreen() {
  const router = useRouter();
  const pagePalette = usePagePalette();
  const videoOpacity = useSharedValue(0);
  const revealedRef = useRef(false);

  const player = useVideoPlayer(startVideoSource, p => {
    p.loop = true;
    p.muted = true;
    p.play();
  });

  const revealVideo = useCallback(() => {
    if (revealedRef.current) return;
    revealedRef.current = true;
    videoOpacity.value = withTiming(1, {
      duration: 220,
      easing: Easing.out(Easing.quad),
    });
  }, [videoOpacity]);

  useEffect(() => {
    const fallbackTimer = setTimeout(revealVideo, 1200);
    return () => clearTimeout(fallbackTimer);
  }, [revealVideo]);

  useFocusEffect(
    useCallback(() => {
      try {
        player.loop = true;
        player.muted = true;
        player.play();
      } catch {
        // Игнорируем ошибку автозапуска при переходе между экранами
      }
      return () => {
        try {
          player.pause();
        } catch {
          // Игнорируем ошибку остановки при размонтировании плеера
        }
      };
    }, [player]),
  );

  const videoLayerStyle = useAnimatedStyle(() => ({
    opacity: videoOpacity.value,
  }));

  const gradientColors: readonly [string, string, string] = pagePalette.isDark
    ? ['rgba(0, 0, 0, 0.35)', 'rgba(0, 0, 0, 0.25)', 'rgba(0, 0, 0, 0.78)']
    : ['rgba(255, 255, 255, 0.22)', 'rgba(255, 255, 255, 0.14)', 'rgba(11, 13, 16, 0.72)'];

  const secondaryBtnBg = pagePalette.isDark
    ? 'rgba(22, 22, 24, 0.88)'
    : 'rgba(255, 255, 255, 0.88)';
  const secondaryBtnBorder = pagePalette.isDark
    ? 'rgba(255, 255, 255, 0.24)'
    : 'rgba(11, 13, 16, 0.14)';
  const secondaryBtnTextColor = pagePalette.textPrimary;

  return (
    <View style={[styles.container, { backgroundColor: pagePalette.background }]}>
      <StatusBar barStyle={pagePalette.isDark ? 'light-content' : 'dark-content'} />

      <Image
        source={startPosterSource}
        style={StyleSheet.absoluteFill}
        resizeMode="cover"
      />

      <Animated.View style={[StyleSheet.absoluteFill, videoLayerStyle]}>
        <VideoView
          player={player}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          nativeControls={false}
          allowsPictureInPicture={false}
          onFirstFrameRender={revealVideo}
        />
      </Animated.View>

      <LinearGradient
        colors={gradientColors}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />

      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBlock}>
          <FlowlyLogo variant="mark-transparent" tone="white" size={76} />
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
    gap: 14,
  },
  brandTitle: {
    fontFamily: APP_FONT_FAMILY,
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
    fontFamily: APP_FONT_FAMILY,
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
    fontFamily: APP_FONT_FAMILY,
    fontSize: 17,
    fontWeight: '600',
  },
});
