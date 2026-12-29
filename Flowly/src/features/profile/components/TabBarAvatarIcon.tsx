import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Image, Platform, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { APP_FONT_FAMILY } from '@/shared/theme';
import { getSymbolicAvatarGradient } from './DynamicIslandAvatarOverlay';
import {
  TAB_AVATAR_POINT_SIZE,
  generateSymbolicTabAvatarIcons,
  generateTabAvatarIcons,
  type NativeTabAvatarIconSet,
} from '../domain/tabAvatarIcon';

export interface TabBarAvatarIconProps {
  avatarUri: string | null;
  initials: string | null;
  isDark: boolean;
  focused?: boolean;
  activeRingColor?: string;
}

export const TabBarAvatarIcon: React.FC<TabBarAvatarIconProps> = ({
  avatarUri,
  initials,
  isDark,
}) => {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [avatarUri]);

  const gradientColors = useMemo(
    () => getSymbolicAvatarGradient(isDark),
    [isDark],
  );

  const normalizedUri =
    typeof avatarUri === 'string' && avatarUri.trim().length > 0
      ? avatarUri.trim()
      : null;

  const innerSize = TAB_AVATAR_POINT_SIZE - 2;

  return (
    <View style={styles.outerRing}>
      <View
        style={[
          styles.innerCircle,
          {
            width: innerSize,
            height: innerSize,
            borderRadius: innerSize / 2,
          },
        ]}
      >
        <LinearGradient
          colors={gradientColors}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        {initials ? (
          <Text
            style={[
              styles.initials,
              initials.length > 1 && styles.initialsMulti,
            ]}
            numberOfLines={1}
          >
            {initials}
          </Text>
        ) : (
          <Ionicons name="person" size={12} color="#FFFFFF" />
        )}
        {normalizedUri && !imgError ? (
          <Image
            source={{ uri: normalizedUri }}
            onError={() => setImgError(true)}
            style={StyleSheet.absoluteFill}
          />
        ) : null}
      </View>
    </View>
  );
};

export function useNativeTabAvatarIcons({
  avatarUri,
  initials,
  isDark,
}: {
  avatarUri: string | null;
  initials: string | null;
  isDark: boolean;
}): NativeTabAvatarIconSet | null {
  const [icons, setIcons] = useState<NativeTabAvatarIconSet | null>(null);
  const hasIconsRef = useRef(false);

  useEffect(() => {
    hasIconsRef.current = icons !== null;
  }, [icons]);

  useEffect(() => {
    if (Platform.OS !== 'ios') {
      return undefined;
    }

    let cancelled = false;

    const load = async () => {
      if (avatarUri && !hasIconsRef.current) {
        const symbolic = await generateSymbolicTabAvatarIcons({
          initials,
          isDark,
        });
        if (!cancelled && symbolic) {
          setIcons(symbolic);
        }
      }

      const next = await generateTabAvatarIcons({
        avatarUri,
        initials,
        isDark,
      });
      if (!cancelled && next) {
        setIcons(next);
      }
    };

    void load();

    return () => {
      cancelled = true;
    };
  }, [avatarUri, initials, isDark]);

  return icons;
}

const styles = StyleSheet.create({
  outerRing: {
    width: TAB_AVATAR_POINT_SIZE,
    height: TAB_AVATAR_POINT_SIZE,
    borderRadius: TAB_AVATAR_POINT_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  innerCircle: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 12,
    fontWeight: '600',
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  initialsMulti: {
    fontSize: 10,
  },
});

