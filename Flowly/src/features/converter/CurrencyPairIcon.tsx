import React from 'react';
import { StyleSheet, View } from 'react-native';
import CountryFlagIcon from '@/components/CountryFlagIcon';
import { useThemeColors } from '@/shared/theme';
import { getCurrencySymbol } from '@/utils/currency';

export interface CurrencyPairIconProps {
  fromCurrency: string;
  toCurrency: string;
  ringColor?: string;
  size?: number;
  flagSize?: number;
}

export const CurrencyPairIcon: React.FC<CurrencyPairIconProps> = ({
  fromCurrency,
  toCurrency,
  ringColor,
  size = 44,
  flagSize = 24,
}) => {
  const colors = useThemeColors();
  const resolvedRingColor = ringColor ?? colors.cardSurface;

  const backFlagTop = (size - flagSize) / 2;
  const frontWrapperSize = flagSize + 3; // обводка 1.5px как в TransferIcon
  const frontWrapperTop = (size - frontWrapperSize) / 2;

  return (
    <View style={[styles.stack, { width: size, height: size }]}>
      <CountryFlagIcon
        currencyCode={fromCurrency}
        size={flagSize}
        backgroundColor={colors.iconSurface}
        fallbackText={getCurrencySymbol(fromCurrency)}
        style={[
          styles.backFlag,
          { left: 2, top: backFlagTop - 4 },
        ]}
      />
      <View
        style={[
          styles.frontWrapper,
          {
            width: frontWrapperSize,
            height: frontWrapperSize,
            borderRadius: frontWrapperSize / 2,
            backgroundColor: resolvedRingColor,
            top: frontWrapperTop + 4,
            right: 1,
          },
        ]}
      >
        <CountryFlagIcon
          currencyCode={toCurrency}
          size={flagSize}
          backgroundColor={colors.iconSurface}
          fallbackText={getCurrencySymbol(toCurrency)}
        />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  stack: {
    position: 'relative',
  },
  backFlag: {
    position: 'absolute',
    zIndex: 1,
  },
  frontWrapper: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
});

export default CurrencyPairIcon;

