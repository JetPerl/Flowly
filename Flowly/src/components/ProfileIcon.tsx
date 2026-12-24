import React from 'react';
import { Image } from 'react-native';
import { SvgUri } from 'react-native-svg';
import {
  FILL_ONLY_PROFILE_ICONS,
  profileIcons,
  type ProfileIconName,
} from '../icons/profileIcons';

interface ProfileIconProps {
  name: ProfileIconName;
  size?: number;
  color?: string;
}

const ProfileIconComponent: React.FC<ProfileIconProps> = ({
  name,
  size = 22,
  color = '#000000',
}) => {
  const raw = profileIcons[name];
  if (!raw) return null;

  const isFillOnly = FILL_ONLY_PROFILE_ICONS.has(name);
  const Icon =
    typeof raw === 'function'
      ? raw
      : typeof (raw as unknown as { default?: unknown })?.default === 'function'
        ? (raw as unknown as { default: typeof raw }).default
        : undefined;

  if (Icon) {
    return (
      <Icon
        width={size}
        height={size}
        color={color}
        stroke={isFillOnly ? undefined : color}
        fill={isFillOnly ? color : 'none'}
      />
    );
  }

  let iconUri: string | null = null;
  try {
    const resolved = Image.resolveAssetSource(raw as unknown as number);
    iconUri = resolved?.uri || null;
  } catch {
    iconUri = null;
  }

  if (!iconUri) return null;

  return (
    <SvgUri
      uri={iconUri}
      width={size}
      height={size}
      color={color}
      stroke={isFillOnly ? undefined : color}
      fill={isFillOnly ? color : 'none'}
    />
  );
};

export const ProfileIcon = React.memo(ProfileIconComponent);

export default ProfileIcon;
