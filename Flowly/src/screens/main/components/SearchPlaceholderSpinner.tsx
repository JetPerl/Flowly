import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Reanimated, {
  cancelAnimation,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { APP_FONT_FAMILY, MOTION_EASING } from '@/shared/theme';

export const SEARCH_PLACEHOLDER_SUGGESTIONS = [
  'Продукты',
  'Кофе и рестораны',
  'Переводы',
  'Карта BYN',
  'Транспорт и такси',
  'Накопления',
  'Зарплата',
  'Подписки и сервисы',
  'Наличные USD',
  'Аптека и здоровье',
] as const;

const SPINNER_ITEMS = [
  ...SEARCH_PLACEHOLDER_SUGGESTIONS,
  SEARCH_PLACEHOLDER_SUGGESTIONS[0],
];

const SPINNER_ROW_HEIGHT = 22;
const STEP_HOLD_MS = 4000;
const STEP_ROLL_MS = 420;
const ROLL_EASING = MOTION_EASING.standard;

type SpinnerRowProps = {
  index: number;
  label: string;
  color: string;
  rollProgress: SharedValue<number>;
};

const SpinnerRow = React.memo(function SpinnerRow({
  index,
  label,
  color,
  rollProgress,
}: SpinnerRowProps) {
  const animatedStyle = useAnimatedStyle(() => {
    const distance = Math.abs(rollProgress.value - index);
    return {
      opacity: interpolate(
        distance,
        [0, 0.55, 0.9],
        [1, 0.35, 0],
        Extrapolation.CLAMP,
      ),
    };
  }, [index]);

  return (
    <Reanimated.Text
      numberOfLines={1}
      ellipsizeMode="tail"
      style={[styles.rowText, { color }, animatedStyle]}
    >
      {`Искать «${label}»`}
    </Reanimated.Text>
  );
});

type SearchPlaceholderSpinnerProps = {
  color: string;
};

export const SearchPlaceholderSpinner = React.memo(
  function SearchPlaceholderSpinner({ color }: SearchPlaceholderSpinnerProps) {
    const reducedMotion = Boolean(useReducedMotion());
    const rollProgress = useSharedValue(0);

    useEffect(() => {
      if (reducedMotion) {
        cancelAnimation(rollProgress);
        rollProgress.value = 0;
        return;
      }

      const step = (target: number) =>
        withDelay(
          STEP_HOLD_MS,
          withTiming(target, {
            duration: STEP_ROLL_MS,
            easing: ROLL_EASING,
          }),
        );

      rollProgress.value = withRepeat(
        withSequence(
          step(1),
          step(2),
          step(3),
          step(4),
          step(5),
          step(6),
          step(7),
          step(8),
          step(9),
          step(10),
          withTiming(0, { duration: 0 }),
        ),
        -1,
        false,
      );

      return () => {
        cancelAnimation(rollProgress);
      };
    }, [reducedMotion, rollProgress]);

    const trackAnimatedStyle = useAnimatedStyle(() => ({
      transform: [{ translateY: -rollProgress.value * SPINNER_ROW_HEIGHT }],
    }));

    return (
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={styles.container}
      >
        <View style={styles.clip}>
          <Reanimated.View style={trackAnimatedStyle}>
            {SPINNER_ITEMS.map((label, index) => (
              <SpinnerRow
                key={`${index}-${label}`}
                index={index}
                label={label}
                color={color}
                rollProgress={rollProgress}
              />
            ))}
          </Reanimated.View>
        </View>
      </View>
    );
  },
);

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFill,
    flexDirection: 'row',
    alignItems: 'center',
  },
  clip: {
    flex: 1,
    height: SPINNER_ROW_HEIGHT,
    overflow: 'hidden',
  },
  rowText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    height: SPINNER_ROW_HEIGHT,
    lineHeight: SPINNER_ROW_HEIGHT,
    fontWeight: '400',
    includeFontPadding: false,
  },
});

export default SearchPlaceholderSpinner;

