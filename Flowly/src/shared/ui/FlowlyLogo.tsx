import React from 'react';
import BlackLogoSvg from '../../../assets/logo/black-logo.svg';
import WhiteLogoSvg from '../../../assets/logo/white-logo.svg';
import BlackLogoNoBgSvg from '../../../assets/logo/black-logo-no-bg.svg';
import BlackLogoTransparentSvg from '../../../assets/logo/black-logo-transparent.svg';
import WhiteLogoNoBgSvg from '../../../assets/logo/white-logo-no-bg.svg';
import WhiteLogoTransparentSvg from '../../../assets/logo/white-logo-transparent.svg';
import { useThemeColors } from '@/shared/theme';

export type FlowlyLogoVariant = 'badge' | 'mark' | 'mark-transparent';
export type FlowlyLogoTone = 'auto' | 'black' | 'white';

export interface FlowlyLogoProps {
  variant?: FlowlyLogoVariant;
  tone?: FlowlyLogoTone;
  size?: number;
}

const LOGO_COMPONENTS = {
  badge: {
    black: BlackLogoSvg,
    white: WhiteLogoSvg,
  },
  mark: {
    black: BlackLogoNoBgSvg,
    white: WhiteLogoNoBgSvg,
  },
  'mark-transparent': {
    black: BlackLogoTransparentSvg,
    white: WhiteLogoTransparentSvg,
  },
} as const;

export const FlowlyLogo: React.FC<FlowlyLogoProps> = ({
  variant = 'badge',
  tone = 'auto',
  size = 48,
}) => {
  const colors = useThemeColors();
  const resolvedTone: 'black' | 'white' =
    tone === 'auto' ? (colors.isDark ? 'white' : 'black') : tone;
  const LogoSvg = LOGO_COMPONENTS[variant][resolvedTone];

  return <LogoSvg width={size} height={size} />;
};

